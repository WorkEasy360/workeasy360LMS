// Academy Admin pages: People (learners, instructors, teams, enrolments) and Settings (development note §2.1 / §5 / §6).
import { h, timeAgo } from "../lib/dom.js";
import { bus } from "../lib/events.js";
import { icon as ico } from "../lib/icons.js";
import { Button } from "../components/Button.js";
import { PageHeader, Card } from "../components/Card.js";
import { Badge, Avatar } from "../components/Badge.js";
import { Progress } from "../components/Progress.js";
import { EmptyState, LoadingState, ErrorState } from "../components/States.js";
import { Field, Input, Select, SearchInput, Switch } from "../components/Form.js";
import { Tabs } from "../components/Tabs.js";
import { listCourses, courseTitle } from "../services/courses.js";
import { assign } from "../services/enrollments.js";
import { getEnrollment } from "../services/learning.js";
import { openModal, toast, confirmDialog } from "../components/Overlay.js";
import { resetAll, logout, isBackendOnline } from "../lib/store.js";
import { users, settings, updateSettings, createUser, updateUser, deleteUser, requestPasswordReset, automationRules } from "../services/people.js";
import { enrollmentsFor, courseProgress } from "../services/learning.js";
import { api } from "../services/api.js";
import { guideEngine } from "../guide/GuideEngine.js";

const ROLE_OPTIONS = [{ value: "learner", label: "Learner" }, { value: "instructor", label: "Instructor" }, { value: "admin", label: "Admin" }];
const roleBadge = (role) => Badge(role[0].toUpperCase() + role.slice(1), role === "admin" ? "danger" : role === "instructor" ? "info" : "");

