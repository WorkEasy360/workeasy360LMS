import { route, notFound, startRouter, navigate, refreshRoute, currentRoute } from "./router.js";
import { getUser, login, DEMO_USER_BY_ROLE, DEMO_EMAIL_BY_ROLE, DEMO_PASSWORD, DEMO_ENABLED, loginReal, isBackendOnline, restoreWorkeasy360Session } from "./lib/store.js";
import { getToken, setAccessEndedHandler } from "./services/api.js";
import { loadSsoConfig, shouldAutoStart, startWorkeasy360SignIn, clearAutoStart, isUuid } from "./services/sso.js";
import { showAccessEnded } from "./components/AccessEnded.js";

// WorkEasy360 ended this organization's or person's access: one clear page, with the way forward (guide section 7).
setAccessEndedHandler((denial) => { showAccessEnded(denial); });
import { bus } from "./lib/events.js";
import { hydrateMyCourses, hydrateCatalog } from "./services/courseSync.js";
import { hydrateMyLearning } from "./services/learningSync.js";
import { hydrateCommunity } from "./services/communitySync.js";
import { hydrateUsers, hydrateNotifications, hydrateSettings } from "./services/people.js";
import "./services/realtime.js"; // live cross-panel updates: SSE stream → targeted re-hydration
import { h, mount } from "./lib/dom.js";
import { initShell, setPage } from "./layout/Shell.js";
import { initGuidePanel } from "./guide/GuidePanel.js";
import { initSpotlight } from "./guide/GuideSpotlight.js";
import { guideEngine } from "./guide/GuideEngine.js";
import { ErrorState, EmptyState } from "./components/States.js";
import { Button } from "./components/Button.js";
import { toast } from "./components/Overlay.js";
import { createCourse } from "./services/courses.js";

import { LoginPage } from "./pages/Login.js";
import { SignupPage } from "./pages/Signup.js";
import { ForgotPage, ResetPage } from "./pages/Reset.js";
import { CheckoutPage } from "./pages/Checkout.js";
import { DashboardPage } from "./pages/Dashboard.js";
import { CourseListPage } from "./pages/CourseList.js";
import { CourseBuilderPage } from "./pages/CourseBuilder.js";
import { AiCourseBuilderPage } from "./pages/AiCourseBuilder.js";
import { ExplorePage, CourseDetailPage } from "./pages/Explore.js";
import { MyLearningPage } from "./pages/MyLearning.js";
import { PlayerPage } from "./pages/Player.js";
import { CertificatesPage, CertificationsAdminPage, VerifyPage } from "./pages/Certificates.js";
import { NotificationsPage } from "./pages/Notifications.js";
import { CommunityPage } from "./pages/Community.js";
import { AssessmentsPage, LearnersPage } from "./pages/Instructor.js";
import { AnalyticsPage } from "./pages/Analytics.js";
import { PeoplePage, SettingsPage } from "./pages/Admin.js";
import { PlatformOrgsPage, PlatformPlansPage, PlatformAuditPage } from "./pages/Platform.js";
import { OrgSignupPage } from "./pages/OrgSignup.js";

const $ = (id) => document.getElementById(id);
let currentPage = null;

const ALL = ["learner", "instructor", "admin"];
const AUTHOR = ["instructor", "admin"];
const LEARNER = ["learner"];

// path, page factory, options { roles, public }
route("/login", null, { public: true, auth: true });
route("/signup", null, { public: true, auth: true, signup: true });
route("/signup-org", null, { public: true, auth: true, signupOrg: true });
route("/forgot", null, { public: true, auth: true, forgot: true });
route("/reset/:token", null, { public: true, auth: true, reset: true });
route("/checkout/:orderId", CheckoutPage, { roles: ALL });
route("/", DashboardPage, { roles: ALL });
route("/courses", CourseListPage, { roles: AUTHOR });
route("/builder/new", (ctx) => {
  const c = createCourse({ title: "", instructorId: ctx.user.id });
  navigate(`/builder/${c.id}`, { replace: true });
  return null;
}, { roles: AUTHOR });
route("/builder/ai", AiCourseBuilderPage, { roles: AUTHOR });
route("/builder/ai/:courseId", AiCourseBuilderPage, { roles: AUTHOR });
route("/builder/:id", CourseBuilderPage, { roles: AUTHOR });

