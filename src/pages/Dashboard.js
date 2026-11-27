// Home (development note §3): Academy Admin overview, Instructor work queue, Learner "resume and what's due".
// Every count opens the records behind it; figures use the shared definitions in services/metrics.js.
import { h, timeAgo, pluralize } from "../lib/dom.js";
import { icon as ico } from "../lib/icons.js";
import { Button } from "../components/Button.js";
import { Avatar } from "../components/Badge.js";
import { Progress } from "../components/Progress.js";
import { Cover } from "../components/Domain.js";
import { Dropdown } from "../components/Menu.js";
import { PercentArea, Donut } from "../components/HomeCharts.js";
import { continueLearning, dueSoon, enrollmentsFor, courseProgress, certificatesFor, nextLesson, isLessonDone } from "../services/learning.js";
import { listCourses, courseTitle, lessonsOf, getCourse } from "../services/courses.js";
import { listPosts, isUnanswered } from "../services/community.js";
import { userById, initials, avatarBg } from "../services/people.js";
import { academySummary, completionTrend, courseAverage, pendingSubmissions, overdueEnrolments, PERIODS } from "../services/metrics.js";
import { openAgent } from "../components/Agent.js";
import { bus } from "../lib/events.js";
import { load } from "../lib/store.js";

const greeting = () => { const hr = new Date().getHours(); return hr < 12 ? "Good Morning" : hr < 17 ? "Good Afternoon" : "Good Evening"; };
const first = (u) => (u?.name || "").split(" ")[0];
const fmt = (n) => Number(n).toLocaleString("en-IN");

export function DashboardPage(ctx) {
  const view = { learner: LearnerHome, instructor: InstructorHome, admin: AdminHome }[ctx.user.role];
  const page = view(ctx.user);
  return { title: "Home", crumbs: [{ label: "Home" }], el: page.el, destroy: page.destroy, wide: true };
}

// ---------------------------------------------------------------- shared pieces
export const unansweredQuestions = (courseIds = null) =>
  listPosts({ kind: "question" }).filter((p) => isUnanswered(p) && (!courseIds || !p.courseId || courseIds.has(p.courseId)));

function Delta(value, suffix = "", unit = "%") {
  if (value == null) return null;
  const up = value >= 0;
  return h("div", { class: ["kpi-delta", up ? "is-up" : "is-down"] }, [ico(up ? "arrow-up" : "arrow-down", 16), `${up ? "+" : ""}${value}${unit}`, suffix && h("span", { class: "kpi-delta-sub" }, suffix)]);
}

function Kpi({ icon, tone, value, label, delta, href, note }) {
  return h("a", { class: "kpi card", href: "#" + href, "data-kpi": label }, [
    h("span", { class: ["kpi-icon", `tone-${tone}`] }, ico(icon, 34)),
    h("div", { class: "kpi-body" }, [
      h("div", { class: "kpi-value" }, String(value)),
      h("div", { class: "kpi-label" }, label),
      delta || (note && h("div", { class: "kpi-note" }, note)),
    ]),
  ]);
}

function Panel({ title, icon, iconTone = "green", action, cls = "", children }) {
  return h("section", { class: ["panel card", cls] }, [
    h("header", { class: "panel-head" }, [h("span", { class: ["panel-icon", `tone-${iconTone}`] }, ico(icon, 26)), h("h2", {}, title), h("span", { class: "grow" }), action]),
    h("div", { class: "panel-body" }, children),
  ]);
}

const ViewAll = (href, label = "View All") => h("a", { class: "view-all", href: "#" + href }, [label, ico("arrow-right", 18)]);

function StatusPill(status) {
  const map = { published: ["Published", "green"], draft: ["Draft", "blue"], in_review: ["In Review", "orange"], archived: ["Archived", "purple"] };
  const [label, tone] = map[status] || [status, "blue"];
  return h("span", { class: ["status-pill", `tone-${tone}`] }, label);
}