export function PeoplePage(ctx) {
  let q = "", role = ["learner", "instructor", "admin"].includes(ctx.query.role) ? ctx.query.role : "all", view = ctx.query.view === "teams" ? "teams" : "people";
  const body = h("div");
  const draw = () => {
    if (view === "teams") return drawTeams();
    const rows = users().filter((u) => (role === "all" || u.role === role) && (!q || `${u.name} ${u.dept} ${u.title} ${u.email || ""}`.toLowerCase().includes(q.toLowerCase())));
    body.replaceChildren(rows.length ? h("div", { class: "card table-wrap" }, h("table", { class: "table" }, [
      h("thead", {}, h("tr", {}, ["Person", "Role", "Team", "Courses", "Avg. progress", "Last active", ""].map((t) => h("th", {}, t)))),
      h("tbody", {}, rows.map((u) => {
        const es = enrollmentsFor(u.id);
        const avg = es.length ? Math.round(es.reduce((n, e) => n + courseProgress(u.id, e.courseId).pct, 0) / es.length) : 0;
        const last = Math.max(0, ...es.map((e) => e.lastActiveAt || 0));
        return h("tr", { "data-person": u.id }, [
          h("td", {}, h("div", { class: "row-sm" }, [Avatar(u, "sm"), h("div", {}, [h("div", { class: "strong" }, [u.name, u.status === "INACTIVE" ? Badge("Inactive", "", null) : null]), h("div", { class: "xs muted" }, u.email || "")])])),
          h("td", {}, roleBadge(u.role)), h("td", { class: "small" }, `${u.dept} · ${u.title}`), h("td", {}, String(es.length)),
          h("td", { style: "min-width:130px" }, es.length ? h("div", { class: "row-sm" }, [h("div", { style: "flex:1" }, Progress(avg, { size: "sm" })), h("span", { class: "xs strong" }, `${avg}%`)]) : h("span", { class: "muted small" }, "—")),
          h("td", { class: "small muted" }, last ? timeAgo(last) : "—"),
          h("td", {}, Button({ label: "Edit", icon: "edit", variant: "ghost", size: "sm", attrs: { "data-people-edit": u.id, "aria-label": `Edit ${u.name}` }, onClick: () => edit(u) })),
        ]);
      })),
    ])) : Card(EmptyState({ icon: "users", title: "No people match", description: "Try another search or filter." })));
  };
  draw();
  bus.on("data:users", () => body.isConnected && draw()); // backend hydration after sign-in lands here

  const invite = (preset = "learner") => {
    const name = Input({ placeholder: "Full name", "data-people-name": "" }), email = Input({ type: "email", placeholder: "name@company.com", "data-people-email": "" });
    const roleSel = Select({ options: ROLE_OPTIONS, value: ROLE_OPTIONS.some((o) => o.value === preset) ? preset : "learner", attrs: { "data-people-role": "" } });
    const title = Input({ placeholder: "Job title (optional)" }), dept = Input({ placeholder: "Team (optional)" });
    const err = h("div", { class: "hint", role: "alert", style: "color:var(--c-danger)", hidden: true });
    const online = isBackendOnline();
    openModal({ title: preset === "instructor" ? "Add an instructor" : "Invite a person", size: "sm",
      content: h("div", { class: "stack" }, [Field({ label: "Name", control: name }), Field({ label: "Email", control: email }), Field({ label: "Role", control: roleSel }), h("div", { class: "row" }, [h("div", { class: "grow" }, Field({ label: "Title", control: title })), h("div", { class: "grow" }, Field({ label: "Team", control: dept }))]), err,
        h("p", { class: "xs muted" }, online ? "The account is created on the server with a temporary password, shown once for you to pass on. No e-mail is sent." : "The backend is not connected: the person is only added to this browser's demo data.")]),
      footer: (close) => [Button({ label: "Cancel", onClick: close }), Button({ label: "Add person", variant: "primary", attrs: { "data-people-submit": "" }, onClick: async (e) => {
        if (name.value.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email.value)) { err.textContent = "Enter a name and a valid email address."; err.hidden = false; return; }
        const btn = e.currentTarget; btn.disabled = true;
        try {
          const res = await createUser({ name: name.value.trim(), email: email.value.trim(), role: roleSel.value, title: title.value.trim(), dept: dept.value.trim() });
          close(); draw(); toast(`${res.user.name} added`);
          if (res.temporaryPassword) openModal({ title: "Share the temporary password", size: "sm",
            content: h("div", { class: "stack-sm" }, [h("p", { class: "small" }, [`${res.user.name} can sign in with `, h("strong", {}, res.user.email), " and this temporary password:"]), h("code", { class: "strong", style: "font-size:18px;letter-spacing:1px;user-select:all", "data-temp-password": "" }, res.temporaryPassword), h("p", { class: "xs muted" }, "It is shown only once and is never stored in clear text.")]),
            footer: (c2) => [Button({ label: "Done", variant: "primary", onClick: c2 })] });
        } catch (ex) { err.textContent = ex.message || "Could not add this person."; err.hidden = false; btn.disabled = false; }
      } })] });
  };

  const edit = (u) => {
    const roleSel = Select({ options: ROLE_OPTIONS, value: u.role, attrs: { "data-people-role": "" } });
    const title = Input({ value: u.title || "" }), dept = Input({ value: u.dept || "" });
    const status = Select({ options: [{ value: "ACTIVE", label: "Active" }, { value: "INACTIVE", label: "Inactive (cannot sign in)" }], value: u.status === "INACTIVE" ? "INACTIVE" : "ACTIVE" });
    const err = h("div", { class: "hint", role: "alert", style: "color:var(--c-danger)", hidden: true });
    const self = ctx?.user?.id === u.id;
    const resetBtn = Button({ label: "Password reset link", icon: "shield", variant: "ghost", size: "sm", attrs: { "data-people-reset": "" }, onClick: async () => {
      resetBtn.disabled = true;
      try {
        const r = await requestPasswordReset(u.id);
        const link = `${location.origin}${location.pathname}${r.resetPath}`;
        openModal({ title: "Password reset link", size: "sm",
          content: h("div", { class: "stack-sm" }, [
            h("p", { class: "small" }, [`Hand this link to `, h("strong", {}, u.name), `. It works once, for ${r.expiresMinutes} minutes, and replaces any earlier link.`]),
            h("code", { class: "small", style: "overflow-wrap:anywhere;display:block;padding:10px;background:var(--c-hover);border-radius:8px", "data-reset-link": "" }, link),
            h("p", { class: "xs muted" }, r.emailed ? "It was also e-mailed to them." : "This server doesn't send e-mail, so share the link yourself (chat, in person)."),
          ]),
          footer: (c2) => [Button({ label: "Copy link", icon: "copy", onClick: async () => { try { await navigator.clipboard.writeText(link); toast("Link copied"); } catch { toast("Copy failed — select the link manually", { type: "error" }); } } }), Button({ label: "Done", variant: "primary", onClick: c2 })] });
      } catch (ex) { err.textContent = ex.message || "Could not issue a reset link."; err.hidden = false; }
      finally { resetBtn.disabled = false; }
    } });
    const deleteBtn = self ? null : Button({ label: "Delete person", icon: "trash", variant: "ghost", size: "sm", attrs: { "data-people-delete": "", style: "color:var(--c-danger)" }, onClick: async () => {
      const ok = await confirmDialog({ title: `Delete ${u.name}?`, message: "This permanently removes their account, progress, certificates and posts. It cannot be undone. Instructors who still own courses can't be deleted until their courses are reassigned or deleted.", confirmLabel: "Delete permanently", danger: true });
      if (!ok) return;
      deleteBtn.disabled = true;
      try {
        await deleteUser(u.id);
        editModal?.close();
        draw(); toast(`${u.name} deleted`);
      } catch (ex) { err.textContent = ex.message || "Could not delete this person."; err.hidden = false; deleteBtn.disabled = false; }
    } });
    const editModal = openModal({ title: `Edit ${u.name}`, size: "sm",
      content: h("div", { class: "stack" }, [Field({ label: "Role", hint: self ? "You can't change your own role." : null, control: roleSel }), Field({ label: "Title", control: title }), Field({ label: "Team", control: dept }), !self && Field({ label: "Status", control: status }), h("div", { class: "row-sm" }, [resetBtn, h("span", { class: "xs muted" }, "For someone locked out of their account.")]), deleteBtn && h("div", { class: "row-sm" }, [deleteBtn, h("span", { class: "xs muted" }, "Permanent: removes their progress, certificates and posts.")]), err]),
      footer: (close) => [Button({ label: "Cancel", onClick: close }), Button({ label: "Save", variant: "primary", attrs: { "data-people-save": "" }, onClick: async (e) => {
        const btn = e.currentTarget; btn.disabled = true;
        try {
          await updateUser(u.id, { ...(self ? {} : { role: roleSel.value, status: status.value }), title: title.value.trim() || u.title, dept: dept.value.trim() || u.dept });
          close(); draw(); toast("Saved");
        } catch (ex) { err.textContent = ex.message || "Could not save."; err.hidden = false; btn.disabled = false; }
      } })] });
    if (self) roleSel.disabled = true;
  };

  // ---------- Teams (spec 5.1): learning-assignment groups built from each person's team. They grant no other product access. ----------
  function teamsOf() {
    const m = new Map();
    users().filter((u) => u.role === "learner" && (u.status || "ACTIVE") !== "INACTIVE").forEach((u) => { const t = (u.dept || "").trim() || "No team"; (m.get(t) || m.set(t, []).get(t)).push(u); });
    return [...m.entries()].map(([name, members]) => ({ name, members })).sort((a, b) => a.name.localeCompare(b.name));
  }
  function drawTeams() {
    const teams = teamsOf().filter((t) => !q || t.name.toLowerCase().includes(q.toLowerCase()));
    body.replaceChildren(teams.length ? h("div", { class: "card table-wrap" }, h("table", { class: "table" }, [
      h("thead", {}, h("tr", {}, ["Team", "Learners", "Enrolments", "Avg. progress", ""].map((t) => h("th", {}, t)))),
      h("tbody", {}, teams.map((t) => {
        const es = t.members.flatMap((u) => enrollmentsFor(u.id).map((e) => ({ u, e })));
        const avg = es.length ? Math.round(es.reduce((n, x) => n + courseProgress(x.u.id, x.e.courseId).pct, 0) / es.length) : null;
        return h("tr", { "data-team": t.name }, [
          h("td", {}, h("strong", {}, t.name)), h("td", {}, String(t.members.length)), h("td", {}, String(es.length)),
          h("td", { style: "min-width:130px" }, avg == null ? h("span", { class: "muted small" }, "—") : h("div", { class: "row-sm" }, [h("div", { style: "flex:1" }, Progress(avg, { size: "sm" })), h("span", { class: "xs strong" }, `${avg}%`)])),
          h("td", {}, Button({ label: "Assign course", icon: "plus", size: "sm", attrs: { "data-team-assign": t.name }, onClick: () => assignTeam(t) })),
        ]);
      })),
    ])) : Card(EmptyState({ icon: "users", title: "No teams yet", description: "Set a team on each person (Edit → Team) to assign courses to a whole team at once." })));
  }
  function assignTeam(t) {
    const courses = listCourses({ status: "published" });
    const course = Select({ options: courses.length ? courses.map((c) => ({ value: c.id, label: courseTitle(c) })) : [{ value: "", label: "No published courses" }], attrs: { "aria-label": "Course" } });
    const due = Input({ type: "date", "aria-label": "Due date (optional)" });
    const note = h("p", { class: "small muted" });
    const paintNote = () => { const already = t.members.filter((u) => getEnrollment(u.id, course.value)).length; note.textContent = `${t.members.length - already} of ${t.members.length} learners will be enrolled. ${already ? `${already} already enrolled keep their existing enrolment and progress.` : ""} People who join the team later are not enrolled automatically.`; };
    course.addEventListener("change", paintNote); paintNote();
    openModal({ title: `Assign a course to ${t.name}`, size: "sm",
      content: h("div", { class: "stack" }, [Field({ label: "Course", control: course }), Field({ label: "Due date (optional)", control: due }), note]),
      footer: (close) => [Button({ label: "Cancel", onClick: close }), Button({ label: "Assign", variant: "primary", disabled: !courses.length, onClick: () => {
        const dueAt = due.value ? new Date(due.value).getTime() : null;
        let added = 0;
        t.members.forEach((u) => { if (!getEnrollment(u.id, course.value)) added++; assign(u.id, course.value, { dueAt }); });
        close(); toast(`${added} learner${added === 1 ? "" : "s"} enrolled`); draw();
      } })] });
  }

  if (ctx.query.invite) setTimeout(() => invite(ctx.query.invite), 50);
  const viewTabs = Tabs({ tabs: [{ id: "people", label: "Learners & Instructors" }, { id: "teams", label: "Teams" }], active: view, onChange: (v) => { view = v; roleSel.hidden = v === "teams"; draw(); }, label: "People view" });
  const roleSel = Select({ options: [{ value: "all", label: "All roles" }, ...ROLE_OPTIONS.map((o) => ({ value: o.value, label: o.label + "s" }))], value: role, onChange: (v) => { role = v; draw(); }, attrs: { "aria-label": "Role filter", style: "width:auto" } });
  roleSel.hidden = view === "teams";
  return { title: "People", crumbs: [{ label: "People" }], el: h("div", { class: "stack-lg" }, [
    PageHeader({ title: "People", sub: "Learners, instructors and teams in your academy, with their enrolments and progress.", actions: [Button({ label: "Add Instructor", icon: "user-plus", onClick: () => invite("instructor") }), Button({ label: "Invite Learner", icon: "plus", variant: "primary", attrs: { "data-people-add": "" }, onClick: () => invite("learner") })] }),
    viewTabs,
    h("div", { class: "row-between wrap" }, [h("div", { style: "width:min(320px,100%)" }, SearchInput({ placeholder: "Search people or teams", onInput: (v) => { q = v; draw(); } })), roleSel]),
    body,
  ]) };
}

