package com.workeasy360.backend.sso.entitlement;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * Integration guide section 7: "A known denial never lapses into access - it is kept without expiry", while "a 503 is
 * never a denial; with no answer yet, access continues". The cache with a scripted client and a clock; no network.
 */
@DisplayName("Entitlement cache: a known denial never lapses into access; with no answer yet, an outage lets access continue")
class EntitlementDenialTest {

    private final UUID organization = UUID.randomUUID();
    private final TestClock clock = new TestClock();
    private final Scripted client = new Scripted();
    private final Workeasy360Entitlements entitlements = new Workeasy360Entitlements(client, clock);

    @Test
    @DisplayName("denied, then idle for days with WorkEasy360 down: still denied")
    void denialKeptThroughIdleAndOutage() {
        client.next.add(new EntitlementClient.Answer(false, false, "no_seat", null));
        assertThat(entitlements.accessFor(organization, "person-1").allowed()).isFalse();

        for (Duration idle : new Duration[] {Duration.ofHours(9), Duration.ofDays(3), Duration.ofDays(30)}) {
            clock.advance(idle);
            client.next.add(new EntitlementClient.Unavailable("WorkEasy360 is down"));
            Workeasy360Entitlements.Access access = entitlements.accessFor(organization, "person-1");
            assertThat(access.allowed()).as("after " + idle).isFalse();
            assertThat(access.reason()).isEqualTo("no_seat");
            clock.advance(Duration.ofMinutes(2)); // past the 60 s back-off before the next attempt
        }
    }

    @Test
    @DisplayName("only a fresh answer replaces a denial")
    void freshAllowReplacesDenial() {
        client.next.add(new EntitlementClient.Answer(false, false, "expired", null));
        assertThat(entitlements.accessFor(organization, "person-2").allowed()).isFalse();
        clock.advance(Duration.ofSeconds(61)); // a denial is asked again after 60 s
        client.next.add(new EntitlementClient.Answer(true, true, "entitled", 900));
        assertThat(entitlements.accessFor(organization, "person-2").allowed()).isTrue();
    }

    @Test
    @DisplayName("no answer known yet and WorkEasy360 down: access continues (a 503 is never a denial)")
    void outageWithoutAnswer() {
        client.next.add(new EntitlementClient.Unavailable("WorkEasy360 is down"));
        assertThat(entitlements.accessFor(organization, "person-3").allowed()).isTrue();
    }

    /** Answers (or throws) what the test queued; an empty queue is an outage. */
    private static final class Scripted extends EntitlementClient {
        final Deque<Object> next = new ArrayDeque<>();

        Scripted() {
            super(null);
        }

        @Override
        public Answer ask(UUID organizationId, String subject) throws Unavailable, Refused {
            Object reply = next.isEmpty() ? new Unavailable("no scripted answer") : next.poll();
            if (reply instanceof Unavailable unavailable) throw unavailable;
            if (reply instanceof Refused refused) throw refused;
            return (Answer) reply;
        }
    }

    private static final class TestClock extends Clock {
        private Instant now = Instant.parse("2026-12-01T09:00:00Z");

        void advance(Duration by) {
            now = now.plus(by);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
