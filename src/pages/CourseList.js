// Courses (development note §2.1 / §4): every course with its status — Draft / In review / Published / Archived.
// Admin: all courses ("My Courses" = courses they teach). Instructor: their assigned courses. One implementation;
// actions follow permissions (services/permissions.js), and the review flow follows §4.4.
import { h, timeAgo, pluralize, fmtDate } from "../lib/dom.js";
import { icon as ico } from "../lib/icons.js";
import { bus } from "../lib/events.js";
import { Button } from "../components/Button.js";
import { Dropdown } from "../components/Menu.js";
import { Field, Select, Input, Textarea } from "../components/Form.js";
import { Card } from "../components/Card.js";
import { Avatar } from "../components/Badge.js";
import { Progress } from "../components/Progress.js";
import { Cover } from "../components/Domain.js";
import { EmptyState } from "../components/States.js";
import { GuideButton } from "../components/GuideButton.js";
import { confirmDialog, toast, openModal } from "../components/Overlay.js";
import { listCourses, courseTitle, lessonsOf, deleteCourse, publishCourse, unpublishCourse, archiveCourse, restoreCourse, assignInstructor, CATEGORIES } from "../services/courses.js";
import { userById, users, notify } from "../services/people.js";
import { courseProgress } from "../services/learning.js";
import { enrolledUsers, assign, unenroll } from "../services/enrollments.js";
import { can } from "../services/permissions.js";
import { courseAverage } from "../services/metrics.js";
import { api } from "../services/api.js";
import { isBackendOnline } from "../lib/store.js";

const STATUS = [
  { id: "all", label: "All Courses", tone: "solid" },
  { id: "draft", label: "Draft", tone: "blue" },
  { id: "in_review", label: "In Review", tone: "orange" },
  { id: "published", label: "Published", tone: "green" },
  { id: "archived", label: "Archived", tone: "purple" },
];
const STATUS_LABEL = { draft: "Draft", in_review: "In Review", published: "Published", archived: "Archived" };
const VIEW_KEY = "we360.v3.courseView";