/** A small PNG data-URI of an uploaded image, downscaled so it stays well under the server's logo size cap. */
async function imageToDataUri(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 160 / bmp.height, 640 / bmp.width);
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

// Settings (spec §2.1 / 6): Academy profile · Learning & certificate defaults · Roles & access · Notifications · WorkEasy Connect.
// Optional controls live here rather than in their own menus (spec §1.2).
const SETTINGS_TABS = [
  { id: "profile", label: "Academy Profile" },
  { id: "learning", label: "Learning & Certificates" },
  { id: "access", label: "Roles & Access" },
  { id: "notifications", label: "Notifications" },
  { id: "connect", label: "WorkEasy Connect" },
];

export function SettingsPage(ctx) {
  let tab = SETTINGS_TABS.some((t) => t.id === ctx?.query?.tab) ? ctx.query.tab : "profile";
  const body = h("div", { class: "stack-lg", style: "max-width:860px" });
  const draw = () => {
    body.replaceChildren(({ profile: ProfileTab, learning: LearningTab, access: AccessTab, notifications: NotificationsTab, connect: ConnectTab })[tab]());
  };
  draw();
  return { title: "Settings", crumbs: [{ label: "Settings" }], el: h("div", { class: "stack-lg" }, [
    PageHeader({ title: "Settings", sub: "Your academy's profile, learning defaults, access, notifications and connections." }),
    Tabs({ tabs: SETTINGS_TABS, active: tab, onChange: (t) => { tab = t; history.replaceState(null, "", `#/settings?tab=${t}`); draw(); }, label: "Settings sections" }),
    body,
  ]) };
}