function CourseRow(c) {
  const a = courseAverage(c);
  return h("a", { class: "course-row", href: `#/builder/${c.id}` }, [
    h("div", { class: "course-row-thumb" }, Cover(c, 62)),
    h("div", { class: "course-row-main" }, [
      h("div", { class: "course-row-title truncate" }, courseTitle(c)),
      h("div", { class: "course-row-meta" }, [h("span", {}, [ico("file-text", 16), pluralize(lessonsOf(c).length, "Lesson")]), h("span", {}, [ico("users", 16), pluralize(a.learners, "Learner")])]),
    ]),
    StatusPill(c.status),
    h("div", { class: "course-row-progress" }, a.avg == null
      ? h("span", { class: "xs muted" }, "No learners yet")
      : [h("strong", {}, `${a.avg}%`), Progress(a.avg, { size: "sm", label: `${courseTitle(c)} average progress` })]),
  ]);
}

function AttentionRow({ icon, tone, count, label, href }) {
  return h("a", { class: "attn-row", href: "#" + href, "data-attention": label }, [
    h("span", { class: ["attn-icon", `tone-${tone}`] }, ico(icon, 24)),
    h("span", { class: "attn-text" }, [h("strong", {}, String(count)), " ", label]),
    ico("chevron-right", 20),
  ]);
}

function DiscussionRow(p) {
  const author = userById(p.authorId);
  return h("a", { class: "disc-row", href: `#/community?post=${p.id}` }, [
    h("span", { class: "disc-avatar", style: avatarBg(author), "aria-hidden": "true" }, initials(author?.name || "?")),
    h("span", { class: "disc-main" }, [h("span", { class: "disc-title" }, p.title), h("span", { class: "disc-sub" }, `${author?.name || "Former member"} • ${timeAgo(p.at)}`)]),
    h("span", { class: "disc-count", "aria-label": pluralize(p.comments.length, "reply", "replies") }, [ico("message", 18), String(p.comments.length)]),
  ]);
}

function QuickAction({ icon, tone, label, href, onClick, attrs = {} }) {
  const inner = [ico(icon, 24), h("span", {}, label)];
  return href ? h("a", { class: ["quick-btn", `tone-${tone}`], href: "#" + href, ...attrs }, inner) : h("button", { class: ["quick-btn", `tone-${tone}`], type: "button", onclick: onClick, ...attrs }, inner);
}