export function CourseListPage(ctx) {
  const user = ctx.user;
  const isAdmin = user.role === "admin";
  const mine = ctx.query.mine === "1";
  const state = {
    status: STATUS.some((s) => s.id === ctx.query.status) ? ctx.query.status : "all",
    q: "", category: "all", instructor: "all",
    view: (() => { try { return localStorage.getItem(VIEW_KEY) || "grid"; } catch { return "grid"; } })(),
  };

  const scope = () => listCourses(isAdmin && !mine ? {} : { instructorId: user.id });
  const rows = () => scope().filter((c) =>
    (state.status === "all" || c.status === state.status) &&
    (state.category === "all" || c.category === state.category) &&
    (state.instructor === "all" || c.instructorId === state.instructor) &&
    (!state.q || courseTitle(c).toLowerCase().includes(state.q.toLowerCase())))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

  const tabsHost = h("div", { class: "status-tabs", role: "tablist", "aria-label": "Course status" });
  const listEl = h("div", { "data-course-list": "" });
  const statusSel = h("select", { "aria-label": "Status", onchange: (e) => setStatus(e.target.value) });
  const viewBtns = h("div", { class: "view-toggle", role: "group", "aria-label": "Layout" });

  function setStatus(s) { state.status = s; paintTabs(); draw(); }

  function paintTabs() {
    const all = scope();
    const n = (s) => (s === "all" ? all.length : all.filter((c) => c.status === s).length);
    tabsHost.replaceChildren(...STATUS.map((s) => h("button", {
      class: ["status-tab", `tone-${s.tone}`, state.status === s.id && "is-active"], type: "button", role: "tab", "aria-selected": String(state.status === s.id), "data-status-tab": s.id,
      onclick: () => setStatus(s.id),
    }, [h("span", { class: "status-label" }, s.label), h("span", { class: "status-count" }, String(n(s.id)))])));
    statusSel.replaceChildren(...STATUS.map((s) => h("option", { value: s.id, selected: s.id === state.status }, s.id === "all" ? "Status: All" : `Status: ${s.label}`)));
    viewBtns.replaceChildren(
      h("button", { class: ["vt-btn", state.view === "grid" && "is-on"], type: "button", "aria-label": "Grid view", "aria-pressed": String(state.view === "grid"), onclick: () => setView("grid") }, ico("grid-4", 24)),
      h("button", { class: ["vt-btn", state.view === "list" && "is-on"], type: "button", "aria-label": "List view", "aria-pressed": String(state.view === "list"), onclick: () => setView("list") }, ico("list-dots", 24)),
    );
  }
  function setView(v) { state.view = v; try { localStorage.setItem(VIEW_KEY, v); } catch {} paintTabs(); draw(); }

  function draw() {
    const list = rows();
    if (!list.length) {
      listEl.replaceChildren(Card(scope().length
        ? EmptyState({ icon: "search", title: state.status === "all" ? "No courses match" : `No ${STATUS_LABEL[state.status].toLowerCase()} courses`, description: "Try a different filter or search term." })
        : EmptyState({ icon: "rocket", title: "Create your first course", description: "Add a title, a first module and a lesson — then preview it as a learner.", action: h("div", { class: "row" }, [Button({ label: "Create Course", icon: "plus", variant: "primary", href: "/builder/new", attrs: { "data-guide-target": "courses.new-empty" } }), GuideButton("create-first-course")]) })));
      return;
    }
    listEl.replaceChildren(state.view === "grid"
      ? h("div", { class: "course-grid" }, list.map(courseCard))
      : h("div", { class: "card course-table" }, list.map(courseLine)));
  }

  function stats(c) {
    const a = courseAverage(c);
    return { lessons: lessonsOf(c).length, learners: a.learners, avg: a.avg };
  }

  function actions(c) {
    const editable = can(user, "course.edit", c);
    const canEnrol = can(user, "course.enrollments", c);
    const act = (icon, label, opts) => opts.href
      ? h("a", { class: "cc-act", href: "#" + opts.href }, [ico(icon, icon === "bars-4" ? 23 : 24), h("span", {}, label)])
      : h("button", { class: "cc-act", type: "button", disabled: opts.disabled, onclick: opts.onClick, title: opts.disabled ? opts.why : undefined }, [ico(icon, 24), h("span", {}, label)]);
    return h("div", { class: "cc-actions" }, [
      act("eye-wide", "Preview", { href: `/explore/${c.id}` }),
      editable ? act("pencil-line", "Edit", { href: `/builder/${c.id}` }) : act("pencil-line", "Edit", { disabled: true, why: "You can't edit this course" }),
      act("bars-4", "Reports", { href: `/reports?course=${c.id}` }),
      act("users", "Learners", canEnrol ? { onClick: () => manageEnrollments(c) } : { disabled: true, why: "You can't manage enrolments for this course" }),
    ]);
  }

  // The card's "more" button: three dots on a white tile over the picture.
  const kebab = (c, small) => Dropdown({
    align: "right", items: () => menuItems(c),
    renderTrigger: ({ onClick }) => h("button", { class: small ? "cl-kebab" : "ct-kebab", type: "button", title: `More actions for ${courseTitle(c)}`, "aria-label": `More actions for ${courseTitle(c)}`, onclick: onClick }, ico("kebab", small ? 22 : 26)),
  });

  function courseCard(c) {
    const s = stats(c);
    return h("article", { class: "course-tile", "aria-label": courseTitle(c), "data-course": c.id }, [
      h("div", { class: "ct-cover" }, [
        h("a", { href: `#/explore/${c.id}`, tabindex: "-1", "aria-hidden": "true" }, Cover(c, 113)),
        h("span", { class: ["ct-status", `st-${c.status}`] }, STATUS_LABEL[c.status] || c.status),
        h("div", { class: "ct-menu" }, kebab(c)),
      ]),
      h("div", { class: "ct-body" }, [
        h("h3", { class: "ct-title" }, h("a", { href: `#/${can(user, "course.edit", c) ? "builder" : "explore"}/${c.id}` }, courseTitle(c))),
        h("div", { class: "ct-meta" }, [h("span", {}, [ico("doc-lines", 24), pluralize(s.lessons, "Lesson")]), h("span", { class: "ct-learners" }, [ico("users-narrow", 24), pluralize(s.learners, "Learner")])]),
        h("div", { class: "ct-progress" }, s.avg == null
          ? [Progress(0, { label: "No learners yet" }), h("span", { class: "ct-pct is-empty" }, "No learners yet")]
          : [Progress(s.avg, { label: `${courseTitle(c)}: average learner progress` }), h("span", { class: "ct-pct" }, [h("b", {}, `${s.avg}%`), " Complete"])]),
      ]),
      actions(c),
    ]);
  }

  function courseLine(c) {
    const s = stats(c);
    const author = userById(c.instructorId);
    return h("div", { class: "cl-row", "data-course": c.id }, [
      h("a", { class: "cl-thumb", href: `#/explore/${c.id}`, tabindex: "-1", "aria-hidden": "true" }, Cover(c, 64)),
      h("div", { class: "cl-main" }, [
        h("div", { class: "row-sm wrap" }, [h("a", { class: "cl-title", href: `#/${can(user, "course.edit", c) ? "builder" : "explore"}/${c.id}` }, courseTitle(c)), h("span", { class: ["ct-status inline", `st-${c.status}`] }, STATUS_LABEL[c.status])]),
        h("div", { class: "cl-meta" }, [pluralize(s.lessons, "Lesson"), pluralize(s.learners, "Learner"), `Updated ${timeAgo(c.updatedAt)}`, isAdmin && author ? `Instructor: ${author.name}` : null].filter(Boolean).join(" · ")),
      ]),
      h("div", { class: "cl-progress" }, s.avg == null ? h("span", { class: "small muted" }, "No learners yet") : [Progress(s.avg, { size: "sm" }), h("span", { class: "small strong" }, `${s.avg}% Complete`)]),
      actions(c),
      kebab(c, true),
    ]);
  }

  // ---------- lifecycle (spec §4.4–4.5) ----------
  function menuItems(c) {
    const items = [];
    if (can(user, "course.edit", c)) items.push({ label: "Open course workspace", icon: "edit", href: `/builder/${c.id}` });
    items.push({ label: "Preview as learner", icon: "eye", href: `/explore/${c.id}` });
    if (can(user, "course.analytics", c)) items.push({ label: "Course results", icon: "chart", href: `/reports?course=${c.id}` });
    items.push("sep");
    if (c.status === "draft" && can(user, "course.publish", c)) items.push({ label: "Publish", icon: "rocket", onClick: () => publish(c) });
    else if (c.status === "draft" && can(user, "course.submit", c)) items.push({ label: "Submit for review", icon: "send", onClick: () => publish(c) });
    if (c.status === "in_review" && can(user, "course.review", c)) {
      items.push({ label: "Approve & publish", icon: "check-circle", onClick: () => publish(c) });
      items.push({ label: "Return with feedback", icon: "arrow-left", onClick: () => returnWithFeedback(c) });
    }
    if (c.status === "published" && can(user, "course.publish", c)) items.push({ label: "Move back to draft", icon: "arrow-down", onClick: async () => { if (await confirmDialog({ title: `Move “${courseTitle(c)}” back to draft?`, message: "It disappears from the catalogue and new enrolment. Enrolled learners keep their progress and certificates.", confirmLabel: "Move to draft" })) { unpublishCourse(c.id); toast("Moved back to draft", { type: "info" }); refresh(); } } });
    if (can(user, "course.assign", c)) items.push({ label: "Assign instructor", icon: "cap", onClick: () => assignDialog(c) });
    if (c.status !== "archived" && can(user, "course.archive", c)) items.push({ label: "Archive", icon: "lock", onClick: () => archive(c) });
    if (c.status === "archived" && can(user, "course.archive", c)) items.push({ label: "Restore to draft", icon: "refresh", onClick: () => { restoreCourse(c.id); toast("Restored to draft"); refresh(); } });
    if (isAdmin) items.push({ label: "Delete course", icon: "trash", onClick: async () => { if (enrolledUsers(c.id).length) { toast("This course has enrolled learners — archive it instead to keep their progress and certificates.", { type: "error" }); return; } if (await confirmDialog({ title: `Delete “${courseTitle(c)}”?`, message: "This can't be undone. Consider archiving instead.", confirmLabel: "Delete", danger: true })) { deleteCourse(c.id); refresh(); toast("Course deleted", { type: "info" }); } } });
    return items;
  }

  function publish(c) {
    const res = publishCourse(c.id, user);
    if (!res.ok) toast(res.denied ? "You don't have permission to publish this course." : `Not ready: ${res.blockers.map((b) => b.label).join("; ")}`, { type: "error" });
    else if (res.status === "in_review") { toast("Submitted for review"); notifyAdmins(c); }
    else toast("Course published");
    refresh();
  }
  const notifyAdmins = (c) => users().filter((u) => u.role === "admin").forEach((a) => notify(a.id, { kind: "review", title: `“${courseTitle(c)}” is waiting for review`, body: `${user.name} submitted it for publication.`, href: "/courses?status=in_review" }));

  function returnWithFeedback(c) {
    const fb = Textarea({ rows: 4, placeholder: "What needs to change before this can be published?", "aria-label": "Feedback for the instructor" });
    openModal({
      title: "Return with feedback", size: "sm",
      content: h("div", { class: "stack" }, [h("p", { class: "small muted" }, `“${courseTitle(c)}” goes back to draft and ${userById(c.instructorId)?.name || "the instructor"} is notified with your feedback.`), Field({ label: "Feedback", control: fb })]),
      footer: (close) => [Button({ label: "Cancel", onClick: close }), Button({ label: "Return to instructor", variant: "primary", onClick: async (e) => {
        const text = fb.value.trim();
        if (!text) { fb.setAttribute("aria-invalid", "true"); fb.focus(); return; }
        const btn = e.currentTarget; btn.disabled = true;
        try {
          // Online the server moves it to draft and notifies the instructor; the local copy just follows.
          if (isBackendOnline()) await api.returnCourse(c.id, text);
          else if (c.instructorId) notify(c.instructorId, { kind: "review", title: `“${courseTitle(c)}” was returned with feedback`, body: text, href: `/builder/${c.id}` });
          unpublishCourse(c.id);
          close(); toast("Returned to the instructor"); refresh();
        } catch (err) { toast(err.message || "Couldn't return the course.", { type: "error" }); btn.disabled = false; }
      } })],
    });
  }

  async function archive(c) {
    const n = enrolledUsers(c.id).length;
    const ok = await confirmDialog({
      title: `Archive “${courseTitle(c)}”?`,
      message: n
        ? `It is removed from the catalogue and from new enrolment. The ${pluralize(n, "learner")} already enrolled keep their learning history and certificates; their enrolments are not deleted. You can restore it any time.`
        : "It is removed from the catalogue and from new enrolment. You can restore it any time.",
      confirmLabel: "Archive",
    });
    if (ok) { archiveCourse(c.id); toast("Course archived", { type: "info" }); refresh(); }
  }

  function assignDialog(c) {
    const sel = Select({ options: users().filter((u) => u.role !== "learner").map((u) => ({ value: u.id, label: `${u.name} — ${u.role}` })), value: c.instructorId });
    openModal({ title: "Assign instructor", size: "sm", content: h("div", { class: "stack" }, [h("p", { class: "muted small" }, `Who should teach “${courseTitle(c)}”?`), Field({ label: "Instructor", control: sel })]),
      footer: (close) => [Button({ label: "Cancel", onClick: close }), Button({ label: "Assign", variant: "primary", onClick: () => { assignInstructor(c.id, sel.value); close(); toast(`Assigned to ${userById(sel.value).name}`); refresh(); } })] });
  }

  function manageEnrollments(c) {
    const body = h("div", { class: "stack" });
    const paint = () => {
      const es = enrolledUsers(c.id);
      const candidates = users().filter((u) => u.role === "learner" && (u.status || "ACTIVE") !== "INACTIVE" && !es.some((e) => e.userId === u.id));
      const pick = Select({ options: candidates.length ? candidates.map((u) => ({ value: u.id, label: `${u.name}${u.dept ? ` — ${u.dept}` : ""}` })) : [{ value: "", label: "Everyone is already enrolled" }], value: candidates[0]?.id, attrs: { "aria-label": "Learner to enrol", disabled: !candidates.length } });
      const due = Input({ type: "date", "aria-label": "Due date (optional)" });
      body.replaceChildren(
        h("div", { class: "row wrap" }, [h("div", { class: "grow", style: "min-width:200px" }, pick), h("div", {}, due), Button({ label: "Enrol", icon: "plus", variant: "primary", disabled: !candidates.length, onClick: () => { assign(pick.value, c.id, { dueAt: due.value ? new Date(due.value).getTime() : null }); toast("Learner enrolled"); paint(); } })]),
        es.length ? h("div", {}, es.map((e) => { const u = userById(e.userId); const p = courseProgress(e.userId, c.id); return h("div", { class: "list-row" }, [Avatar(u, "sm"), h("div", { class: "grow" }, [h("div", { class: "strong small" }, u?.name || "Former member"), h("div", { class: "xs muted" }, `${p.pct}% complete${e.dueAt ? ` · due ${fmtDate(e.dueAt)}` : ""}${e.startedAt ? ` · enrolled ${fmtDate(e.startedAt)}` : ""}`)]), Button({ icon: "x", variant: "ghost", size: "sm", title: `Remove ${u?.name}`, onClick: async () => { if (await confirmDialog({ title: `Remove ${u?.name || "this learner"}?`, message: p.done ? "Their access to this course ends. Completed lessons and any certificate already issued are kept on record." : "Their access to this course ends.", confirmLabel: "Remove" })) { unenroll(e.userId, c.id); paint(); } } })]); })) : h("p", { class: "small muted" }, "No one is enrolled yet."),
      );
    };
    paint();
    openModal({ title: `Learners · ${courseTitle(c)}`, size: "lg", content: body, footer: (close) => [Button({ label: "Done", variant: "primary", onClick: () => { close(); refresh(); } })] });
  }

  const refresh = () => { paintTabs(); draw(); };

  const categories = [...new Set([...CATEGORIES, ...scope().map((c) => c.category).filter(Boolean)])];
  const instructors = [...new Map(scope().map((c) => [c.instructorId, userById(c.instructorId)]).filter(([, u]) => u)).values()];
  const select = (label, options, key) => h("label", { class: "filter-select" }, [
    h("select", { "aria-label": label, onchange: (e) => { state[key] = e.target.value; draw(); } }, [h("option", { value: "all" }, `${label}: All`), ...options.map((o) => h("option", { value: o.value }, o.label))]),
    ico("chevron-down", 24),
  ]);
  const search = h("input", { class: "input", type: "search", placeholder: "Search courses by title...", "aria-label": "Search courses by title", oninput: (e) => { state.q = e.target.value; draw(); } });

  const title = isAdmin ? (mine ? "My Courses" : "Courses") : "My Courses";
  const el = h("div", { class: "courses-page" }, [
    h("div", { class: "courses-head" }, [
      h("span", { class: "courses-head-icon" }, ico("cap-tassel", 63)),
      h("div", { class: "courses-head-text" }, [h("h1", { id: "page-title", tabindex: "-1" }, title), h("p", { class: "courses-sub" }, isAdmin ? "Create, manage and track your learning courses." : "Your assigned courses: build them, submit them for review and track your learners.")]),
      h("a", { class: "create-btn", href: "#/builder/new", "data-guide-target": "courses.new" }, [ico("plus", 34), h("span", {}, "Create Course")]),
    ]),
    tabsHost,
    h("div", { class: "courses-filters" }, [
      h("div", { class: "filter-search" }, [ico("search", 27), search]),
      select("Category", categories.map((c) => ({ value: c, label: c })), "category"),
      isAdmin && !mine ? select("Instructor", instructors.map((u) => ({ value: u.id, label: u.name })), "instructor") : null,
      h("label", { class: "filter-select" }, [statusSel, ico("chevron-down", 24)]),
      viewBtns,
    ]),
    listEl,
  ]);
  paintTabs();
  draw();
  const offs = ["data:courses", "data:enrollments"].map((ev) => bus.on(ev, () => listEl.isConnected && refresh()));
  return { title, crumbs: [{ label: title }], el, wide: true, innerClass: "is-courses", destroy: () => offs.forEach((o) => o()) };
}