const savedNote = () => h("span", { class: "save-indicator saved", hidden: true }, "Saved");
const toggleRow = (title, hint, checked, onChange, attrs = {}) => h("label", { class: "row-between", ...attrs }, [h("span", {}, [h("strong", { class: "small" }, title), h("span", { class: "hint", style: "display:block" }, hint)]), Switch({ checked, label: title, onChange })]);

function ProfileTab() {
  const s = settings();
  const name = Input({ value: s.orgName, "data-settings-org-name": "" }), email = Input({ type: "email", value: s.supportEmail || "" });
  const saved = savedNote();
  let pendingLogo; // undefined = unchanged, "" = remove, data URI = new image
  const logoPreview = h("img", { alt: "Academy logo", "data-settings-logo-preview": "", style: `height:44px;max-width:220px;object-fit:contain;${s.orgLogo ? "" : "display:none"}`, src: s.orgLogo || "" });
  const removeLogoBtn = Button({ label: "Remove", size: "sm", variant: "ghost", onClick: () => { pendingLogo = ""; logoPreview.style.display = "none"; removeLogoBtn.hidden = true; } });
  removeLogoBtn.hidden = !s.orgLogo;
  const logoInput = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp", hidden: true, "data-settings-logo-input": "", onchange: async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { pendingLogo = await imageToDataUri(f); logoPreview.src = pendingLogo; logoPreview.style.display = "block"; removeLogoBtn.hidden = false; }
    catch { toast("Couldn't read that image.", { type: "error" }); }
    e.target.value = "";
  } });
  return Card(h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); updateSettings({ orgName: name.value.trim() || s.orgName, supportEmail: email.value.trim(), ...(pendingLogo !== undefined && { orgLogo: pendingLogo }) }); pendingLogo = undefined; saved.hidden = false; toast("Settings saved"); } }, [
    h("h3", {}, "Academy profile"),
    Field({ label: "Academy name", hint: "Shown in the organization switcher and printed on certificates as the issuer.", control: name }),
    Field({ label: "Support email", hint: "Where Help & Support sends software and account questions from your people.", control: email }),
    Field({ label: "Academy logo", hint: "Printed at the top of every certificate your academy issues. PNG or JPEG; it is stored small.", control: h("div", { class: "row wrap" }, [logoPreview, Button({ label: "Upload logo", icon: "upload", size: "sm", attrs: { "data-settings-logo": "" }, onClick: () => logoInput.click() }), removeLogoBtn, logoInput]) }),
    h("div", { class: "row" }, [Button({ label: "Save changes", variant: "primary", attrs: { type: "submit" } }), saved]),
  ]));
}

