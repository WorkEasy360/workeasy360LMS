# WorkEasy360 LMS & Community

A simple learning platform for small businesses, trainers and their learners: create a course, enrol learners, teach,
answer questions, track progress and issue certificates. One application with three role-based views — **Academy
Admin**, **Instructor** and **Learner** — and one WorkEasy360 account per person (a person who teaches and learns
switches view from the top bar). The structure follows the *LMS & Community Development Note v2*.

| View | Menu |
| --- | --- |
| Academy Admin | Home · Courses (All / My Courses / Drafts / In Review / Published / Archived / Certificate Records) · People (learners, instructors, teams) · Community (Feed & Groups / Unanswered Questions / Reported Content) · Reports · Settings (Academy Profile / Learning & Certificates / Roles & Access / Notifications / WorkEasy Connect) |
| Instructor | Home · My Courses (Assigned / Submissions / Course Results) · Community (My Groups / Questions) · Progress |
| Learner | Home · My Learning · Courses (catalogue) · Community · Certificates — four bottom tabs on phones |

Common utilities in the top bar: organization and view switch, search, AI Assistant (the contextual assistant), notifications,
Help & Support. Skills taxonomies, learning journeys, gamification and native third-party connectors are deliberately not
separate menus (note §13); older links to those screens redirect to the screen that now owns the job.

- **Frontend:** zero-build vanilla ES modules (no Node/npm), hash router, served by any static server.
- **Backend:** Java 21 / Spring Boot 3.3 / Spring Security (JWT) / JPA / Flyway, PostgreSQL 16 (or H2 for zero-install dev).

## 1. Quick start (local development)

**Prerequisites:** JDK 21 and Maven 3.9+ on `PATH`; for the `postgres` profile a PostgreSQL 16 server (or Docker);
any static file server for the frontend (`serve.ps1` needs only Windows PowerShell). No Node/npm.

```
# A) fastest: no database to install (dev profile = H2 file DB in backend/data, demo data seeded, random JWT key)
cd backend && mvn spring-boot:run

# B) PostgreSQL (what production uses)
docker compose -f backend/docker-compose.yml up -d        # or any PostgreSQL 16 with database/role we360
cp backend/.env.example backend/.env                      # then set JWT_SECRET (required) and, first time, APP_SEED_ENABLED=true
cd backend && set -a && . ./.env && set +a && mvn spring-boot:run -Dspring-boot.run.profiles=postgres

# frontend (either)
start.cmd                                                  # Windows: static server on :5173 + opens the app
powershell -File serve.ps1 -Port 5173                      # or: python -m http.server 5173 / npx serve / nginx …
```

`backend/.env` is ignored by Git. `tools/` may hold optional, untracked portable copies of the JDK, Maven and
PostgreSQL for machines without admin rights; `. tools/env.sh` puts them on `PATH` when present and loads `backend/.env`.

Open http://localhost:5173 — plain browsing is real-accounts only (sign up, or an admin creates you). The demo workspaces exist solely for tests and demos: open http://localhost:5173/?as=learner (or instructor/admin) to use the seeded demo accounts (only present when demo seeding is on; password
`password123`): `admin@workeasy360.dev` (admin), `daniel@workeasy360.dev` (instructor), `maya@workeasy360.dev`
(learner). The API listens on http://localhost:8080 (OpenAPI UI at `/docs`).

## 2. Architecture

```
index.html ─ src/app.js (routes, session, hydration)          backend/ (Spring Boot)
   src/lib        dom helper, event bus, localStorage store,     web/        REST controllers (+ GlobalExceptionHandler)
                  seed data for the offline demo                  service/    business rules, permissions, notifications
   src/services   API client + domain services (local cache       ai/         provider abstraction, mock, OpenAI/Anthropic
                  first, background sync to the backend)          domain/     JPA entities   repo/ Spring Data repositories
   src/pages      screens      src/components  design system,     security/   JWT filter + service, CurrentUser
                  brand, floating AI agent (Agent.js)
   src/assets     brand artwork (logo, mark, agent)    src/lib/vendor  qrcode-generator (MIT) for certificate QR codes
   src/builder    content blocks, AI quiz panel                   resources/db/migration  Flyway V1…V7
   src/guide      in-product guide engine and guide definitions   storage/    uploaded videos (FILE_STORAGE_PATH)
   tests/         in-browser regression suites
```