// learner (spec 2.3): Home / My Learning (+ catalogue) / Community / My Certificates
route("/my-learning", MyLearningPage, { roles: LEARNER });
route("/catalog", ExplorePage, { roles: LEARNER });
route("/explore/:id", CourseDetailPage, { roles: ALL });
route("/learn/:courseId/:lessonId?", PlayerPage, { roles: ALL });
route("/certificates", CertificatesPage, { roles: LEARNER });
route("/notifications", NotificationsPage, { roles: ALL });

// shared
route("/community", CommunityPage, { roles: ALL });
route("/reports", AnalyticsPage, { roles: AUTHOR });
route("/verify/:id?", VerifyPage, { public: true });

// instructor (spec 2.2): My Courses → Submissions, Progress
route("/submissions", AssessmentsPage, { roles: AUTHOR });
route("/progress", LearnersPage, { roles: AUTHOR });

// platform owner (WorkEasy360 staff)
route("/platform", PlatformOrgsPage, { roles: ["platform"] });
route("/platform/plans", PlatformPlansPage, { roles: ["platform"] });
route("/platform/audit", PlatformAuditPage, { roles: ["platform"] });

// academy admin (spec 2.1)
route("/people", PeoplePage, { roles: ["admin"] });
route("/certificate-records", CertificationsAdminPage, { roles: ["admin"] });
route("/settings", SettingsPage, { roles: ["admin"] });

// Older links (bookmarks, notifications already sent) land on the screen that now owns the job.
const MOVED = {
  "/explore": "/catalog", "/analytics": "/reports", "/certifications": "/certificate-records", "/assessments": "/submissions",
  "/learners": "/progress", "/automation": "/settings?tab=notifications", "/integrations": "/settings?tab=connect",
  "/journeys": "/", "/skills": "/", "/coach": "/", "/achievements": "/certificates",
};
Object.entries(MOVED).forEach(([from, to]) => route(from, () => { navigate(to, { replace: true }); return null; }, { roles: ["learner", "instructor", "admin"] }));

notFound(() => ({
  title: "Not found", crumbs: [{ label: "Not found" }],
  el: EmptyState({ icon: "compass", title: "We couldn't find that page", description: "The link may be broken or the page may have moved.", action: Button({ label: "Go home", variant: "primary", href: "/" }) }),
}));

function showAuth(el) {
  $("frame").hidden = true;
  $("auth-root").hidden = false;
  document.body.classList.remove("guide-open");
  return el;
}

function dispatch(match) {
  const user = getUser();
  const r = match.route;
  currentPage?.destroy?.();
  currentPage = null;

  if (r?.opts.auth) {
    if (user) return navigate("/", { replace: true });
    showAuth();
    if (r.opts.signup) { SignupPage($("auth-root")); document.title = "Create LMS Account · WorkEasy360"; return; }
    if (r.opts.signupOrg) { OrgSignupPage($("auth-root")); document.title = "Start your organisation · WorkEasy360 LMS"; return; }
    if (r.opts.forgot) { ForgotPage($("auth-root")); document.title = "Reset password · WorkEasy360 LMS"; return; }
    if (r.opts.reset) { ResetPage($("auth-root"), match.params.token); document.title = "Choose a new password · WorkEasy360 LMS"; return; }
    LoginPage($("auth-root"));
    document.title = "LMS Login · WorkEasy360";
    return;
  }
  if (!user && !r?.opts.public) {
    // SSO-only: a page that needs a signed-in person starts a WorkEasy360 sign-in by itself (integration guide 6b),
    // unless this browser just signed out or already tried a moment ago. Otherwise: the sign-in page, as before.
    if (shouldAutoStart()) { startWorkeasy360SignIn({ next: location.hash.slice(1) || "/" }); return; }
    return navigate("/login", { replace: true });
  }
  if (!user) {
    // Public page (e.g. certificate verification) for signed-out visitors
    const page = r.handler({ ...match, user: null });
    currentPage = page;
    showAuth();
    mount($("auth-root"), h("div", { class: "login" }, h("div", { class: "login-inner" }, [h("a", { href: "#/login", class: "small", style: "display:block;text-align:center;margin-bottom:16px" }, "← Back to sign in"), page.el])));
    document.title = `${page.title} · WorkEasy360 LMS`;
    return;
  }

  // The platform owner's home is the platform console, not a customer workspace.
  if (user.role === "platform" && match.path === "/") return navigate("/platform", { replace: true });

  if (r?.opts.roles && !r.opts.roles.includes(user.role)) {
    toast("That page isn't available for your role.", { type: "info" });
    return navigate(user.role === "platform" ? "/platform" : "/", { replace: true });
  }

  $("auth-root").hidden = true;
  $("frame").hidden = false;
  if (guideEngine.isOpen()) document.body.classList.add("guide-open");

  let page;
  try {
    page = r ? r.handler({ ...match, user }) : null;
    if (page === null && r) return; // handler redirected
    if (!r) page = notFoundPage();
  } catch (err) {
    console.error(err);
    page = { title: "Error", crumbs: [{ label: "Error" }], el: ErrorState({ description: "This page hit an unexpected problem.", onRetry: () => location.reload() }) };
  }
  currentPage = page;
  setPage(page, match.path);
}

