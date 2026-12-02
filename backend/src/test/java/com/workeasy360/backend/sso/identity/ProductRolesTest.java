package com.workeasy360.backend.sso.identity;

import static com.workeasy360.backend.domain.Enums.Role.ADMIN;
import static com.workeasy360.backend.domain.Enums.Role.INSTRUCTOR;
import static com.workeasy360.backend.domain.Enums.Role.LEARNER;
import static com.workeasy360.backend.domain.Enums.Role.PLATFORM;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** ADR-078 / product-roles.md: the product_role claim, checked and mapped onto LMS roles. No database needed. */
@DisplayName("product_role (ADR-078): the claim's shape, the mapping onto LMS roles, and the default role")
class ProductRolesTest {

    @Test
    @DisplayName("only a lower-case identifier of 2-32 characters is read; anything else is treated as absent")
    void claimShape() {
        assertThat(ProductRoles.readClaim("admin")).isEqualTo("admin");
        assertThat(ProductRoles.readClaim("sales_rep2")).isEqualTo("sales_rep2");
        assertThat(ProductRoles.readClaim("a" + "b".repeat(31))).as("32 characters").isNotNull();
        for (Object bad : new Object[] {null, "", "a", "Admin", "ADMIN", "admin!", "9admin", "_admin", "ad min", "admin\n",
                "a".repeat(33), 42, true, List.of("admin"), Map.of("role", "admin")}) {
            assertThat(ProductRoles.readClaim(bad)).as(String.valueOf(bad)).isNull();
        }
    }

    @Test
    @DisplayName("admin, member, viewer (the platform's names) and instructor, learner (LMS's own) map as documented")
    void mapping() {
        assertThat(ProductRoles.forNewMember("admin", LEARNER)).isEqualTo(ADMIN);
        assertThat(ProductRoles.forNewMember("member", INSTRUCTOR)).isEqualTo(LEARNER);
        assertThat(ProductRoles.forNewMember("viewer", INSTRUCTOR)).as("LMS has no read-only role").isEqualTo(LEARNER);
        assertThat(ProductRoles.forNewMember("instructor", LEARNER)).isEqualTo(INSTRUCTOR);
        assertThat(ProductRoles.forNewMember("learner", INSTRUCTOR)).isEqualTo(LEARNER);
    }

    @Test
    @DisplayName("an absent or unknown claim gives the default role")
    void absentOrUnknown() {
        assertThat(ProductRoles.forNewMember(null, LEARNER)).isEqualTo(LEARNER);
        assertThat(ProductRoles.forNewMember(null, INSTRUCTOR)).isEqualTo(INSTRUCTOR);
        assertThat(ProductRoles.forNewMember("manager", LEARNER)).isEqualTo(LEARNER);
        assertThat(ProductRoles.forNewMember(ProductRoles.readClaim("Admin"), LEARNER)).isEqualTo(LEARNER);
    }

    @Test
    @DisplayName("an attempt to get owner, super-admin or a platform role gets the default, never more")
    void neverOwnerOrPlatform() {
        for (String claim : List.of("owner", "super_admin", "superadmin", "platform", "platform_owner", "staff", "root",
                "system", "workeasy360_admin")) {
            assertThat(ProductRoles.forNewMember(ProductRoles.readClaim(claim), LEARNER)).as(claim).isEqualTo(LEARNER);
        }
        assertThat(ProductRoles.MAPPING.values()).doesNotContain(PLATFORM);
        assertThat(ProductRoles.MAPPING.keySet()).noneMatch(k -> k.contains("owner") || k.contains("super")
                || k.contains("platform"));
    }

    @Test
    @DisplayName("WORKEASY360_DEFAULT_ROLE is learner (the default) or instructor; an administrator is never a default")
    void defaultRole() {
        assertThat(ProductRoles.defaultRole(null)).isEqualTo(LEARNER);
        assertThat(ProductRoles.defaultRole(" ")).isEqualTo(LEARNER);
        assertThat(ProductRoles.defaultRole("learner")).isEqualTo(LEARNER);
        assertThat(ProductRoles.defaultRole(" Instructor ")).isEqualTo(INSTRUCTOR);
        for (String bad : List.of("admin", "platform", "owner", "teacher")) {
            assertThatThrownBy(() -> ProductRoles.defaultRole(bad)).as(bad).isInstanceOf(IllegalArgumentException.class);
        }
    }
}
