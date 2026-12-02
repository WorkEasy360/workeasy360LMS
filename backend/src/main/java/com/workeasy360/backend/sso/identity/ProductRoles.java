package com.workeasy360.backend.sso.identity;

import com.workeasy360.backend.domain.Enums.Role;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * WorkEasy360's default product role (ADR-078, {@code docs/auto-trial/product-roles.md}): the ID token's
 * {@code product_role} claim, under the {@code organization} scope, mapped onto an LMS role for a person who signs in
 * for the first time.
 *
 * <ul>
 *   <li>The claim is accepted only as a lower-case identifier ({@code ^[a-z][a-z0-9_]{1,31}$}); anything else is
 *       treated as absent.</li>
 *   <li>The generic names of the platform's policy ({@code admin}, {@code member}, {@code viewer}) and the LMS's own
 *       role names ({@code instructor}, {@code learner}), which Super Admin may also put in the policy (section 4), map
 *       as {@link #MAPPING} says. LMS has no read-only role, so {@code viewer} is a learner.</li>
 *   <li>An absent or unknown claim gives {@code WORKEASY360_DEFAULT_ROLE} (learner by default), as before.</li>
 *   <li>Never from a claim: the platform owner role ({@link Role#PLATFORM}), or any name with owner, super or platform
 *       in it; they are simply unknown. The organization's first person (who created it) is its administrator
 *       whatever the claim says, and {@code organization_roles} is never read.</li>
 *   <li>Applied when the account is created only. A returning person keeps the role an LMS administrator gave them.</li>
 * </ul>
 */
public final class ProductRoles {

    /** The claim's shape (product-roles.md section 3, shared connector). */
    static final Pattern CLAIM = Pattern.compile("^[a-z][a-z0-9_]{1,31}$");

    /** Claim value → LMS role. Deliberately closed: nothing outside it grants a role. */
    static final Map<String, Role> MAPPING = Map.of(
            "admin", Role.ADMIN,
            "member", Role.LEARNER,
            "viewer", Role.LEARNER,
            "instructor", Role.INSTRUCTOR,
            "learner", Role.LEARNER);

    private ProductRoles() {
    }

    /** The claim when it is a well-formed product role name; otherwise {@code null} (absent). */
    public static String readClaim(Object raw) {
        return raw instanceof String value && CLAIM.matcher(value).matches() ? value : null;
    }

    /** The role a new member gets: the mapped claim, or the default when it is absent or unknown. */
    public static Role forNewMember(String claim, Role defaultRole) {
        Role mapped = claim == null ? null : MAPPING.get(claim);
        return mapped != null ? mapped : defaultRole;
    }

    /**
     * {@code WORKEASY360_DEFAULT_ROLE}: {@code learner} or {@code instructor}. An administrator is never a default; a
     * WorkEasy360 administrator arrives with {@code product_role=admin}.
     *
     * @throws IllegalArgumentException for any other value
     */
    public static Role defaultRole(String configured) {
        String value = configured == null || configured.isBlank() ? "learner" : configured.strip().toLowerCase(Locale.ROOT);
        return switch (value) {
            case "learner" -> Role.LEARNER;
            case "instructor" -> Role.INSTRUCTOR;
            default -> throw new IllegalArgumentException(
                    "WORKEASY360_DEFAULT_ROLE must be learner or instructor, not '" + value + "'.");
        };
    }

    /** "the claim 'admin'" or "the default" (audit wording). */
    static String source(String claim) {
        return claim != null && MAPPING.containsKey(claim) ? "product_role '" + claim + "'"
                : claim != null ? "the default (unknown product_role '" + claim + "')" : "the default";
    }
}