// ---------------------------------------------------------------- Academy Admin
function AdminHome(user) {
  let period = "month";
  const body = h("div", { class: "home-grid" });
  const rangeBox = h("div", { class: "range-box" });
  const periodSel = h("label", { class: "period-pill" }, [
    ico("calendar-days", 22),
    h("select", { "aria-label": "Period", "data-home-period": "", onchange: (e) => { period = e.target.value; draw(); } }, PERIODS.map((p) => h("option", { value: p.id, selected: p.id === period }, p.label))),
    ico("chevron-down", 18),
  ]);

  function draw() {
    const s = academySummary(period);
    rangeBox.textContent = s.range.label;
    const trend = completionTrend(period);
    const inReview = listCourses({ status: "in_review" }).length;
    const recent = listCourses().slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 4);
    const posts = listPosts().slice().sort((a, b) => b.at - a.at).slice(0, 3);
    const cmp = period === "month" ? "vs last month" : "vs previous period";
    const statusColors = { published: "#16A34A", draft: "#2563EB", in_review: "#F59E0B", archived: "#8B5CF6" };
    const statusLabels = { published: "Published", draft: "Draft", in_review: "In Review", archived: "Archived" };
    const total = s.byStatus.reduce((n, x) => n + x.count, 0);

    body.replaceChildren(
      h("div", { class: "kpi-row kpi-5" }, [
        Kpi({ icon: "cap", tone: "green", value: fmt(s.totalCourses), label: "Total Courses", delta: Delta(s.coursesDelta, cmp), href: "/courses" }),
        Kpi({ icon: "users", tone: "blue", value: fmt(s.activeLearners), label: "Active Learners", note: "active in this period", href: "/people?role=learner" }),
        Kpi({ icon: "book-open", tone: "purple", value: fmt(s.enrolments), label: "Enrolments", delta: Delta(s.enrolmentsDelta), note: "by enrolment date", href: "/reports" }),
        Kpi({ icon: "trophy", tone: "orange", value: s.completion.rate == null ? "—" : `${s.completion.rate}%`, label: "Avg. Completion", delta: Delta(s.completionDelta, "", "%"), note: s.completion.rate == null ? "No enrolments in period" : `${s.completion.completed} of ${s.completion.cohort} enrolled in period`, href: "/reports" }),
        Kpi({ icon: "check-badge", tone: "green", value: fmt(s.certificates), label: "Certificates Issued", delta: Delta(s.certificatesDelta), note: "by issue date", href: "/certificate-records" }),
      ]),
      h("div", { class: "home-row row-3a" }, [
        Panel({ title: "Learning Progress", icon: "bar-chart", action: h("span", { class: "chip-green" }, s.completion.rate == null ? "Avg. Completion: —" : `Avg. Completion: ${s.completion.rate}%`), cls: "panel-chart",
          children: [PercentArea(trend, { ariaLabel: "Completion rate of learners enrolled in this period" }), h("p", { class: "chart-basis" }, "Completion rate of learners who enrolled in this period, by completion date.")] }),
        Panel({ title: "Courses by Status", icon: "check-badge", children: h("div", { class: "status-donut" }, [
          Donut(s.byStatus.map((x) => ({ label: statusLabels[x.status], value: x.count, color: statusColors[x.status] })), { size: 168, stroke: 28, center: String(total), centerSub: "Courses" }),
          h("ul", { class: "donut-legend" }, s.byStatus.map((x) => h("li", {}, [h("a", { href: `#/courses?status=${x.status}` }, [h("span", { class: "legend-dot", style: `background:${statusColors[x.status]}` }), statusLabels[x.status]]), h("strong", {}, `${x.count} (${total ? Math.round((x.count / total) * 100) : 0}%)`)]))),
        ]) }),
        Panel({ title: "Quick Actions", icon: "zap", children: h("div", { class: "qa-list" }, [
          h("a", { class: "qa-item tone-green", href: "#/builder/new", "data-guide-target": "courses.new-dashboard" }, [ico("plus", 24), "Create Course"]),
          h("a", { class: "qa-item tone-blue", href: "#/people?invite=learner" }, [ico("users", 24), "Invite Learners"]),
          h("a", { class: "qa-item tone-purple", href: "#/people?invite=instructor" }, [ico("user-plus", 24), "Add Instructor"]),
          h("a", { class: "qa-item tone-orange", href: "#/community?newGroup=1" }, [ico("chats", 24), "Create Community Group"]),
        ]) }),
      ]),
      h("div", { class: "home-row row-3b" }, [
        Panel({ title: "Recent Courses", icon: "cap", action: ViewAll("/courses"), children: recent.length ? h("div", { class: "course-rows" }, recent.map(CourseRow)) : EmptyAction("No courses yet", "Create your first course.", "Create Course", "/builder/new") }),
        Panel({ title: "Pending for Attention", icon: "clipboard", action: ViewAll("/courses?status=in_review"), children: h("div", { class: "attn-list" }, [
          AttentionRow({ icon: "file-text", tone: "blue", count: inReview, label: inReview === 1 ? "Course Awaiting Review" : "Courses Awaiting Review", href: "/courses?status=in_review" }),
          AttentionRow({ icon: "pencil", tone: "orange", count: pendingSubmissions().length, label: "Assignment Submissions", href: "/submissions" }),
          AttentionRow({ icon: "message", tone: "purple", count: unansweredQuestions().length, label: "Unanswered Questions", href: "/community?view=unanswered" }),
          AttentionRow({ icon: "user-plus", tone: "green", count: overdueEnrolments().length, label: "Overdue Enrolments", href: "/reports" }),
        ]) }),
        Panel({ title: "Community – Recent Discussions", icon: "community", action: ViewAll("/community"), children: posts.length ? h("div", { class: "disc-list" }, posts.map(DiscussionRow)) : EmptyAction("No discussions yet", "Start the first conversation.", "Open Community", "/community") }),
      ]),
    );
  }
  draw();
  const offs = ["data:courses", "data:enrollments", "data:posts", "data:certificates"].map((ev) => bus.on(ev, () => body.isConnected && draw()));
  const el = h("div", { class: "home home-admin" }, [
    h("div", { class: "home-head" }, [
      h("div", {}, [h("h1", { id: "page-title", tabindex: "-1" }, `${greeting()}, ${first(user)}! 👋`), h("p", { class: "home-sub" }, "Here's your LMS & Community overview for today.")]),
      h("div", { class: "home-filters" }, [periodSel, rangeBox]),
    ]),
    body,
  ]);
  return { el, destroy: () => offs.forEach((o) => o()) };
}

function EmptyAction(title, text, label, href) {
  return h("div", { class: "panel-empty" }, [h("strong", {}, title), h("span", { class: "small muted" }, text), Button({ label, variant: "primary", size: "sm", href })]);
}

