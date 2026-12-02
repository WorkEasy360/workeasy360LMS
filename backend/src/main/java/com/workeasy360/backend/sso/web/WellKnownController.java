package com.workeasy360.backend.sso.web;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.factories.DefaultJWSSignerFactory;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.workeasy360.backend.sso.Workeasy360Properties;
import com.workeasy360.backend.sso.backchannel.BackchannelLogoutController;
import com.workeasy360.backend.sso.oidc.Workeasy360Provider;
import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.util.Date;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Automatic sign-in setup (ADR-074 section 3): {@code GET /.well-known/workeasy360-sso}, schema
 * {@code workeasy360-sso/1}. Super Admin fetches it to register this product's addresses and public key without manual
 * identity-provider work, and keeps re-checking it so keys and addresses follow it.
 *
 * <p>It names the product code, client id, issuer and {@code private_key_jwt}, the launch, callback, sign-out-return and
 * back-channel-logout addresses, and the <strong>public</strong> half of the client key; every value comes from the
 * {@code WORKEASY360_*} settings, never from the request. With {@code ?challenge=} it adds a proof that this origin holds
 * the private key: a JWT signed with it, {@code typ} {@code w360-sso-setup+jwt}, {@code iss} = {@code sub} = the client
 * id, {@code aud} {@code <issuer>/sso-setup}, {@code nonce} = the challenge and 120 seconds of life. Its audience is never
 * the token endpoint, so a proof can never serve as a client assertion.
 *
 * <p>Not served (404) until sign-in is configured, which Super Admin shows as "Pending Configuration". No network call
 * is made: the document does not depend on WorkEasy360 being reachable.
 */
@RestController
public class WellKnownController {

    public static final String PATH = "/.well-known/workeasy360-sso";
    public static final String SCHEMA = "workeasy360-sso/1";
    public static final String PROOF_TYPE = "w360-sso-setup+jwt";
    /** Names this implementation; the platform's version floor applies to its Django connector only. */
    static final String CONNECTOR_NAME = "workeasy360-lms-spring";
    static final String CONNECTOR_VERSION = "1.0.0";
    /** The platform accepts at most 300 seconds; the Django connector issues 120. */
    static final long PROOF_SECONDS = 120;
    /** A challenge is the platform's fresh random token: URL-safe characters only, bounded. */
    private static final Pattern CHALLENGE = Pattern.compile("[A-Za-z0-9._~-]{8,256}");

    private static final Logger log = LoggerFactory.getLogger(WellKnownController.class);

    private final Workeasy360Properties properties;
    private final Workeasy360Provider provider;
    private final Clock clock;

    public WellKnownController(Workeasy360Properties properties, Workeasy360Provider provider, Clock clock) {
        this.properties = properties;
        this.provider = provider;
        this.clock = clock;
    }

    @GetMapping(value = PATH, produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> document(@RequestParam(required = false) String challenge) {
        if (!properties.isConfigured()) {
            return ResponseEntity.notFound().cacheControl(CacheControl.noStore()).build();
        }
        if (challenge != null && !CHALLENGE.matcher(challenge).matches()) {
            return ResponseEntity.badRequest().cacheControl(CacheControl.noStore())
                    .body(Map.of("error", "invalid_challenge"));
        }
        JWK key;
        try {
            key = provider.clientKey();
        } catch (IllegalArgumentException unusable) { // the message never carries key material
            log.warn("workeasy360.well_known_key_unusable: {}", unusable.getMessage());
            return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).cacheControl(CacheControl.noStore())
                    .body(Map.of("error", "key_unavailable"));
        }

        Map<String, Object> document = new LinkedHashMap<>();
        document.put("schema", SCHEMA);
        document.put("connector", Map.of("name", CONNECTOR_NAME, "version", CONNECTOR_VERSION));
        document.put("product_code", properties.productCode());
        document.put("client_id", properties.clientId());
        document.put("issuer", properties.issuer().strip());
        document.put("token_endpoint_auth_method", "private_key_jwt");
        document.put("launch_url", launchUrl());
        document.put("redirect_uris", List.of(properties.redirectUri().strip()));
        String postLogout = properties.postLogoutRedirectUri();
        document.put("post_logout_redirect_uris",
                postLogout == null || postLogout.isBlank() ? List.of() : List.of(postLogout.strip()));
        document.put("backchannel_logout_uri", origin(properties.redirectUri()) + BackchannelLogoutController.PATH);
        // The public half only: toPublicJWK() drops every private member (d, p, q, dp, dq, qi).
        document.put("jwks", Map.of("keys", List.of(key.toPublicJWK().toJSONObject())));
        if (challenge != null) {
            document.put("proof", proof(key, challenge));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(document);
    }

    /** The single-page app (WORKEASY360_APP_URL or APP_PUBLIC_URL), else the callback's origin: where the launcher opens. */
    String launchUrl() {
        String app = properties.appUrl();
        String base = app == null || app.isBlank() ? origin(properties.redirectUri()) : app.strip();
        return base.endsWith("/") ? base : base + "/";
    }

    private String proof(JWK key, String challenge) {
        try {
            Instant now = clock.instant();
            JWTClaimsSet claims = new JWTClaimsSet.Builder()
                    .issuer(properties.clientId())
                    .subject(properties.clientId())
                    .audience(properties.issuer().strip().replaceAll("/+$", "") + "/sso-setup")
                    .issueTime(Date.from(now))
                    .expirationTime(Date.from(now.plusSeconds(PROOF_SECONDS)))
                    .jwtID(UUID.randomUUID().toString())
                    .claim("nonce", challenge)
                    .build();
            JWSAlgorithm algorithm = key.getAlgorithm() instanceof JWSAlgorithm jws ? jws : JWSAlgorithm.RS256;
            JWSHeader header = new JWSHeader.Builder(algorithm).keyID(key.getKeyID())
                    .type(new JOSEObjectType(PROOF_TYPE)).build();
            SignedJWT jwt = new SignedJWT(header, claims);
            jwt.sign(new DefaultJWSSignerFactory().createJWSSigner(key, algorithm));
            return jwt.serialize();
        } catch (JOSEException exception) {
            throw new IllegalStateException("The setup proof could not be signed.");
        }
    }

    /** {@code https://host[:port]} of an absolute address. */
    static String origin(String url) {
        URI uri = URI.create(url.strip());
        return uri.getScheme() + "://" + uri.getRawAuthority();
    }
}
