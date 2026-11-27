package com.workeasy360.backend.service;

import com.workeasy360.backend.domain.Certificate;
import com.workeasy360.backend.domain.Course;
import com.workeasy360.backend.domain.Enums.CertificateStatus;
import com.workeasy360.backend.domain.Settings;
import com.workeasy360.backend.domain.User;
import com.workeasy360.backend.dto.CertificateDtos.CertificateDto;
import com.workeasy360.backend.repo.Repos.CertificateRepo;
import com.workeasy360.backend.repo.Repos.CourseRepo;
import com.workeasy360.backend.repo.Repos.EnrollmentRepo;
import com.workeasy360.backend.repo.Repos.UserRepo;
import com.workeasy360.backend.repo.SettingsRepo;
import com.workeasy360.backend.web.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@Transactional
public class CertificateService {
    private static final SecureRandom RNG = new SecureRandom();
    private static final String ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

    private final CertificateRepo certificates;
    private final CourseRepo courses;
    private final UserRepo users;
    private final SettingsRepo settings;

    private final AuditService audit;
    private final EnrollmentRepo enrollments;
    public CertificateService(CertificateRepo certificates, CourseRepo courses, UserRepo users, SettingsRepo settings, AuditService audit, EnrollmentRepo enrollments) {
        this.audit = audit; this.enrollments = enrollments;
        this.certificates = certificates; this.courses = courses; this.users = users; this.settings = settings;
    }

    /** A certificate belongs to its course's organization; from any other organization it does not exist. */
    private Certificate inOrg(com.workeasy360.backend.security.CurrentUser user, String id) {
        Certificate c = certificates.findById(id).orElseThrow(() -> ApiException.notFound("Certificate"));
        String org = courses.findById(c.getCourseId()).map(Course::getOrgId).orElse(null);
        if (org != null && !org.equals(user.getOrgId())) throw ApiException.notFound("Certificate");
        return c;
    }

    public List<Certificate> forUser(String userId) { return certificates.findByUserId(userId); }
    public List<Certificate> allForOrg(String orgId) {
        Set<String> orgCourses = courses.findByOrgId(orgId).stream().map(Course::getId).collect(Collectors.toSet());
        return certificates.findAll().stream().filter(c -> orgCourses.contains(c.getCourseId())).toList();
    }

    /** Certificates with recipient, course, instructor and issuing organisation resolved in bulk (one query per table). */
    @Transactional(readOnly = true)
    public List<CertificateDto> views(List<Certificate> list) {
        Map<String, Course> courseById = courses.findAllById(list.stream().map(Certificate::getCourseId).distinct().toList()).stream()
                .collect(Collectors.toMap(Course::getId, Function.identity()));
        Set<String> userIds = new HashSet<>();
        list.forEach(c -> userIds.add(c.getUserId()));
        courseById.values().forEach(c -> userIds.add(c.getInstructorId()));
        Map<String, String> names = users.findAllById(userIds).stream().collect(Collectors.toMap(User::getId, User::getName));
        // The issuing organisation is the course's organisation: its name and logo appear on the certificate.
        Map<String, Settings> settingsByOrg = new HashMap<>();
        courseById.values().stream().map(Course::getOrgId).filter(java.util.Objects::nonNull).distinct()
                .forEach(orgId -> settings.findByOrgId(orgId).ifPresent(s -> settingsByOrg.put(orgId, s)));
        return list.stream().map(c -> {
            Course course = courseById.get(c.getCourseId());
            Settings org = course == null ? null : settingsByOrg.get(course.getOrgId());
            String issuer = c.getIssuerName() != null ? c.getIssuerName() : org == null ? null : org.getOrgName();
            String issuerLogo = org == null ? null : org.getOrgLogo();
            // The title at issue wins; older certificates without a snapshot fall back to the live title (never "Untitled").
            String live = course == null || course.getTitle() == null || course.getTitle().isBlank() ? null : course.getTitle();
            String title = c.getCourseTitle() != null && !c.getCourseTitle().isBlank() ? c.getCourseTitle() : live;
            return CertificateDto.of(c, status(c).name(), names.get(c.getUserId()), title,
                    course == null ? null : names.get(course.getInstructorId()), issuer, issuerLogo);
        }).toList();
    }