// ---------------------------------------------------------------- Instructor
function InstructorHome(user) {
  const body = h("div", { class: "home-grid" });
  function draw() {
    const mine = listCourses({ instructorId: user.id });
    const ids = new Set(mine.map((c) => c.id));
    const drafts = mine.filter((c) => c.status === "draft");
    const reviews = pendingSubmissions(ids);
    const questions = unansweredQuestions(ids);
    const learners = new Set(enrollmentsForCourses(ids).map((e) => e.userId)).size;
    const recent = mine.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 4);
    body.replaceChildren(
      h("div", { class: "kpi-row kpi-4" }, [
        Kpi({ icon: "cap", tone: "green", value: mine.length, label: "My Courses", note: `${mine.filter((c) => c.status === "published").length} published`, href: "/courses" }),
        Kpi({ icon: "pencil", tone: "blue", value: drafts.length, label: "Courses to Finish", note: "drafts", href: "/courses?status=draft" }),
        Kpi({ icon: "clipboard", tone: "orange", value: reviews.length, label: "Reviews Due", note: "assignment submissions", href: "/submissions" }),
        Kpi({ icon: "message", tone: "purple", value: questions.length, label: "Unanswered Questions", note: `${fmt(learners)} learners in your courses`, href: "/community?view=unanswered" }),
      ]),
      h("div", { class: "home-row row-3b" }, [
        Panel({ title: "Courses to Finish", icon: "pencil", iconTone: "blue", action: ViewAll("/courses?status=draft"), children: drafts.length
          ? h("div", { class: "course-rows" }, drafts.slice(0, 4).map((c) => h("a", { class: "course-row", href: `#/builder/${c.id}` }, [h("div", { class: "course-row-thumb" }, Cover(c, 62)), h("div", { class: "course-row-main" }, [h("div", { class: "course-row-title truncate" }, courseTitle(c)), h("div", { class: "course-row-meta" }, [h("span", {}, [ico("file-text", 16), pluralize(lessonsOf(c).length, "Lesson")]), h("span", {}, `Edited ${timeAgo(c.updatedAt)}`)])]), h("span", { class: "btn btn-primary btn-sm" }, "Continue")])))
          : EmptyAction("No drafts", "Everything you started is published or in review.", "Create Course", "/builder/new") }),
        Panel({ title: "Submissions Awaiting Review", icon: "clipboard", iconTone: "orange", action: ViewAll("/submissions"), children: reviews.length
          ? h("div", { class: "disc-list" }, reviews.slice(0, 4).map((r) => { const u = userById(r.enrollment.userId); return h("a", { class: "disc-row", href: "#/submissions" }, [h("span", { class: "disc-avatar", style: avatarBg(u) }, initials(u?.name || "?")), h("span", { class: "disc-main" }, [h("span", { class: "disc-title" }, r.lesson?.title || "Assignment"), h("span", { class: "disc-sub" }, `${u?.name || "Learner"} • ${courseTitle(r.course)} • ${timeAgo(r.submission.at)}`)]), ico("chevron-right", 20)]); }))
          : EmptyAction("No reviews due", "New assignment submissions will appear here.", "Open Submissions", "/submissions") }),
        Panel({ title: "Unanswered Questions", icon: "message", iconTone: "purple", action: ViewAll("/community?view=unanswered"), children: questions.length
          ? h("div", { class: "disc-list" }, questions.slice(0, 3).map(DiscussionRow))
          : EmptyAction("No unanswered questions", "Learner questions from your courses land here.", "Open Community", "/community") }),
      ]),
      h("div", { class: "home-row row-2" }, [
        Panel({ title: "My Courses", icon: "cap", action: ViewAll("/courses"), children: recent.length ? h("div", { class: "course-rows" }, recent.map(CourseRow)) : EmptyAction("No courses yet", "Create your first course.", "Create Course", "/builder/new") }),
        Panel({ title: "Quick Actions", icon: "zap", children: h("div", { class: "qa-list" }, [
          h("a", { class: "qa-item tone-green", href: "#/builder/new", "data-guide-target": "courses.new-dashboard" }, [ico("plus", 24), "Create Course"]),
          h("a", { class: "qa-item tone-orange", href: "#/submissions" }, [ico("clipboard", 24), "Review Submissions"]),
          h("a", { class: "qa-item tone-purple", href: "#/community?view=unanswered" }, [ico("message", 24), "Answer Questions"]),
          h("a", { class: "qa-item tone-blue", href: "#/progress" }, [ico("report", 24), "Learner Progress"]),
        ]) }),
      ]),
    );
  }
  draw();
  const offs = ["data:courses", "data:enrollments", "data:posts"].map((ev) => bus.on(ev, () => body.isConnected && draw()));
  const el = h("div", { class: "home home-instructor" }, [
    h("div", { class: "home-head" }, [h("div", {}, [h("h1", { id: "page-title", tabindex: "-1" }, `${greeting()}, ${first(user)}! 👋`), h("p", { class: "home-sub" }, "Here's what needs your attention in your courses today.")])]),
    body,
  ]);
  return { el, destroy: () => offs.forEach((o) => o()) };
}
const enrollmentsForCourses = (ids) => load("enrollments").filter((e) => ids.has(e.courseId));

