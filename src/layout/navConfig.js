// Role-based menus (development note §2). One application, three views: Academy Admin, Instructor and Learner.
// A sub-item may carry a query (`q`) so "Drafts" or "Unanswered Questions" open the same screen pre-filtered.
export const navByRole = {
  admin: [
    { label: "Home", path: "/", icon: "home" },
    { label: "Courses", path: "/courses", icon: "course-box", children: [
      { label: "All Courses", path: "/courses" },
      { label: "My Courses", path: "/courses", q: { mine: "1" } },
      { label: "Drafts", path: "/courses", q: { status: "draft" } },
      { label: "In Review", path: "/courses", q: { status: "in_review" } },
      { label: "Published", path: "/courses", q: { status: "published" } },
      { label: "Archived", path: "/courses", q: { status: "archived" } },
    ] },
    { label: "People", path: "/people", icon: "users" },
    { label: "Community", path: "/community", icon: "chats", children: [
      { label: "Feed & Groups", path: "/community" },
      { label: "Unanswered Questions", path: "/community", q: { view: "unanswered" } },
      { label: "Reported Content", path: "/community", q: { view: "reported" } },
    ] },
    { label: "Reports", path: "/reports", icon: "report" },
    { label: "Settings", path: "/settings", icon: "settings" },
  ],
  instructor: [
    { label: "Home", path: "/", icon: "home" },
    { label: "My Courses", path: "/courses", icon: "course-box", children: [
      { label: "Assigned Courses", path: "/courses" },
      { label: "Submissions", path: "/submissions" },
      { label: "Course Results", path: "/reports" },
    ] },
    { label: "Community", path: "/community", icon: "chats", children: [
      { label: "My Groups", path: "/community" },
      { label: "Questions", path: "/community", q: { view: "unanswered" } },
    ] },
    { label: "Progress", path: "/progress", icon: "report" },
  ],
  learner: [
    { label: "Home", path: "/", icon: "home" },
    { label: "My Learning", path: "/my-learning", icon: "play-circle" },
    { label: "Courses", path: "/catalog", icon: "book-open" },
    { label: "Community", path: "/community", icon: "community" },
    { label: "Certificates", path: "/certificates", icon: "rosette" },
  ],
  platform: [
    { label: "Organizations", path: "/platform", icon: "home" },
    { label: "Plans", path: "/platform/plans", icon: "layers" },
    { label: "Audit log", path: "/platform/audit", icon: "shield" },
  ],
};

// Learner mobile: four bottom tabs (spec §1.2). The catalogue opens from My Learning.
export const learnerTabs = [
  { label: "Home", path: "/", icon: "home" },
  { label: "My Learning", path: "/my-learning", icon: "play-circle" },
  { label: "Community", path: "/community", icon: "community" },
  { label: "Certificates", path: "/certificates", icon: "rosette" },
];

// What the topbar view switch calls each view, and the role line under the person's name.
export const VIEW_LABEL = { admin: "Academy Admin", instructor: "Instructor", learner: "My Learning", platform: "Platform Owner" };
export const VIEW_ICON = { admin: "crown", instructor: "cap", learner: "book-open", platform: "shield" };
export const ROLE_LABEL = { learner: "Student", instructor: "Instructor", admin: "Admin", platform: "Platform Owner" };

const sameQuery = (want = {}, have = {}) => {
  const keys = new Set([...Object.keys(want), ...Object.keys(have).filter((k) => ["mine", "status", "view"].includes(k))]);
  return [...keys].every((k) => (want[k] || "") === (have[k] || ""));
};

/** Which top-level item and which sub-item are current for a route. */
export function activeNav(path, query, role) {
  const items = navByRole[role] || [];
  const alias = (p) => {
    if (p.startsWith("/builder") || p.startsWith("/course/")) return "/courses";
    if (p.startsWith("/learn")) return role === "learner" ? "/my-learning" : "/courses";
    if (p.startsWith("/explore")) return role === "learner" ? "/catalog" : "/courses";
    if (p === "/notifications") return null;
    return p;
  };
  const p = alias(path);
  let top = null, sub = null;
  for (const it of items) {
    const kids = it.children || [];
    const hit = kids.find((k) => k.path === p && sameQuery(k.q, query)) || kids.find((k) => k.path === p && !k.q && !Object.keys(query || {}).some((q) => ["mine", "status", "view"].includes(q)));
    if (hit) { top = it; sub = hit; break; }
    if (it.path === p || (it.path !== "/" && p?.startsWith(it.path + "/"))) { top = it; if (kids.length) sub = kids.find((k) => k.path === p) || null; break; }
  }
  return { top, sub };
}

export const navHref = (it) => "#" + it.path + (it.q ? "?" + new URLSearchParams(it.q).toString() : "");
