package com.workeasy360.backend.sso;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nimbusds.jose.crypto.RSASSAVerifier;
import com.nimbusds.jose.jwk.JWK;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import com.workeasy360.backend.sso.support.FakeWorkeasy360;
import com.workeasy360.backend.sso.support.SsoTestBase;
import com.workeasy360.backend.sso.support.TestClientKeys;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.test.web.servlet.MvcResult;

/**
 * ADR-074 section 3, checked the way WorkEasy360's automatic setup checks it ({@code sso_setup.evaluate_document} and
 * {@code _proof_problem}): schema, identity, every address on the application's own origin, public signing keys only,
 * and a proof for the challenge.
 */
@EnabledIfEnvironmentVariable(named = "LMS_TEST_DB_URL", matches = ".+", disabledReason = "needs PostgreSQL: set LMS_TEST_DB_URL")
@DisplayName("/.well-known/workeasy360-sso: the automatic sign-in setup document (ADR-074)")
class WellKnownTest extends SsoTestBase {

    private static final Set<String> PRIVATE_MEMBERS = Set.of("d", "p", "q", "dp", "dq", "qi", "oth", "k");

    @Autowired private ObjectMapper json;

    private Map<String, Object> document(String query) throws Exception {
        MvcResult result = mvc.perform(get("/.well-known/workeasy360-sso" + query)).andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(200);
        assertThat(result.getResponse().getHeader("Cache-Control")).contains("no-store");
        assertThat(result.getResponse().getContentType()).startsWith("application/json");
        return json.readValue(result.getResponse().getContentAsString(), new TypeReference<>() { });
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> onlyKey(Map<String, Object> document) {
        List<Map<String, Object>> keys = (List<Map<String, Object>>) ((Map<String, Object>) document.get("jwks")).get("keys");
        assertThat(keys).hasSize(1);
        return keys.get(0);
    }

    private static String origin(String url) {
        URI uri = URI.create(url);
        int port = uri.getPort() >= 0 ? uri.getPort() : "https".equals(uri.getScheme()) ? 443 : 80;
        return uri.getScheme() + "://" + uri.getHost().toLowerCase() + ":" + port;
    }

    @Test
    @DisplayName("names this registration: schema, product code, client id, issuer, private_key_jwt")
    void identity() throws Exception {
        Map<String, Object> document = document("");
        assertThat(document.get("schema")).isEqualTo("workeasy360-sso/1");
        assertThat(document.get("product_code")).isEqualTo("workeasy_lms");
        assertThat(document.get("client_id")).isEqualTo(FakeWorkeasy360.CLIENT_ID);
        assertThat(document.get("issuer")).isEqualTo(FAKE.issuer());
        assertThat(document.get("token_endpoint_auth_method")).isEqualTo("private_key_jwt");
        @SuppressWarnings("unchecked") Map<String, Object> connector = (Map<String, Object>) document.get("connector");
        assertThat(connector).containsKeys("name", "version");
        assertThat(document).doesNotContainKey("proof");
    }

    @Test
    @DisplayName("every address is on the application's own origin: launch, callback, sign-out return, back-channel logout")
    @SuppressWarnings("unchecked")
    void addresses() throws Exception {
        Map<String, Object> document = document("");
        assertThat(document.get("launch_url")).isEqualTo("https://learn.workeasy360.com/");
        assertThat((List<String>) document.get("redirect_uris")).containsExactly(FakeWorkeasy360.REDIRECT_URI);
        assertThat((List<String>) document.get("post_logout_redirect_uris")).containsExactly(FakeWorkeasy360.POST_LOGOUT_URI);
        assertThat(document.get("backchannel_logout_uri"))
                .isEqualTo("https://learn.workeasy360.com/api/auth/workeasy360/backchannel-logout");
        String application = origin((String) document.get("launch_url"));
        for (String url : List.of((String) document.get("backchannel_logout_uri"),
                ((List<String>) document.get("redirect_uris")).get(0),
                ((List<String>) document.get("post_logout_redirect_uris")).get(0))) {
            assertThat(origin(url)).as(url).isEqualTo(application);
            assertThat(URI.create(url).getRawFragment()).isNull();
            assertThat(URI.create(url).getRawUserInfo()).isNull();
        }
    }

    @Test
    @DisplayName("publishes the public half of the client key only (no private member), as a usable signing key")
    void publicKeyOnly() throws Exception {
        Map<String, Object> key = onlyKey(document(""));
        assertThat(key).containsEntry("kid", TestClientKeys.RSA_KEY_ID).containsEntry("alg", "RS256")
                .containsEntry("kty", "RSA").containsEntry("use", "sig");
        assertThat(key.keySet()).doesNotContainAnyElementsOf(PRIVATE_MEMBERS);
        assertThat(((String) key.get("kid"))).matches("[A-Za-z0-9._:-]{4,64}"); // the platform's credential id rule
        assertThat(JWK.parse(key).toRSAKey().toPublicKey()).isEqualTo(provider.clientKey().toRSAKey().toPublicKey());
    }

    @Test
    @DisplayName("with ?challenge= it proves possession of that key; the proof can never be a client assertion")
    void proof() throws Exception {
        String challenge = "c" + UUID.randomUUID().toString().replace("-", "");
        Map<String, Object> document = document("?challenge=" + challenge);
        JWK published = JWK.parse(onlyKey(document));
        SignedJWT proof = SignedJWT.parse((String) document.get("proof"));

        assertThat(proof.getHeader().getType().toString()).isEqualTo("w360-sso-setup+jwt");
        assertThat(proof.getHeader().getKeyID()).isEqualTo(published.getKeyID());
        assertThat(proof.getHeader().getAlgorithm()).isEqualTo(published.getAlgorithm());
        assertThat(proof.verify(new RSASSAVerifier(published.toRSAKey()))).isTrue();

        JWTClaimsSet claims = proof.getJWTClaimsSet();
        assertThat(claims.getIssuer()).isEqualTo(FakeWorkeasy360.CLIENT_ID);
        assertThat(claims.getSubject()).isEqualTo(FakeWorkeasy360.CLIENT_ID);
        assertThat(claims.getAudience()).containsExactly(FAKE.issuer().replaceAll("/+$", "") + "/sso-setup");
        assertThat(claims.getAudience()).doesNotContain(FAKE.tokenEndpoint());
        assertThat(claims.getStringClaim("nonce")).isEqualTo(challenge);
        long lifetime = (claims.getExpirationTime().getTime() - claims.getIssueTime().getTime()) / 1000;
        assertThat(lifetime).isPositive().isLessThanOrEqualTo(300);
        assertThat(claims.getJWTID()).isNotBlank();
    }

    @Test
    @DisplayName("a malformed challenge is refused (400); the document is public and needs no session")
    void malformedChallenge() throws Exception {
        for (String bad : List.of("short", "has space here", "<script>alert(1)</script>", "x".repeat(257))) {
            assertThat(mvc.perform(get("/.well-known/workeasy360-sso").param("challenge", bad)).andReturn()
                    .getResponse().getStatus()).as(bad).isEqualTo(400);
        }
    }
}
