package com.workeasy360.backend.domain;

import jakarta.persistence.*;
import lombok.*;
import java.time.Instant;

/** A member's report of a community post, open until a moderator resolves it. */
@Entity @Table(name = "post_reports")
@Getter @Setter @NoArgsConstructor @AllArgsConstructor @Builder
public class PostReport {
    @Id private String id;
    @Column(name = "post_id", nullable = false, length = 40) private String postId;
    @Column(name = "reporter_id", nullable = false, length = 40) private String reporterId;
    @Column(name = "org_id", nullable = false, length = 40) private String orgId;
    @Column(length = 500) private String reason;
    @Column(name = "created_at", nullable = false) private Instant createdAt;
    @Column(name = "resolved_at") private Instant resolvedAt;
    @Column(name = "resolved_by", length = 40) private String resolvedBy;

    @PrePersist void prePersist() { if (id == null) id = Ids.next("rep"); if (createdAt == null) createdAt = Instant.now(); }
}