const notFoundPage = () => ({
  title: "Not found", crumbs: [{ label: "Not found" }],
  el: EmptyState({ icon: "compass", title: "We couldn't find that page", description: "The link may be broken or the page may have moved.", action: Button({ label: "Go home", variant: "primary", href: "/" }) }),
});

// The WorkEasy360 launcher opens WorkEasyLMS at /?organization=<uuid>: that always starts a sign-in for the
// organization the person picked, even over an existing session (integration guide 6a).
const launchOrganization = new URLSearchParams(location.search).get("organization");
const launching = isUuid(launchOrganization);
if (launching) startWorkeasy360SignIn({ organization: launchOrganization.toLowerCase() });

// Demo shortcut: index.html?as=instructor signs in as that role (handy for demos and automated checks).
const asRole = new URLSearchParams(location.search).get("as");
if (!launching && DEMO_ENABLED && asRole && DEMO_USER_BY_ROLE[asRole]) {
  login(DEMO_USER_BY_ROLE[asRole]); // instant local session so the app boots even if the backend is down
  loginReal(DEMO_EMAIL_BY_ROLE[asRole], DEMO_PASSWORD).catch((err) => console.warn("[boot] backend unavailable:", err.message));
} else if (!launching && !getToken()) {
  // A WorkEasy360 session lives in an httpOnly cookie script cannot see: ask the backend whether there is one (bounded,
  // so an unreachable backend never holds the page), and what its sign-in page offers.
  const [restored] = await Promise.all([restoreWorkeasy360Session(), loadSsoConfig()]);
  if (restored) clearAutoStart();
}

initShell();
initSpotlight();
initGuidePanel();
startRouter(dispatch);
guideEngine.init();

// Pull the signed-in author's real courses from the backend — on login, and on a plain page refresh where a
// session/token already existed — so "refresh the browser, log back in, still see the saved data" holds from
// the actual UI, not just the API. Re-renders the current route once hydration lands.
function hydrateIfAuthor() {
  const u = getUser();
  if (!u || !isBackendOnline()) return;
  // Courses first so enrollment/progress rows can be keyed to real lessons/blocks, then the rest in parallel.
  const courses = u.role === "learner" ? hydrateCatalog() : hydrateMyCourses();
  const tasks = [courses.then(() => hydrateMyLearning()), hydrateCommunity(), hydrateUsers(), hydrateNotifications(), hydrateSettings()];
  Promise.all(tasks).then(() => {
    if (getUser()?.id !== u.id) return; // the person signed out (or switched account) while this hydration was in flight
    // Re-render list-style pages so freshly pulled data shows up. Interactive pages are left alone: a re-render
    // there would discard in-progress state (a half-answered quiz, a playing video, unsaved typing) — the Player
    // pulls its own authoritative progress on load, and the Builder reads its course when it mounts.
    // Analytics / My Progress fetch their own backend data on mount, so a re-mount would only reset the user's tab and
    // filters; a course's detail page (its learning journey) refreshes itself from the data events instead.
    // …and never re-mount under someone who is already typing: it would discard their input.
    const a = document.activeElement;
    const typing = !!a && !!a.closest?.("#main") && (a.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(a.tagName) && !!a.value));
    if (!typing && !/^\/(learn\/|builder\/|reports|explore\/[^/]+)/.test(currentRoute().path)) refreshRoute();
  });
}
bus.on("session", hydrateIfAuthor);
hydrateIfAuthor();

if (new URLSearchParams(location.search).get("selftest")) import("/tests/selftest.js");