**Data flow.** The frontend keeps a localStorage cache (`we360.v3.*`) so pages render instantly and the app still works
as an offline demo. When a JWT is present the backend is authoritative: on login/refresh `hydrateIfAuthor()` pulls the
user's courses, learning state, skills, community, people, notifications and settings; every mutation is pushed to the
API (course edits are serialised per course by `courseSync.js`). Learner progress, quiz attempts, submissions,
certificates, skills, AI generations, coach data and notifications are computed and stored **only** on the backend.

**Backend layering.** Controllers validate input and delegate to services; `PermissionService` centralises role rules
(`isAdmin`, `canEditCourse`, `canManageEnrollments`, `canViewAnalytics`); `ApiException` maps to 400/403/404/409/422;
unexpected errors return a generic 500 without internals. Flyway runs at startup and Hibernate validates the schema.

## 3. Roles and authentication

| Role | Can |
| --- | --- |
| Learner | Sign up publicly, browse the catalogue (published courses only), take free courses, buy paid ones, learn, take quizzes/assignments, earn and download certificates, ask questions, report posts |
| Instructor | Everything a learner can (via the *My Learning* view) plus: create/edit assigned courses, submit for review, enrol learners, review assignments, course results, AI drafting, answer/close/pin discussions, review reported posts |
| Admin | Everything plus: any course, approve or return courses with feedback, publish/archive/delete, people and teams, community groups, certificate records and audited revocation, reports, settings |

**Sign in with WorkEasy360 Accounts** (the WorkEasy360 identity provider) is built in: OpenID Connect authorization
code + PKCE with `private_key_jwt`, ending in a server-side session behind an httpOnly, Secure, SameSite=Lax cookie (no
token reaches the browser), back-channel logout on every instance, and WorkEasy360's entitlement checked on its
cadence. It is off until the `WORKEASY360_*` settings are present; password sign-in keeps working next to it unless
`WORKEASY360_SSO_ONLY=true`. Registration, settings, operator commands and local runs: [docs/workeasy360-sso.md](docs/workeasy360-sso.md).

Password login (`POST /api/auth/login`) returns an HS256 JWT (`JWT_SECRET`, expiry `JWT_EXPIRY_MINUTES`) sent as
`Authorization: Bearer …`. Passwords are BCrypt-hashed. Only `/api/auth/**`, certificate verification and the API docs
are public. A missing, expired or invalid token yields `401`; a valid token with the wrong role yields `403`. Deactivated people (`status = INACTIVE`) cannot sign in. Ownership is checked server-side for every
per-user resource (progress, notifications, coach conversations, plans, submissions, certificate renewal); e-mail
addresses are only disclosed to admins and to the person themself.

Hardening the server enforces regardless of the client: quiz attempts are **scored server-side** from the submitted
answers against the stored quiz (a client-reported score is never trusted); 10 failed sign-ins pause an account for
15 minutes (`429`); community posts/comments reject colliding ids (same author → idempotent re-push, anyone else →
`403`) and over-length content (`400`); external video links must be absolute `http(s)` URLs; a write the database
refuses maps to `400`, never a `500`. When a session expires mid-use, the app signs out and returns to sign-in.

## 4. Database and migrations

- **postgres profile** (production): `DB_HOST / DB_PORT / DB_NAME / DB_USERNAME / DB_PASSWORD`.
  Create database `we360` owned by role `we360`, or run `docker compose -f backend/docker-compose.yml up -d`.
  The schema is created by Flyway on first start. Database contents are runtime data and are never committed.
  Without admin rights on Windows, an untracked portable server can live in `tools/pgsql` with its cluster in
  `tools/pgdata` (`initdb -D tools/pgdata -U postgres --auth=trust -E UTF8`, then
  `pg_ctl -D tools/pgdata -o "-p 5432" start`).
- **dev profile** (default): H2 file database in PostgreSQL mode at `backend/data/we360` — same entities, same
  migrations, zero install.
