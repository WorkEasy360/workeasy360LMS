package com.workeasy360.backend.web;

import com.workeasy360.backend.domain.Certificate;
import com.workeasy360.backend.dto.CertificateDtos.CertificateDto;
import com.workeasy360.backend.security.CurrentUser;
import com.workeasy360.backend.service.CertificateService;
import com.workeasy360.backend.service.PermissionService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/certificates")
public class CertificateController {
    private final CertificateService service;
    private final PermissionService perm;
    public CertificateController(CertificateService service, PermissionService perm) { this.service = service; this.perm = perm; }

    @GetMapping
    public List<CertificateDto> list(@AuthenticationPrincipal CurrentUser user, @RequestParam(defaultValue = "false") boolean all) {
        List<Certificate> certs = (all && perm.isAdmin(user)) ? service.allForOrg(user.getOrgId()) : service.forUser(user.getId());
        return service.views(certs);
    }

    @GetMapping("/verify/{number}")
    public CertificateDto verify(@PathVariable String number) {
        Certificate c = service.verify(number).orElseThrow(() -> ApiException.notFound("Certificate"));
        return service.view(c);
    }

    public record RevokeRequest(String reason) {}

    @PostMapping("/{id}/revoke")
    public void revoke(@AuthenticationPrincipal CurrentUser user, @PathVariable String id, @RequestBody(required = false) RevokeRequest req) {
        if (!perm.isAdmin(user)) throw ApiException.forbidden("Only an admin can revoke a certificate");
        service.revoke(user, id, req == null ? null : req.reason());
    }

    @PostMapping("/{id}/renew")
    public CertificateDto renew(@AuthenticationPrincipal CurrentUser user, @PathVariable String id) {
        return service.view(service.renew(user, id));
    }
}