// ---------------------------------------------------------------- Learner
function LearnerHome(user) {
  const root = h("div", { class: "home home-learner" });
  function draw() {
    const es = enrollmentsFor(user.id).filter((e) => getCourse(e.courseId));
    const progress = es.map((e) => ({ e, course: getCourse(e.courseId), p: courseProgress(user.id, e.courseId) }));
    const completed = progress.filter((x) => x.p.status === "completed").length;
    const inProgress = progress.filter((x) => x.p.status === "in-progress").length;
    const certs = certificatesFor(user.id).filter((c) => !c.revoked);
    const cont = continueLearning(user.id);
    const top = cont.find((c) => c.next) || cont[0];
    const lessonsTotal = progress.reduce((n, x) => n + x.p.total, 0);
    const lessonsDone = progress.reduce((n, x) => n + x.p.done, 0);
    const overall = lessonsTotal ? Math.round((lessonsDone / lessonsTotal) * 100) : null;
    const due = dueSoon(user.id).slice(0, 3);
    const mine = progress.slice().sort((a, b) => (b.e.lastActiveAt || b.e.startedAt || 0) - (a.e.lastActiveAt || a.e.startedAt || 0)).slice(0, 4);

    const main = h("div", { class: "learner-main" }, [
      h("div", { class: "learner-hello" }, [
        h("span", { class: "hello-avatar", style: avatarBg(user), "aria-hidden": "true" }, initials(user.name)),
        h("div", {}, [h("h1", { id: "page-title", tabindex: "-1" }, `${greeting()}, ${first(user)}! 👋`), h("p", { class: "home-sub" }, "Continue your learning, track your progress and achieve your goals.")]),
      ]),
      h("div", { class: "kpi-row kpi-4 kpi-compact" }, [
        Kpi({ icon: "play-circle", tone: "purple", value: es.length, label: "Enrolled Courses", href: "/my-learning" }),
        Kpi({ icon: "check-circle", tone: "green", value: completed, label: "Completed", href: "/my-learning?tab=done" }),
        Kpi({ icon: "clock", tone: "blue", value: inProgress, label: "In Progress", href: "/my-learning?tab=active" }),
        Kpi({ icon: "trophy", tone: "orange", value: certs.length, label: "Certificates", href: "/certificates" }),
      ]),
      Panel({ title: "Continue Learning", icon: "play-circle", cls: "panel-continue", children: top ? ContinueCard(user, top) : NewLearner(es.length) }),
      Panel({ title: "My Courses", icon: "cap", action: ViewAll("/my-learning", "View All Courses"), children: mine.length
        ? h("div", { class: "mini-courses" }, mine.map((x) => MiniCourse(user, x)))
        : EmptyAction("No courses yet", "Courses assigned to you, and courses you join, appear here.", "Browse Courses", "/catalog") }),
    ]);

    const side = h("div", { class: "learner-side" }, [
      h("div", { class: "card streak-card", "data-streak": String(user.streak || 0) }, [
        h("span", { class: "streak-icon" }, ico("calendar-days", 40)),
        h("div", {}, [h("div", { class: "streak-title" }, ["Learning Streak ", h("span", { "aria-hidden": "true" }, "🔥")]), h("div", { class: "streak-value" }, pluralize(user.streak || 0, "Day")), h("div", { class: "streak-sub" }, (user.streak || 0) ? "Keep learning to build your streak!" : "Complete a lesson today to start a streak!")]),
      ]),
      h("div", { class: "card side-card" }, [
        h("div", { class: "side-card-head" }, [ico("bar-chart", 26), h("h2", {}, "My Learning Progress")]),
        h("div", { class: "row-between overall-row" }, [h("span", {}, "Overall Progress"), h("strong", {}, overall == null ? "—" : `${overall}%`)]),
        overall == null ? h("p", { class: "small muted" }, "Enrol in a course to start tracking progress.") : Progress(overall, { size: "lg", label: "Overall progress" }),
      ]),
      h("div", { class: "card cert-card" }, [
        h("div", { class: "cert-card-text" }, [
          h("div", { class: "side-card-head" }, [ico("rosette", 30), h("h2", {}, "My Certificates")]),
          h("div", { class: "cert-card-row" }, [h("span", { class: "cert-count" }, String(certs.length)), h("span", {}, certs.length === 1 ? "Certificate Earned" : "Certificates Earned"), h("a", { class: "pill-link", href: "#/certificates" }, ["View All", ico("arrow-right", 16)])]),
        ]),
        h("div", { class: "cert-art", "aria-hidden": "true", html: CERT_ART }),
      ]),
      h("div", { class: "card side-card" }, [
        h("div", { class: "side-card-head" }, [h("span", { class: "tone-text-green" }, ico("calendar-days", 26)), h("h2", {}, "Upcoming / Due Soon")]),
        due.length ? h("div", { class: "due-list" }, due.map((d) => DueRow(d))) : h("p", { class: "small muted", style: "padding:6px 0" }, "Nothing due soon. Courses with a due date will show here."),
      ]),
    ]);

    root.replaceChildren(
      h("div", { class: "learner-grid" }, [main, side]),
      h("div", { class: "card quick-bar" }, [
        h("div", { class: "quick-bar-title" }, [ico("zap", 30), h("h2", {}, "Quick Actions")]),
        QuickAction({ icon: "book-open", tone: "green", label: "Browse Courses", href: "/catalog", attrs: { "data-guide-target": "home.browse" } }),
        QuickAction({ icon: "users", tone: "purple", label: "Join Community", href: "/community" }),
        QuickAction({ icon: "rosette", tone: "orange", label: "My Certificates", href: "/certificates" }),
        QuickAction({ icon: "sparkle", tone: "violet", label: "Ask AI Assistant", onClick: () => openAgent(), attrs: { "data-ai-assistant": "" } }),
      ]),
    );
  }
  draw();
  const offs = ["data:enrollments", "data:courses", "data:certificates", "data:users"].map((ev) => bus.on(ev, () => root.isConnected && draw()));
  return { el: root, destroy: () => offs.forEach((o) => o()) };
}