- **Migrations** live in `backend/src/main/resources/db/migration` (`V1__init` … `V13__certificate_snapshot`). They run
  automatically at startup. Never edit an applied migration (Flyway checksums will fail); add `V14__<change>.sql`.
  `V12` adds answered/closed question threads and post reports; `V13` stores each certificate's course title, issuer and
  enrolment at issue (older certificates are not backfilled from today's titles).
- **Known issue:** `V11__organizations` uses PostgreSQL's `timestamptz`, which H2 doesn't understand, so the H2 `dev`
  profile can't migrate a fresh database. Use the PostgreSQL profile until a follow-up migration strategy for H2 exists.
  Migrations are additive and production-safe (no data-destroying statements).
- **Seed data** (`DataSeeder`) runs only when the `users` table is empty and `APP_SEED_ENABLED=true`. It is idempotent
  and matches the frontend's offline seed (`src/lib/mockData.js`), so demo ids (`u-maya`, `c-sales`, …) line up.

## 5. Configuration (environment variables)

Copy `backend/.env.example` and export the values (never commit real secrets).

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_PROFILE` | `dev` | `dev` (H2) or `postgres` |
| `SERVER_PORT` | `8080` | API port |
| `JWT_SECRET` | none (**required**) | HS256 signing secret, random, 32+ characters. The backend refuses to start without it on any profile except `dev`, where a random per-run key is generated if it is unset. Generate one with `openssl rand -base64 48`; keep it in the environment or an untracked `backend/.env`. |
| `JWT_EXPIRY_MINUTES` | `720` | Token lifetime |
| `CORS_ORIGINS` | `http://localhost:5173` | Comma-separated frontend origins |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD` | none, `587` | Outgoing e-mail. Leave `SMTP_HOST` empty to run without e-mail: notifications stay in-app and password resets are handed over by an admin |
| `SMTP_FROM`, `SMTP_STARTTLS` | `SMTP_USERNAME`, `true` | Sender address; STARTTLS on by default |
| `APP_PUBLIC_URL` | none | Absolute base for links in e-mails (e.g. `https://lms.example.com`). Required for usable reset links in mails |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` | `localhost`, `5432`, `we360`, `we360`, `we360` | PostgreSQL connection (postgres profile) |
| `FILE_STORAGE_PATH` | `./storage` | Folder for uploaded videos |
| `MAX_VIDEO_MB` | `500` | Hard upload limit (admins can set a lower one in Settings) |
| `APP_SEED_ENABLED` | `true` on `dev`, `false` elsewhere | Seed demo accounts and courses on an empty database. The demo password is public: never enable in production |
| `AI_ENABLED` | `false` | `false` = deterministic local mock provider (no network, no key) |
| `AI_PROVIDER` | `mock` | `mock`, `openai` (or any OpenAI-compatible gateway) or `anthropic` |
| `AI_API_KEY` | – | Provider key; held in memory only, never stored or returned by the API |
| `AI_MODEL` | – | e.g. `gemini-2.5-flash`, `gpt-4o-mini`, `claude-sonnet-4-5` |
| `AI_BASE_URL` | provider default | Optional gateway/proxy base URL. Google Gemini: `AI_PROVIDER=openai` with `https://generativelanguage.googleapis.com/v1beta/openai` |
| `AI_REASONING_EFFORT` | – | OpenAI-compatible providers only: `none`, `low`, `medium` or `high`. Lower is cheaper and faster |
| `AI_TIMEOUT_SECONDS` | `60` | Provider call timeout |
| `AI_MAX_INPUT_CHARS` | `12000` | Prompt input cap |
| `AI_MAX_OUTPUT_TOKENS` | `4000` | Provider output cap |
| `AI_MAX_QUESTIONS` | `25` | Max questions per quiz generation |
| `AI_DEDUPE_MINUTES` | `10` | Identical request within this window returns the previous generation |
| `PAYMENTS_PROVIDER` | `none` | `none` (purchases refused safely) or `mock` (development only); a real provider needs an implementation |
| `PAYMENTS_MOCK_ALLOWED` | `false` | Must be `true` for the mock provider to work; never in production |
| `PAYMENTS_API_KEY`, `PAYMENTS_WEBHOOK_SECRET` | – | Credentials for a real provider; environment only |
| `PAYMENTS_CURRENCY` | `INR` | Default currency for new prices |
| `WORKEASY360_ISSUER`, `WORKEASY360_CLIENT_ID`, `WORKEASY360_REDIRECT_URI`, `WORKEASY360_KEY_ID`, `WORKEASY360_PRIVATE_KEY_FILE` (or `WORKEASY360_PRIVATE_KEY`) | none | Sign in with WorkEasy360 Accounts. All or none: some but not all refuses to start. See [docs/workeasy360-sso.md](docs/workeasy360-sso.md) |
| `WORKEASY360_PRODUCT_CODE`, `WORKEASY360_POST_LOGOUT_REDIRECT_URI` | `workeasy_lms`, none | The product code the ID token must carry; the registered post-logout URI ("sign out of WorkEasy360 too") |
| `WORKEASY360_SSO_ONLY` | `false` | `true` = WorkEasy360 is the only way in: password sign-in, sign-up, resets and bearer tokens are refused |
| `WORKEASY360_AUTO_PROVISION` | `true` | A first sign-in from an unlinked WorkEasy360 organization creates its WorkEasyLMS organization; `false` = an operator links it first (`java -jar backend.jar w360sso link ...`) |
| `WORKEASY360_LINK_BY_VERIFIED_EMAIL` | `false` | An existing account with the signing-in address is refused (`account_conflict`) until an operator links it (`w360sso link-user ... --actor= --reason=`); `true` = the sign-in links it, same organization only, never a linked account, audited |
| `LMS_SESSION_IDLE_TIMEOUT` | `8h` | Idle timeout of a WorkEasy360 sign-in's server-side session |

Frontend: the API base is `http://localhost:8080/api` by default; for another host set
`window.WE360_API_BASE = "https://api.example.com/api"` in a `<script>` before `src/app.js` in `index.html`.

## 6. AI features

`backend/.../ai/` provides one `AiProvider` interface with three implementations (mock, OpenAI-compatible, Anthropic),
selected by `AiProviderFactory`. Every generation is validated (`AiValidation`), size-limited, de-duplicated by input
hash, retried once, and audited in `ai_generations` (prompt version, status, tokens). Nothing is published
automatically: the **AI Course Builder** and **AI Quiz Generator** produce drafts an author applies explicitly; the
**Learning Coach** answers only from the learner's own bounded context (courses, progress, skills, journeys,
recommendations) and never receives passwords, tokens, keys or other users' data. Recommendations, next steps and
learning plans are deterministic and work with `AI_ENABLED=false`; the coach chat degrades to the mock provider.