function LearningTab() {
  const s = settings();
  const expiry = Select({ options: ["0", "6", "12", "24"].map((v) => ({ value: v, label: v === "0" ? "No expiry" : `${v} months` })), value: String(s.certExpiryDefault ?? 0), attrs: { "data-settings-cert-expiry": "" } });
  const maxMB = Input({ type: "number", min: "10", max: "5000", value: s.maxVideoMB || 200 });
  const saved = savedNote();
  return h("div", { class: "stack-lg" }, [
    Card(h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); updateSettings({ certExpiryDefault: +expiry.value, maxVideoMB: Math.max(10, +maxMB.value || 200) }); saved.hidden = false; toast("Settings saved"); } }, [
      h("h3", {}, "Certificate defaults"),
      Field({ label: "Default certificate validity", hint: "Applied to new courses that award a certificate. Each course shows the inherited value and can override it. This is how long a certificate stays valid — separate from how long a learner can access a course.", control: expiry }),
      h("h3", { style: "margin-top:8px" }, "Learning content"),
      Field({ label: "Maximum video upload size (MB)", hint: "Applies to video lessons uploaded in the course workspace.", control: maxMB }),
      h("div", { class: "row" }, [Button({ label: "Save changes", variant: "primary", attrs: { type: "submit" } }), saved]),
    ])),
    Card(h("div", { class: "stack" }, [
      h("h3", {}, "Learning experience"),
      toggleRow("Community", "Let learners discuss courses and ask questions from lessons.", s.communityEnabled !== false, (v) => updateSettings({ communityEnabled: v })),
      toggleRow("In-product guides", "Show step-by-step guides in Help & Support.", s.guidesEnabled !== false, (v) => updateSettings({ guidesEnabled: v })),
    ])),
  ]);
}