    public CertificateDto view(Certificate c) { return views(List.of(c)).get(0); }

    public Certificate issueIfAbsent(String userId, String courseId) {
        Optional<Certificate> existing = certificates.findByUserIdAndCourseId(userId, courseId);
        if (existing.isPresent() && !existing.get().getRevoked() && status(existing.get()) != CertificateStatus.EXPIRED) return existing.get();

        Course course = courses.findById(courseId).orElseThrow(() -> ApiException.notFound("Course"));
        int year = java.time.Year.now().getValue();
        String code;
        do {
            StringBuilder sb = new StringBuilder("WE360-" + year + "-");
            for (int i = 0; i < 6; i++) sb.append(ALPHA.charAt(RNG.nextInt(ALPHA.length())));
            code = sb.toString();
        } while (certificates.findByCertificateNumberIgnoreCase(code).isPresent());

        Instant now = Instant.now();
        Certificate cert = Certificate.builder()
                .certificateNumber(code).userId(userId).courseId(courseId).issuedAt(now)
                .expiresAt(course.getCertExpiryMonths() != null && course.getCertExpiryMonths() > 0
                        ? now.plus((long) (course.getCertExpiryMonths() * 30.4), ChronoUnit.DAYS) : null)
                .status(CertificateStatus.VALID).revoked(false)
                .courseTitle(course.getTitle() == null || course.getTitle().isBlank() ? null : course.getTitle())
                .issuerName(settings.findByOrgId(course.getOrgId()).map(Settings::getOrgName).orElse(null))
                .enrollmentId(enrollments.findByUserIdAndCourseId(userId, courseId).map(com.workeasy360.backend.domain.Enrollment::getId).orElse(null))
                .build();
        return certificates.save(cert);
    }

    public CertificateStatus status(Certificate c) {
        if (c.getRevoked()) return CertificateStatus.REVOKED;
        if (c.getExpiresAt() != null && c.getExpiresAt().isBefore(Instant.now())) return CertificateStatus.EXPIRED;
        if (c.getExpiresAt() != null && c.getExpiresAt().isBefore(Instant.now().plus(60, ChronoUnit.DAYS))) return CertificateStatus.EXPIRING;
        return CertificateStatus.VALID;
    }

    public Optional<Certificate> verify(String number) { return certificates.findByCertificateNumberIgnoreCase(number.trim()); }

    /** Controlled revocation (spec 8.1): an admin decision with a recorded reason. The record is kept, never deleted. */
    public void revoke(com.workeasy360.backend.security.CurrentUser user, String id, String reason) {
        Certificate c = inOrg(user, id);
        String r = reason == null ? "" : reason.trim();
        if (r.isEmpty()) throw ApiException.badRequest("Give a reason for revoking this certificate.");
        if (r.length() > 500) throw ApiException.badRequest("Keep the reason under 500 characters.");
        if (Boolean.TRUE.equals(c.getRevoked())) return;
        c.setRevoked(true);
        certificates.save(c);
        audit.record(user.getId(), user.getOrgId(), "certificate.revoke", c.getCertificateNumber() + ": " + r);
    }

    public Certificate renew(com.workeasy360.backend.security.CurrentUser user, String id) {
        Certificate c = inOrg(user, id);
        boolean admin = user.getRole() == com.workeasy360.backend.domain.Enums.Role.ADMIN;
        if (!admin && !c.getUserId().equals(user.getId())) throw ApiException.forbidden("Only the certificate's owner or an admin can renew it");
        Course course = courses.findById(c.getCourseId()).orElseThrow(() -> ApiException.notFound("Course"));
        if (course.getCertExpiryMonths() == null || course.getCertExpiryMonths() <= 0) throw ApiException.badRequest("This certificate does not expire");
        Instant now = Instant.now();
        c.setIssuedAt(now);
        c.setExpiresAt(now.plus((long) (course.getCertExpiryMonths() * 30.4), ChronoUnit.DAYS));
        return certificates.save(c);
    }
}