function ContinueCard(user, item) {
  const { course, progress: p, next, enrollment } = item;
  const ls = lessonsOf(course);
  const idx = next ? ls.findIndex((l) => l.id === next.id) + 1 : ls.length;
  const left = ls.filter((l) => !isLessonDone(enrollment, l.id)).reduce((n, l) => n + (l.duration || 0), 0);
  const href = `/learn/${course.id}${next ? "/" + next.id : ""}`;
  return h("div", { class: "continue" }, [
    h("a", { class: "continue-thumb", href: "#" + href, "aria-label": `Resume ${courseTitle(course)}` }, [Cover(course, 118), h("span", { class: "play-badge" }, ico("play", 26))]),
    h("div", { class: "continue-main" }, [
      h("h3", { class: "continue-title" }, courseTitle(course)),
      h("div", { class: "continue-meta" }, [h("span", {}, [ico("file-text", 20), `Lesson ${idx} of ${ls.length}`]), h("span", {}, [ico("clock", 20), left ? `${left} min left` : "Almost done"])]),
      h("div", { class: "continue-progress" }, [Progress(p.pct, { size: "lg", label: `${courseTitle(course)} progress` }), h("strong", {}, `${p.pct}%`)]),
    ]),
    h("a", { class: "resume-btn", href: "#" + href, "data-guide-target": "dashboard.continue" }, [ico("play", 22), p.done ? "Resume" : "Start"]),
  ]);
}

