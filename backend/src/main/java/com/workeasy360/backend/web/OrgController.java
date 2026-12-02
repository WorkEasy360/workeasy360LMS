package com.workeasy360.backend.web;

import com.workeasy360.backend.domain.Enums.Role;
import com.workeasy360.backend.domain.Plan;
import com.workeasy360.backend.domain.Subscription;
import com.workeasy360.backend.repo.Repos.PlanRepo;
import com.workeasy360.backend.repo.Repos.SubscriptionRepo;
import com.workeasy360.backend.security.CurrentUser;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The signed-in organization's LMS plan, read-only for its academy admins (development note §12: plans, entitlement and
 * balances are owned by the platform's billing service; the LMS shows them only to authorized billing roles).
 */
@RestController
@RequestMapping("/api/org")
public class OrgController {
    private final SubscriptionRepo subscriptions;
    private final PlanRepo plans;
    public OrgController(SubscriptionRepo subscriptions, PlanRepo plans) { this.subscriptions = subscriptions; this.plans = plans; }

    @GetMapping("/subscription")
    public Map<String, Object> subscription(@AuthenticationPrincipal CurrentUser user) {
        if (user == null) throw new ApiException(org.springframework.http.HttpStatus.UNAUTHORIZED, "Sign in to continue");
        if (user.getRole() != Role.ADMIN) throw ApiException.forbidden("Only academy admins can see the plan");
        Subscription s = subscriptions.findFirstByOrgIdOrderByCreatedAtDesc(user.getOrgId()).orElseThrow(() -> ApiException.notFound("Subscription"));
        Plan p = plans.findById(s.getPlanId()).orElse(null);
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("name", p == null ? s.getPlanId() : p.getName());
        out.put("status", s.getStatus());
        out.put("validUntil", "TRIAL".equals(s.getStatus()) && s.getTrialEndsAt() != null ? s.getTrialEndsAt() : s.getRenewsAt());
        out.put("maxUsers", p == null ? null : p.getMaxUsers());
        out.put("maxCourses", p == null ? null : p.getMaxCourses());
        return out;
    }
}