function AccessTab() {
  const s = settings();
  const roles = [
    ["Academy Admin", "Manages the academy: courses, people, community, reports and settings. Approves or returns courses submitted for review."],
    ["Instructor", "Builds and teaches assigned courses, reviews submissions and answers learner questions. Publishes directly only when allowed below."],
    ["Learner", "Learns in permitted courses, joins discussions and downloads their certificates. Sees only their own progress."],
  ];
  return h("div", { class: "stack-lg" }, [
    Card(h("div", { class: "stack" }, [
      h("h3", {}, "Course review"),
      toggleRow("Instructors can publish", "Off: instructors submit courses for review, and an academy admin approves or returns them with feedback.", s.instructorPublish !== false, (v) => { updateSettings({ instructorPublish: v }); toast(v ? "Instructors can publish directly" : "Review is on: instructors submit courses for approval"); }, { "data-settings-review": "" }),
    ])),
    Card(h("div", { class: "stack-sm" }, [
      h("h3", {}, "Roles"),
      h("p", { class: "small muted" }, "One WorkEasy360 account per person. Someone who both teaches and learns switches view from the top bar — no second account."),
      ...roles.map(([r, d]) => h("div", { class: "list-row" }, [h("span", { class: "icon-tile" }, ico(r === "Learner" ? "book-open" : r === "Instructor" ? "cap" : "crown", 20)), h("div", { class: "grow" }, [h("div", { class: "strong" }, r), h("div", { class: "small muted" }, d)])])),
      h("div", {}, Button({ label: "Manage people and roles", icon: "users", href: "/people" })),
    ])),
  ]);
}

function NotificationsTab() {
  const list = h("div");
  const draw = () => list.replaceChildren(Card(automationRules().map((r) => h("div", { class: "list-row", "data-automation-rule": r.key }, [
    h("span", { class: "icon-tile" }, ico("bell", 20)),
    h("div", { class: "grow" }, [h("div", { class: "strong" }, r.name), h("div", { class: "small muted" }, `When: ${r.when} → ${r.then}`)]),
    Switch({ checked: r.enabled, label: `${r.name} enabled`, onChange: (v) => { updateSettings({ automation: { ...(settings().automation || {}), [r.key]: v } }); toast(`${r.name}: ${v ? "on" : "off"}`, { type: "info", duration: 1600 }); draw(); } }),
  ])), { pad: false, cls: "list-card" }));
  draw();
  return h("div", { class: "stack" }, [
    h("div", { class: "callout" }, [ico("info", 18), h("div", {}, [h("strong", {}, "Built-in LMS notifications. "), "These run on their own — no workflow to build. Event notifications are sent as things happen; reminders never repeat within their window, and notification previews never include assessment answers."])]),
    list,
  ]);
}