function NewLearner(count) {
  return h("div", { class: "panel-empty" }, [
    h("strong", {}, count ? "You've finished everything you're enrolled in" : "Start your first course"),
    h("span", { class: "small muted" }, count ? "Pick something new from the catalogue." : "Courses assigned to you appear here. You can also browse the courses open to you."),
    Button({ label: "Browse Courses", icon: "book-open", variant: "primary", href: "/catalog" }),
  ]);
}

function MiniCourse(user, x) {
  const next = nextLesson(x.course, x.e);
  const href = x.p.status === "completed" ? `/explore/${x.course.id}` : `/learn/${x.course.id}${next ? "/" + next.id : ""}`;
  return h("div", { class: "mini-course card" }, [
    h("a", { href: "#" + href, class: "mini-thumb", tabindex: "-1", "aria-hidden": "true" }, Cover(x.course, 88)),
    h("div", { class: "mini-menu" }, Dropdown({ icon: "more", variant: "ghost", size: "sm", title: `Options for ${courseTitle(x.course)}`, align: "right", items: [
      { label: x.p.status === "completed" ? "Review course" : "Resume", icon: "play", href },
      { label: "Course details", icon: "info", href: `/explore/${x.course.id}` },
      { label: "Ask a question", icon: "message", href: `/community?course=${x.course.id}` },
    ] })),
    h("a", { class: "mini-body", href: "#" + href }, [
      h("div", { class: "mini-title" }, courseTitle(x.course)),
      h("div", { class: "mini-meta" }, [ico("file-text", 16), pluralize(x.p.total, "Lesson")]),
      h("div", { class: "mini-progress" }, [Progress(x.p.pct, { size: "sm", label: `${courseTitle(x.course)} progress` }), h("strong", {}, `${x.p.pct}%`)]),
    ]),
  ]);
}

function DueRow(d) {
  const days = Math.ceil((d.enrollment.dueAt - Date.now()) / 86400000);
  const n = d.next;
  const [icon, tone, text] = n?.type === "quiz" ? ["book-open", "purple", `Take Quiz – ${n.title}`]
    : n?.type === "assignment" ? ["clipboard", "blue", `Submit Assignment – ${n.title}`]
    : ["play-circle", "purple", n ? `Complete “${n.title}” Lesson` : `Finish ${courseTitle(d.course)}`];
  const pill = days < 0 ? ["Overdue", "red"] : days === 0 ? ["Due Today", "red"] : days <= 2 ? [`Due in ${days} Day${days === 1 ? "" : "s"}`, "red"] : days <= 4 ? [`Due in ${days} Days`, "orange"] : [`Due in ${days} Days`, "blue"];
  return h("a", { class: "due-row", href: `#/learn/${d.course.id}${n ? "/" + n.id : ""}` }, [
    h("span", { class: ["due-icon", `tone-${tone}`] }, ico(icon, 24)),
    h("span", { class: "due-main" }, [h("span", { class: "due-title" }, text), h("span", { class: "due-sub" }, courseTitle(d.course))]),
    h("span", { class: ["due-pill", `tone-${pill[1]}`] }, pill[0]),
  ]);
}

const CERT_ART = `<svg viewBox="0 0 120 96"><defs><linearGradient id="ca1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#C4B5FD"/><stop offset="1" stop-color="#8B5CF6"/></linearGradient><linearGradient id="ca2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FDE68A"/><stop offset="1" stop-color="#F59E0B"/></linearGradient></defs>
<g transform="rotate(-6 60 48)"><rect x="10" y="10" width="96" height="70" rx="6" fill="url(#ca1)"/><rect x="16" y="16" width="84" height="58" rx="4" fill="#fff"/><rect x="20" y="20" width="76" height="50" rx="3" fill="none" stroke="#FCD34D" stroke-width="1.5"/>
<rect x="36" y="28" width="44" height="5" rx="2.5" fill="#F59E0B"/><rect x="30" y="40" width="56" height="3" rx="1.5" fill="#CBD5E1"/><rect x="34" y="47" width="48" height="3" rx="1.5" fill="#CBD5E1"/><rect x="30" y="58" width="22" height="2.5" rx="1.2" fill="#94A3B8"/></g>
<circle cx="92" cy="70" r="13" fill="url(#ca2)" stroke="#fff" stroke-width="2"/><path d="M85 80l-4 13 6-3 4 5 3-12zM99 80l4 13-6-3-4 5-3-12z" fill="#F59E0B"/><circle cx="92" cy="70" r="7" fill="none" stroke="#fff" stroke-width="1.5"/></svg>`;
