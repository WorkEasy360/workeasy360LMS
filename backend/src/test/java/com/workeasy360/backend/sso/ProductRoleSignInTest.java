package com.workeasy360.backend.sso;

import static org.assertj.core.api.Assertions.assertThat;

import com.workeasy360.backend.sso.identity.OrganizationLinks;
import com.workeasy360.backend.sso.support.FakeWorkeasy360;
import com.workeasy360.backend.sso.support.SsoTestBase;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.test.web.servlet.MvcResult;

/** ADR-078 end to end: the product_role claim of a real (fake-provider) sign-in decides a new member's role, once. */
@EnabledIfEnvironmentVariable(named = "LMS_TEST_DB_URL", matches = ".+", disabledReason = "needs PostgreSQL: set LMS_TEST_DB_URL")
@DisplayName("product_role at sign-in: a new member's role, once; the creator is administrator; never more than mapped")
class ProductRoleSignInTest extends SsoTestBase {

    private String roleOf(String subject) {
        return jdbc.queryForObject("select u.role from users u join federated_identities f on f.user_id = u.id"
                + " where f.subject = ?", String.class, subject);
    }

    private void signInAs(UUID organization, String subject, Consumer<FakeWorkeasy360.IdTokenSpec> claims) throws Exception {
        MvcResult result = signInFresh("organization=" + organization, spec -> {
            spec.subject = subject;
            claims.accept(spec);
        });
        assertThat(ssoError(result)).as("sign-in of " + subject).isNull();
    }

    /** A new tenant, created by its first sign-in (whose claim does not matter). */
    private UUID newOrganization() throws Exception {
        UUID organization = UUID.randomUUID();
        signInAs(organization, uuid(), spec -> { });
        return organization;
    }

    @Test
    @DisplayName("the person whose sign-in creates the tenant is its administrator, whatever the claim says")
    void creator() throws Exception {
        UUID organization = UUID.randomUUID();
        String creator = uuid();
        signInAs(organization, creator, spec -> spec.extra.put("product_role", "viewer"));
        assertThat(roleOf(creator)).isEqualTo("ADMIN");
    }

    @Test
    @DisplayName("a new member gets the mapped role: admin, member, viewer, instructor, learner")
    void mapped() throws Exception {
        UUID organization = newOrganization();
        Map<String, String> expected = new LinkedHashMap<>();
        expected.put("admin", "ADMIN");
        expected.put("member", "LEARNER");
        expected.put("viewer", "LEARNER");
        expected.put("instructor", "INSTRUCTOR");
        expected.put("learner", "LEARNER");
        for (Map.Entry<String, String> claim : expected.entrySet()) {
            String person = uuid();
            signInAs(organization, person, spec -> spec.extra.put("product_role", claim.getKey()));
            assertThat(roleOf(person)).as(claim.getKey()).isEqualTo(claim.getValue());
        }
    }

    @Test
    @DisplayName("absent, unknown, malformed, owner, super-admin, platform, or organization_roles only: the default role")
    void defaultRole() throws Exception {
        UUID organization = newOrganization();
        List<Consumer<FakeWorkeasy360.IdTokenSpec>> cases = List.of(
                spec -> { },
                spec -> spec.extra.put("product_role", "manager"),
                spec -> spec.extra.put("product_role", "Admin"),
                spec -> spec.extra.put("product_role", "admin; drop table users"),
                spec -> spec.extra.put("product_role", "owner"),
                spec -> spec.extra.put("product_role", "super_admin"),
                spec -> spec.extra.put("product_role", "platform"),
                spec -> spec.extra.put("product_role", List.of("admin")),
                spec -> spec.extra.put("organization_roles", List.of("owner", "admin")));
        for (int i = 0; i < cases.size(); i++) {
            String person = uuid();
            signInAs(organization, person, cases.get(i));
            assertThat(roleOf(person)).as("case " + i).isEqualTo("LEARNER");
        }
    }

    @Test
    @DisplayName("applied when the account is created only: no re-sync at a later sign-in, an LMS administrator's change stays")
    void createdOnly() throws Exception {
        UUID organization = newOrganization();
        String person = uuid();
        signInAs(organization, person, spec -> spec.extra.put("product_role", "member"));
        assertThat(roleOf(person)).isEqualTo("LEARNER");

        signInAs(organization, person, spec -> spec.extra.put("product_role", "admin")); // the policy changed later
        assertThat(roleOf(person)).isEqualTo("LEARNER");

        jdbc.update("update users set role = 'INSTRUCTOR' where id = (select user_id from federated_identities where subject = ?)",
                person); // an LMS administrator changed it under People
        signInAs(organization, person, spec -> spec.extra.put("product_role", "viewer"));
        assertThat(roleOf(person)).isEqualTo("INSTRUCTOR");
    }

    @Test
    @DisplayName("a tenant an operator linked does not make its first arrival an administrator; the claim decides")
    void operatorLinkedTenant() throws Exception {
        UUID organization = UUID.randomUUID();
        String orgId = "org-linked-" + UUID.randomUUID().toString().substring(0, 8);
        jdbc.update("insert into organizations (id, name, slug, status) values (?, 'Linked Academy', ?, 'ACTIVE')", orgId, orgId);
        links.insert(FAKE.issuer(), organization, orgId, OrganizationLinks.BY_OPERATOR, java.time.Instant.now());

        String first = uuid();
        signInAs(organization, first, spec -> spec.extra.put("product_role", "member"));
        assertThat(roleOf(first)).isEqualTo("LEARNER");
        String admin = uuid();
        signInAs(organization, admin, spec -> spec.extra.put("product_role", "admin"));
        assertThat(roleOf(admin)).isEqualTo("ADMIN");
    }

    @Test
    @DisplayName("the audit record of a new account names where its role came from")
    void audited() throws Exception {
        UUID organization = newOrganization();
        String person = uuid();
        signInAs(organization, person, spec -> spec.extra.put("product_role", "instructor"));
        String detail = jdbc.queryForObject("select a.detail from audit_events a join federated_identities f on f.user_id = a.actor_id"
                + " where f.subject = ? and a.action = 'workeasy360.account_created'", String.class, person);
        assertThat(detail).contains("role INSTRUCTOR").contains("product_role 'instructor'");
    }
}