function ConnectTab() {
  const status = h("div");
  const kv = (rows) => h("div", { class: "stack-sm small" }, rows.filter(Boolean).map(([k, v]) => h("div", { class: "row-between", style: "gap:12px;align-items:flex-start" }, [h("span", { class: "muted nowrap" }, k), h("strong", { style: "text-align:right;overflow-wrap:anywhere;min-width:0" }, String(v))])));
  const loadStatus = async () => {
    if (!isBackendOnline()) { status.replaceChildren(Card(EmptyState({ icon: "plug", title: "Not connected to the server", description: "Sign in against the server to see this academy's connections." }))); return; }
    status.replaceChildren(LoadingState("Checking connections…"));
    try {
      const [s, ai] = await Promise.all([api.systemStatus(), api.aiStatus().catch(() => null)]);
      const aiState = !s.ai.enabled ? Badge("Not enabled", "", "info") : s.ai.configured ? Badge("Connected", "success", "check") : Badge("Not configured", "danger", "alert");
      status.replaceChildren(h("div", { class: "grid grid-2", "data-system-status": s.profile }, [
        h("div", { class: "card card-pad stack-sm" }, [h("div", { class: "row-between" }, [h("span", { class: "icon-tile" }, ico("sparkle", 20)), aiState]), h("h3", {}, "AI Assistant"), kv([["Provider", s.ai.provider], ["Model", s.ai.model || "—"], ai && ["Limits", `${ai.maxQuestions ?? "—"} questions · ${ai.maxInputChars ?? "—"} chars`]]), h("p", { class: "xs muted" }, "Uses the shared WorkEasy360 AI service. Lessons keep working when the assistant is unavailable.")]),
        h("div", { class: "card card-pad stack-sm" }, [h("div", { class: "row-between" }, [h("span", { class: "icon-tile" }, ico("video", 20)), s.database.connected ? Badge("Connected", "success", "check") : Badge("Unavailable", "danger", "alert")]), h("h3", {}, "Learning files"), kv([["Storage", s.storage.kind], ["Videos stored", s.storage.videos]]), h("p", { class: "xs muted" }, "Lesson videos and files are served only after an enrolment and role check — never as permanent public links.")]),
      ]));
    } catch (err) { status.replaceChildren(ErrorState({ title: "Status unavailable", description: err.message, onRetry: loadStatus })); }
  };
  loadStatus();
  const soon = ["Google Sheets", "Zoom", "Zapier", "Pabbly", "Live classes"];
  return h("div", { class: "stack-lg" }, [
    h("div", { class: "callout" }, [ico("plug", 18), h("div", {}, [h("strong", {}, "WorkEasy Connect "), "links the LMS to your other WorkEasy360 products and to external systems through authorized API actions and signed webhooks. Connect calls the LMS's own validation — it never writes into LMS records directly."])]),
    h("section", { class: "stack-sm" }, [h("h3", {}, "Connections in use"), status]),
    Card(h("div", { class: "stack-sm" }, [
      h("h3", {}, "What the LMS shares with Connect"),
      h("div", { class: "grid grid-2" }, [
        h("div", { class: "stack-sm" }, [h("strong", { class: "small" }, "Events"), ...["Enrolment created", "Course completed", "Certificate issued"].map((e) => h("div", { class: "row-sm small" }, [ico("zap", 16), e]))]),
        h("div", { class: "stack-sm" }, [h("strong", { class: "small" }, "Actions"), ...["Create or update an allowed contact", "Enrol an eligible learner", "Read permitted progress"].map((e) => h("div", { class: "row-sm small" }, [ico("check", 16), e]))]),
      ]),
      h("p", { class: "xs muted" }, "Workflows and their recent results are managed in WorkEasy Connect. Each event carries a stable ID, so a replay never creates a second enrolment, certificate or charge."),
    ])),
    Card(h("div", { class: "stack-sm" }, [
      h("h3", {}, "Native connectors"),
      h("div", { class: "row wrap" }, soon.map((n) => h("span", { class: "badge", "data-coming-soon": n }, [n, " · Coming Soon"]))),
      h("p", { class: "xs muted" }, "These aren't available yet and can't be connected."),
    ])),
  ]);
}