The assistant's identity, role model and security policy are the **WorkEasy360 master agent prompt** at
`backend/src/main/resources/prompts/workeasy360-agent.md` — edit that file to evolve the assistant's behaviour, no
code change needed. When a real provider runs, `Prompts.COACH_SYSTEM` (`learning-coach-v3`) sends it ahead of a
runtime profile (tenant-scoped context, the role's operations as the only tools), the persona and scope rules
(talks like a colleague, product topics only, the user's own panel only, nothing confidential) and the strict JSON
reply contract; it adds roughly 7k tokens of input per message, priced by your AI provider. The mock provider ignores it.

The **Work Easy AI Agent** (`src/components/Agent.js`) is the floating agent on every signed-in page: the robot
launcher bottom-right opens a side panel with suggested questions, conversation history and guided tours for the
user's role. It uses the same coach endpoints (`/api/coach/message`, `/api/coach/conversations`), so answers stay
grounded in the user's own record; in the lesson player it also sends the current lesson. It is hidden on `/coach`,
the full-page version of the same conversation.

**Tasks.** The agent can carry out in-product work for the person it is talking to
(`service/AgentOperationsService.java`):

| Role | Tasks |
|---|---|
| Learner | enrol in a free published course |
| Instructor | create a draft course, publish one of their courses (or submit it for review), assign a course to a learner |
| Admin | the instructor tasks for any course, plus add a person, activate or deactivate an account, change a role, set a course's instructor, issue a password-reset link |

Every person can also be offered buttons to open the screens of their own panel. The model only *proposes* a task.
The backend validates the proposal against what that person may see and writes the button label and confirmation
text itself. Nothing runs until the person presses the button. The task then runs through the same services the
screens use, with the person's own permissions (`POST /api/coach/messages/{id}/operations/{index}`).

Each task:

- runs at most once and is audited as `agent.<task>`;
- updates other open screens through the live-update stream;
- shows a one-time temporary password or reset link once, without storing it.

Instructors and staff also get a bounded "workspace" context: the courses they manage and the people they may act
on, with whatever the question names listed first.

## 6a. Sign-up, free and paid courses, purchases

- **Public sign-up** (`POST /api/auth/register`, page `#/signup`): name, e-mail, password (8+ characters with a letter and
  a digit). Every self-registered account is a `LEARNER`; a role in the request is ignored. Duplicate e-mails → 409.
  The response signs the learner in (same JWT flow as login).
- **Pricing:** each course has `price_cents` (0 = free) and `currency` (`INR`, `USD`, `EUR`, `GBP`), set by the course's
  instructor or an admin in the Builder ("Price"). Cards and details show **FREE** or **PAID · ₹X**.
- **Access rule** (`AccessService`, enforced on lessons, progress, quizzes, submissions, video streams and course
  trees): content is readable by the course's editors, by anyone holding an entitlement (an `enrollments` row with
  `source` FREE, PURCHASE or ASSIGNED), and by any signed-in user for a published free course. A paid course without
  entitlement is *visible* (title, syllabus, price) but the API returns `402` for its content and a redacted tree.
- **Purchases** (`orders`, `payments` tables; V7): `POST /api/orders {courseId}` opens a PENDING order (one per learner
  and course; 409 once entitled), the checkout page (`#/checkout/:orderId`) drives the provider, and only
  `OrderService.confirm` — fed by the provider's verdict — moves an order to SUCCESS / FAILED / CANCELLED / REFUNDED.
  SUCCESS creates the entitlement in the same transaction. Orders are private to their owner (admins may list all).
- **Providers** (`payments/PaymentProvider`): `none` (default; purchases answer 503 and nothing is ever unlocked) and
  `mock` (local development only: the checkout page offers "pay / fail / cancel" outcomes, and the outcome endpoint
  exists only when `PAYMENTS_PROVIDER=mock` **and** `PAYMENTS_MOCK_ALLOWED=true`). A real provider implements the
  interface (checkout session + a signed callback that calls `confirm`); its key and webhook secret come from
  `PAYMENTS_API_KEY` / `PAYMENTS_WEBHOOK_SECRET`. Without a real provider, production can sell nothing — by design.

## 6b. Brand

The UI uses the WorkEasy360 palette shared with WorkEasy360 Booking, defined once in `src/styles/tokens.css`: navy
`#13222E` (sidebar, sign-in), green `#00BF62` (primary actions; `#008F49` for green text), background `#F6F8F9`,
borders `#E1E7EB`, text `#17232D` / `#667581`. The official logo, the "W" mark (also the favicon) and the agent artwork
are in `src/assets/brand/` (right-sized copies of the company artwork) and are rendered by `src/components/Brand.js`.

**Certificates** (`CertificateView` in `src/pages/Certificates.js`) are A4 landscape: navy and gold frame, the issuing
organisation’s own logo (uploaded under Admin → Settings → Organisation logo; its name until then), "Certificate of
Completion" (Cinzel), the recipient in script (Great Vibes), the course, the course instructor's signature, a gold seal
with the W mark, a "Powered by WorkEasyLMS · workeasy360.com" credit — our advertisement on every certificate a
customer issues — and a QR code that
opens the public verification page (`#/verify/<ID>`). `GET /api/certificates` and the public
`GET /api/certificates/verify/{number}` return `recipientName`, `courseTitle`, `instructorName`, `issuer` and `issuerLogo`, so a
certificate reads correctly on any device; no e-mail address is exposed. "Print / save PDF" prints one A4 landscape page.

## 7. Notifications and automation

Notifications are stored on the backend (`notifications` table) and delivered in-app. Event rules run as things
happen: enrolment by an instructor/admin, assignment reviewed, discussion reply, course completed/certificate issued.
Reminder rules run at sign-in and never repeat within their window: due within 3 days/overdue (daily), certificate
expiring within 60 days/expired (weekly). Admins switch each rule on/off under **Automation** (persisted in
`settings.automation_json`). With SMTP configured (§5), every newly created notification is also e-mailed to the
person (same rules, same dedupe); without SMTP everything stays in-app.

**Password resets.** "Forgot password?" on the sign-in page (`POST /api/auth/forgot`) e-mails a reset link when SMTP
is configured and always answers the same way, so it never reveals whether an account exists. Admins can issue a
one-time reset link for anyone from **People → Edit → Password reset link** (`POST /api/users/{id}/reset-token`) —
the no-SMTP path. Links hold 32 random bytes (only their SHA-256 is stored), work once, expire after 60 minutes, and
a new link retires the old one; setting the password signs the person in (`POST /api/auth/reset`) and clears any
brute-force lock. Reset requests are throttled per address (3/hour).

## 8. Video storage

Uploads (`mp4`, `webm`, `mov`, ≤ `MAX_VIDEO_MB` and the admin setting) are stored under `FILE_STORAGE_PATH` with a
random storage key and streamed by `GET /api/videos/{id}/stream` with HTTP range support after a permission check
(admin, the course's instructor, or a learner enrolled in a published course). YouTube/Vimeo/external URLs are stored
as metadata only. For a multi-node deployment, mount `FILE_STORAGE_PATH` on shared storage.

## 9. Build and deployment

```
cd backend
mvn -DskipTests package                                   # → target/backend.jar
APP_PROFILE=postgres JWT_SECRET=<long-random> CORS_ORIGINS=https://lms.example.com \
DB_HOST=db DB_PASSWORD=<secret> FILE_STORAGE_PATH=/var/lib/we360/storage java -jar target/backend.jar

docker build -t we360-backend backend/                    # or the multi-stage Dockerfile
```

**Production checklist**

- `JWT_SECRET` set from a secret manager (required; the server will not start without it). Rotating it signs everyone out.
- `DB_PASSWORD` set to a real password; the `we360` default is for local development only.
- `APP_SEED_ENABLED` left `false`; create the first admin directly in the database or seed once in a staging copy.
- `CORS_ORIGINS` set to the real frontend origin; backend behind TLS.
- `AI_API_KEY` supplied through the environment only when `AI_ENABLED=true`.
- `PAYMENTS_PROVIDER` left at `none` until a real provider is implemented and configured; `PAYMENTS_MOCK_ALLOWED`
  must never be `true` outside local development.
- The demo shortcuts `?as=<role>` and `?selftest=<suite>` only work with the demo accounts; do not deploy `tests/`.
- `PLATFORM_ADMIN_EMAIL` / `PLATFORM_ADMIN_PASSWORD` (12+ characters) create the WorkEasy360 platform-owner account
  at startup when none exists (console at `#/platform`). Environment only; nothing is created when they are unset.
- Real-time updates use Server-Sent Events at `/api/sync/stream`. The backend sends `X-Accel-Buffering: no`, so
  Nginx passes the stream through unbuffered without config changes. Keep any proxy idle timeout above 30 seconds
  (the stream sends a heartbeat every 25).

**Shared production host (current).** LMS runs on the WorkEasy360 shared host as two containers behind the
platform gateway: `api` (this backend) and `web` (the static app on nginx).

1. **Build.** `bash tools/deploy/images/build-images.sh [<sha>]` builds both images from a clean checkout of the
   commit, using the recipe and pinned base images of the live release (`tools/deploy/images/*.Dockerfile`). The web
   build sets `window.WE360_API_BASE = "/api"`.
2. **Push.** Push both images to ECR `workeasy360/lms/api` and `workeasy360/lms/web`, tagged with the 12-character
   SHA. Tags are immutable.
3. **Deploy.** Deploy by digest with the SSM document `WE360-Deploy-lms`, giving `releaseSha` and
   `images=api=…/lms/api@sha256:…,web=…/lms/web@sha256:…`.

Roll back with `WE360-Rollback-lms`. It restores the previous images and config only, not database migrations.

The web image sends `Cache-Control: no-cache`, so browsers and Cloudflare check every file again. The build also
versions every script and stylesheet URL with `?v=<sha>`: `index.html` carries an import map for the modules. A new
release is therefore never mixed with cached files from an earlier one. The web app keeps demo data apart from real data:
- the demo seed is used only in demo mode;
- a different person signing in, or signing out, clears what this browser cached for real accounts.

Health checks: `/healthz` checks the web container; `/api/public/plans` checks the API and the database. Don't use
`/actuator/health`: Actuator isn't included, and that path returns the web app's index.html.

The SSH scripts below (`remote.sh`, `deploy-from-pc.sh`) are for the earlier single-server setup, which used systemd,
Nginx and a local PostgreSQL.

`tools/deploy/remote.sh` is the scripted path for the EC2 host: `inspect` (read-only), `backup` (pg_dump plus a
verified test-restore), `deploy <sha>`, `verify` (health, routing, data preserved, live SSE through Nginx, payment
configuration, e-mail, AI key, resilience), `harden` and `rollback`. Migrations V8 onward are additive with defaults,
and Flyway ignores migrations a build doesn't know, so rolling back to an older jar needs no database restore.

`set-env` reads `KEY=VALUE` lines on stdin and writes them into the server's env file without printing values. Only
`SMTP_*`, `AI_*`, `APP_PUBLIC_URL` and `PLATFORM_ADMIN_*` are accepted. For example, to copy the SMTP and AI blocks
from your local `backend/.env`:

- `grep -E '^(SMTP|AI)_' backend/.env | ssh <host> 'sudo bash /tmp/remote.sh set-env'`
- `echo APP_PUBLIC_URL=https://learn.workeasy360.com | ssh <host> 'sudo bash /tmp/remote.sh set-env'`

`harden` protects against the failures that take a small server down. It is safe to re-run:

- the backend restarts after a crash, and the backend, Nginx and PostgreSQL start at boot;
- a watchdog restarts the backend when it stops answering;
- a 2 GB swap file is added on hosts under 4 GB of memory;
- the system journal is capped at 300 MB;
- a nightly `pg_dump` runs, kept for 14 days under `/opt/workeasy360/backups/nightly`.

These backups live on the same disk. An off-machine copy, such as an EBS snapshot schedule, still needs setting up in AWS.

To deploy everything in one go from the developer PC (Git Bash), run
`bash tools/deploy/deploy-from-pc.sh <server-ip> [<sha>] [--dry-run]`. It does the following:

1. Builds the jar from a clean checkout of the pushed commit and checksums it.
2. Runs `inspect`, then a verified `backup`.
3. Copies the `SMTP_*` and `AI_*` settings from `backend/.env`, plus the production `APP_PUBLIC_URL`, through `set-env`.
4. Runs `deploy`, `harden` and `verify`.

`--dry-run` stops after the build.

The regression runner refuses to run against a backend that sends real e-mail (the suites create people with made-up
addresses); start the backend with `SMTP_HOST=` and `AI_ENABLED=false` for test runs.

Deploy the frontend as static files (`index.html`, `src/`) behind any web server/CDN, set
`window.WE360_API_BASE`, and add the site's origin to `CORS_ORIGINS`. Back up the PostgreSQL database and the
storage folder together. Health: `GET /api/system/status` (admin) reports database, schema version, storage, AI
provider and CORS without secrets.

## 10. Tests

| Layer | How |
| --- | --- |
| Backend compile | `cd backend && mvn -q -DskipTests compile` |
| Backend tests (WorkEasy360 sign-in, back-channel logout, entitlement, tenancy) | `cd backend && mvn -B test` with `LMS_TEST_DB_URL` / `LMS_TEST_DB_USERNAME` / `LMS_TEST_DB_PASSWORD` naming a throwaway PostgreSQL (without them the database tests are skipped); see [docs/workeasy360-sso.md](docs/workeasy360-sso.md) §11 |
| API smoke / security | curl against `/api/...` (401 without token, 403 for wrong role, 404/409 guards) |
| Browser regression (71 suites) | `index.html?as=<role>&selftest=<suite>` — see below |

The suites predate the LMS & Community restructure: those that drive the removed Skills, Journeys and Coach screens
are expected to fail and should be retired; suites that open old routes (`#/analytics`, `#/learners`, …) follow redirects.

Browser suites live in `tests/` (`selftest.js` registers `suites_video.js`, `suites_skills.js`,
`suites_analytics.js`, `suites_ai.js`, `suites_coach.js`, `suites_commerce.js`, `suites_agent.js`,
`suites_platform.js`). They drive the real UI against the
running backend, log to `tests/last-run.log` through the dev server's `/__log` endpoint and finish with
`RESULT: ALL PASSED` or `RESULT: n FAILED`. They need the frontend served by `serve.ps1`, the backend running with
the demo data seeded, and Chrome. Run them **one at a time** (they share the log and the demo accounts):

```
bash tests/run-regression.sh                        # all 71 suites, sequential; summary in tests/regression-result.txt
bash tests/run-regression.sh "instructor builder"   # selected suites
CHROME="/path/to/chrome" BASE_URL=http://localhost:5173 bash tests/run-regression.sh
```

Suites create test records (courses, enrolments, posts) in whatever database the backend uses; point them at a
development database, never production.

Suite → launch role: instructor — guide, builder, perms, review, video, addvideo, backendE2E, guideBackend, smoke,
skillMapping, analyticsInstructor, guideAnalyticsBackend, aiCourseInstructor, aiQuiz, aiValidation, aiProvider,
aiPersist, assignLearner, notificationsBackend, platformAdmin, searchScope; admin — video, smoke, skillsAdmin,
analyticsAdmin, analyticsFilters, seedConsistency, guideAnalyticsPersist, aiCourseAdmin, adminUsers, accountLogin, passwordReset,
brand (palette, logo, agent for admins, phone width); learner —
learnerguide, player, quiz, community, smoke, quizBackend, assignmentBackend, communityBackend, videoResume,
certVerify, quizFresh, skillProgress, skillQuizEvidence, journey, skillsPersist, analyticsLearner, analyticsFunnel,
analyticsAssessments, analyticsPersist, aiRbac, responsive (phone-width overflow check), signup, freeCourseAccess, paidCourseLock, purchaseFlow, purchaseFailures, coachContext, recommendations, recommendationFeedback,
coachConversation, coachLessonContext, coachGrounding, coachRbac, coachValidation, learningPlan, coachPersist, agent
(Work Easy AI Agent), agentOps (the agent's tasks: confirm-to-run, role limits, a misbehaving model's proposals
dropped, one-time secrets never stored), certificate (printable certificate, names, QR code).
Suites always run with `AI_ENABLED=false` (mock provider) — no external AI calls.

## 11. Guides

Tag an element with `data-guide-target="area.name"` and add a step in `src/guide/guides.js` with a `completion`
(`events` and/or `check(ctx)`); services emit domain events (`module.added`, `lesson.completed`, …) the engine validates
against real state. Guide progress and adoption events are persisted (`/api/guides/...`) and aggregated for admins.

## 12. Troubleshooting

- **"Can't reach the server"** — backend not running or `CORS_ORIGINS` doesn't include the frontend origin. Wait for
  `Started BackendApplication` in the backend log.
- **Port in use** — set `SERVER_PORT` (backend) or `serve.ps1 -Port` (frontend).
- **Flyway checksum / validation error** — an applied migration was edited or the schema was changed by hand; restore
  the file or add a new migration. Hibernate `ddl-auto=validate` refuses to start on a mismatched schema by design.
- **No demo data** — seeding only happens on an empty `users` table; drop the database (or `backend/data` for H2) to
  reseed.
- **H2 "database may be already in use"** — another backend instance holds `backend/data`; stop it.
- **Stale UI state** — *Settings → Reset local data* clears this browser's cache; server data is untouched.
- **Portable PostgreSQL fails to start on Windows** — the VC++ runtime DLLs must sit next to `postgres.exe`
  (`tools/pgsql/bin`); see `tools/pg.log`.
