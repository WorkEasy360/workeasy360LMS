// Persistent application shell (LMS & Community): dark-teal sidebar with the role's menu, a topbar with the
// organization and view switches, search, AI Assistant, notifications, help and the account menu, and — for learners on
// a phone — four bottom tabs. Built once and updated on navigation (the guide panel never remounts).
import { h, mount, debounce, timeAgo, fmtDate } from "../lib/dom.js";
import { icon as ico } from "../lib/icons.js";
import { navByRole, learnerTabs, ROLE_LABEL, VIEW_LABEL, VIEW_ICON, activeNav, navHref } from "./navConfig.js";
import { Dropdown } from "../components/Menu.js";
import { Button } from "../components/Button.js";
import { Badge } from "../components/Badge.js";
import { openDrawer, openModal, confirmDialog, toast } from "../components/Overlay.js";
import { Field, Input } from "../components/Form.js";
import { api, hasWorkeasy360Session } from "../services/api.js";
import { ssoConfig } from "../services/sso.js";
import { EmptyState } from "../components/States.js";
import { getUser, login, logout, signOut, resetAll, setView, VIEWS_BY_ROLE, DEMO_USER_BY_ROLE, DEMO_ENABLED } from "../lib/store.js";
import { unreadCount, notificationsFor, markRead, initials, avatarBg, settings } from "../services/people.js";
import { BRAND_IMAGES } from "../components/Brand.js";
import { initAgent, updateAgent, openAgent } from "../components/Agent.js";
import { search } from "../services/search.js";
import { navigate, currentRoute } from "../router.js";
import { guidesForRole, contextGuide } from "../guide/guides.js";
import { guideEngine } from "../guide/GuideEngine.js";
import { bus } from "../lib/events.js";
import { orgName, currentPlan } from "../services/org.js";
import { applyZoom } from "../lib/zoom.js";

const $ = (id) => document.getElementById(id);

// Groups the person opened or closed by hand (otherwise a group is open while one of its pages is current).
const toggled = new Map();

export function renderSidebar(path) {
  const user = getUser();
  const query = currentRoute().query || {};
  const { top, sub } = activeNav(path, query, user.role);
  const items = navByRole[user.role] || [];

  const nav = h("nav", { class: "nav", "aria-label": "Main" }, items.map((it) => {
    const kids = it.children || [];
    const isTop = top === it;
    const open = kids.length > 0 && (toggled.has(it.label) ? toggled.get(it.label) : isTop);
    const link = h("a", {
      class: ["nav-item", isTop && "is-active"], href: navHref(it), "aria-current": isTop && !sub ? "page" : undefined,
      "data-guide-target": "nav" + (it.path === "/" ? ".home" : it.path.replace(/\//g, ".")),
    }, [ico(it.icon, 32), h("span", { class: "nav-text" }, it.label)]);
    if (!kids.length) return link;
    const chev = h("button", { class: "nav-caret", type: "button", "aria-expanded": String(open), "aria-label": `${open ? "Collapse" : "Expand"} ${it.label}`,
      onclick: (e) => { e.preventDefault(); toggled.set(it.label, !open); renderSidebar(path); } }, ico(open ? "chevron-up" : "chevron-down", 26));
    return h("div", { class: ["nav-group", open && "is-open"] }, [
      h("div", { class: "nav-row" }, [link, chev]),
      open && h("div", { class: "nav-sub", role: "group", "aria-label": it.label }, kids.map((k) =>
        h("a", { class: ["nav-subitem", sub === k && "is-active"], href: navHref(k), "aria-current": sub === k ? "page" : undefined }, [h("span", { class: "nav-dot", "aria-hidden": "true" }), k.label]))),
    ]);
  }));

  mount($("sidebar"),
    h("div", { class: "brand" }, h("a", { class: "brand-link", href: "#/", "aria-label": "WorkEasy360 LMS home" }, h("img", { class: "brand-logo", src: BRAND_IMAGES.logoWhite, alt: "WorkEasy360", draggable: "false" }))),
    user.role !== "platform" && h("div", { class: "side-pill" }, [ico("cap", 46), h("span", {}, "LMS & Community")]),
    nav,
    h("div", { class: "side-foot" }, SideCard(user)),
  );
}

/** Admins see the academy's plan (owned by the platform's billing); everyone else gets Help & Support. */
function SideCard(user) {
  if (user.role === "admin") {
    const plan = currentPlan();
    if (plan) {
      return h("div", { class: "plan-card", "data-plan-card": "" }, [
        h("span", { class: "plan-crown", html: GOLD_CROWN }),
        h("div", { class: "grow" }, [
          h("div", { class: "plan-label" }, "Current Plan"),
          h("div", { class: "plan-name" }, plan.name),
          h("div", { class: "plan-valid" }, plan.validUntil ? `Valid till ${fmtLong(plan.validUntil)}` : plan.status === "TRIAL" ? "Trial" : ""),
        ]),
        h("button", { class: "plan-btn", type: "button", onclick: () => planDialog(plan) }, ["Manage Plan", ico("arrow-right", 24)]),
      ]);
    }
  }
  if (user.role === "platform") return null;
  return h("button", { class: "help-card", type: "button", onclick: openHelp, "data-help-card": "" }, [
    ico("headset", 30),
    h("span", { class: "grow" }, [h("span", { class: "help-title" }, "Help & Support"), h("span", { class: "help-sub" }, "Need assistance?")]),
  ]);
}

// Gold crown on the plan card (as in the design).
const GOLD_CROWN = `<svg viewBox="0 0 44 32" width="44" height="32" aria-hidden="true"><defs><linearGradient id="gc-g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE45C"/><stop offset=".55" stop-color="#FFC21A"/><stop offset="1" stop-color="#F29A00"/></linearGradient></defs>
  <path d="M4 8.5 13.5 16 22 4l8.5 12L40 8.5 36.4 26H7.6Z" fill="url(#gc-g)"/><rect x="7" y="27" width="30" height="4" rx="2" fill="#F5A800"/>
  <circle cx="4" cy="7.5" r="3" fill="#FFD43B"/><circle cx="22" cy="3.5" r="3" fill="#FFD43B"/><circle cx="40" cy="7.5" r="3" fill="#FFD43B"/>
  <path d="M10 22h24" stroke="#FFF3B0" stroke-opacity=".7" stroke-width="1.6" stroke-linecap="round"/></svg>`;

const fmtLong = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function planDialog(plan) {
  const row = (k, v) => v != null && v !== "" && h("div", { class: "row-between small", style: "padding:8px 0;border-bottom:1px solid var(--c-border)" }, [h("span", { class: "muted" }, k), h("strong", {}, String(v))]);
  openModal({
    title: "Billing & Usage", size: "sm",
    content: h("div", { class: "stack" }, [
      h("div", {}, [
        row("Plan", plan.name), row("Status", (plan.status || "").replace("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())),
        row("Valid till", plan.validUntil ? fmtLong(plan.validUntil) : null), row("Seats", plan.maxUsers ?? (plan.name ? "Unlimited" : null)), row("Courses", plan.maxCourses ?? (plan.name ? "Unlimited" : null)),
      ]),
      h("p", { class: "small muted" }, "Plan changes, renewals and the Subscription Wallet, AI Credits and Consumption Credits balances are managed in WorkEasy360 Billing & Usage by your organization's billing administrator."),
    ]),
    footer: (close) => [Button({ label: "Close", variant: "primary", onClick: close })],
  });
}

// ---------------------------------------------------------------- topbar
export function renderTopbar(pageMeta = {}, path = "/") {
  const user = getUser();
  const isLearner = user.role === "learner";
  const baseRole = user.baseRole || user.role;
  const views = VIEWS_BY_ROLE[baseRole] || [user.role];

  const viewSwitch = user.role === "platform" ? null : Dropdown({
    align: "left",
    items: () => [
      { group: "Switch view" },
      ...views.map((v) => ({ label: VIEW_LABEL[v], icon: VIEW_ICON[v], badge: v === user.role ? ico("check", 16) : null, onClick: () => { if (v !== user.role) { setView(v); navigate("/", { replace: true }); toast(`Switched to ${VIEW_LABEL[v]}`, { type: "info", duration: 1600 }); } } })),
    ],
    renderTrigger: ({ onClick }) => h("button", { class: ["view-pill", `view-${user.role}`], type: "button", onclick: onClick, "aria-label": `Current view: ${VIEW_LABEL[user.role]}. Switch view`, "data-view-switch": "" }, [
      ico(user.role === "admin" ? "crown-solid" : user.role === "learner" ? "book-solid" : VIEW_ICON[user.role], 30), h("span", { class: "view-pill-label" }, VIEW_LABEL[user.role]), ico("chevron-down", 24),
    ]),
  });

  const orgSwitch = isLearner || user.role === "platform" ? null : Dropdown({
    align: "left",
    items: () => [{ group: "Organization" }, { label: orgName(), icon: "building", badge: ico("check", 16), onClick: () => {} }, "sep", { label: "Your account belongs to one organization.", disabled: true }],
    renderTrigger: ({ onClick }) => h("button", { class: "org-pill", type: "button", onclick: onClick, "aria-label": `Organization: ${orgName()}`, "data-org-switch": "" }, [
      ico("office", 32), h("span", { class: "org-pill-label truncate" }, orgName()), ico("chevron-down", 24),
    ]),
  });

  const bellCount = unreadCount(user.id);
  const bell = h("button", { class: "top-icon", type: "button", "aria-label": `Notifications${bellCount ? `, ${bellCount} unread` : ""}`, onclick: () => openNotifications() }, [ico("bell", 36), bellCount ? h("span", { class: "notif-dot" }) : null]);
  const ai = user.role === "platform" ? null : h("button", { class: "ai-pill", type: "button", "aria-expanded": "false", "aria-controls": "agent-panel", "data-ai-assistant": "", onclick: () => openAgent() }, [ico("sparkle-solid", 30), h("span", { class: "ai-pill-label" }, "AI Assistant")]);
  const help = isLearner ? null : h("button", { class: "top-icon", type: "button", "aria-label": "Help & Support", onclick: openHelp, "data-help": "" }, ico("help", 36));

  const isDemoUser = DEMO_ENABLED && Object.values(DEMO_USER_BY_ROLE).includes(user.id);
  const userMenu = Dropdown({
    align: "right", items: () => [
      ...(isDemoUser ? [
        { group: "Demo account" },
        ...["learner", "instructor", "admin"].map((r) => ({ label: `Sign in as demo ${ROLE_LABEL[r].toLowerCase()}`, icon: baseRole === r ? "check" : "user", onClick: () => { if (r !== baseRole) { login(DEMO_USER_BY_ROLE[r]); navigate("/", { replace: true }); } } })),
        "sep",
        { label: "Reset demo data", icon: "refresh", onClick: async () => { if (await confirmDialog({ title: "Reset demo data?", message: "This restores all courses, progress, posts and guides to their original state.", confirmLabel: "Reset", danger: true })) { resetAll(); logout(); location.hash = "#/login"; location.reload(); } } },
      ] : hasWorkeasy360Session() ? [
        // A WorkEasy360 sign-in has no WorkEasyLMS password: it is managed in WorkEasy360.
      ] : [
        { label: "Change password", icon: "shield", onClick: () => changePasswordDialog() },
        "sep",
      ]),
      { label: "Help & Support", icon: "headset", onClick: openHelp },
      // "Sign out" ends the LMS session only; the second item also signs out of WorkEasy360 (its own page).
      { label: "Sign out", icon: "logout", onClick: async () => { guideEngine.close(); try { await signOut(); navigate("/login"); } catch (err) { toast(err.message, { type: "error" }); } } },
      ...(hasWorkeasy360Session() && ssoConfig()?.workeasy360SignOut ? [
        { label: "Sign out of LMS and WorkEasy360", icon: "logout", onClick: async () => { guideEngine.close(); try { if (!(await signOut({ workeasy360: true }))) navigate("/login"); } catch (err) { toast(err.message, { type: "error" }); } } },
      ] : []),
    ],
    renderTrigger: ({ onClick }) => h("button", { class: "user-btn", type: "button", onclick: onClick, "aria-label": `Account menu for ${user.name}` }, [
      h("span", { class: "user-avatar", style: avatarBg(user), "aria-hidden": "true" }, initials(user.name)),
      h("span", { class: "user-name" }, [h("span", { class: "user-full" }, user.name), h("span", { class: "user-role" }, ROLE_LABEL[baseRole])]),
      ico("chevron-down", 24),
    ]),
  });

  $("topbar").classList.toggle("is-learner", isLearner); // the learner bar has its own layout (search field, no help or divider)
  mount($("topbar"),
    h("button", { class: "top-icon menu-toggle", type: "button", "aria-label": "Open navigation", onclick: () => document.body.classList.add("nav-open") }, ico("menu", 24)),
    orgSwitch, viewSwitch,
    isLearner ? SearchBox(user, { inline: true }) : h("span", { class: "grow" }),
    isLearner && h("span", { class: "top-gap" }),
    !isLearner && SearchBox(user, { inline: false }),
    ai, bell, help,
    !isLearner && h("span", { class: "top-divider", "aria-hidden": "true" }),
    userMenu,
  );
}

function SearchBox(user, { inline }) {
  const input = h("input", { class: "input", type: "search", placeholder: "Search courses, lessons, or topics...", "aria-label": "Search", role: "combobox", "aria-expanded": "false", "aria-controls": "search-results", autocomplete: "off" });
  const wrap = h("div", { class: ["topbar-search", inline ? "is-inline" : "is-pop"] }, [ico("search", 22), input]);
  let panel = null, hits = [], idx = -1;
  const close = () => { panel?.remove(); panel = null; input.setAttribute("aria-expanded", "false"); idx = -1; };
  const go = (hit) => { close(); input.value = ""; collapse(); navigate(hit.href); };
  const paint = () => hits.forEach((el, i) => el.setAttribute("aria-selected", String(i === idx)));
  const run = debounce(() => {
    const groups = search(input.value, user);
    close();
    if (input.value.trim().length < 2) return;
    hits = [];
    panel = h("div", { class: "search-results", id: "search-results", role: "listbox" },
      groups.length
        ? groups.flatMap((g) => [h("div", { class: "search-group" }, g.label), ...g.items.map((it) => {
          const el = h("a", { class: "search-hit", role: "option", href: "#" + it.href, "aria-selected": "false", onclick: (e) => { e.preventDefault(); go(it); } }, [h("span", { class: "icon-tile", style: "width:32px;height:32px;border-radius:9px" }, ico(it.icon, 16)), h("span", { class: "grow truncate" }, [h("span", { class: "strong", style: "display:block" }, it.title), h("span", { class: "xs muted" }, it.subtitle || "")])]);
          el._hit = it; hits.push(el); return el;
        })])
        : h("div", { class: "state", style: "padding:24px" }, [h("p", {}, `No results for “${input.value}”`)]));
    wrap.appendChild(panel);
    input.setAttribute("aria-expanded", "true");
  }, 120);
  input.addEventListener("input", run);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { close(); input.blur(); collapse(); }
    else if (e.key === "ArrowDown" && hits.length) { e.preventDefault(); idx = (idx + 1) % hits.length; paint(); hits[idx].scrollIntoView({ block: "nearest" }); }
    else if (e.key === "ArrowUp" && hits.length) { e.preventDefault(); idx = (idx - 1 + hits.length) % hits.length; paint(); }
    else if (e.key === "Enter" && (hits[idx] || hits[0])) { e.preventDefault(); go((hits[idx] || hits[0])._hit); }
  });
  // Admin/instructor topbar: a search icon that opens the field.
  const collapse = () => { if (!inline) wrap.classList.remove("is-open"); };
  if (!inline) {
    const btn = h("button", { class: "top-icon search-toggle", type: "button", "aria-label": "Search", onclick: () => { wrap.classList.add("is-open"); input.focus(); } }, ico("search", 36));
    wrap.prepend(btn);
  }
  document.addEventListener("mousedown", (e) => { if (!wrap.contains(e.target)) { close(); if (!input.value) collapse(); } });
  document.addEventListener("keydown", (e) => { if (e.key === "/" && !/input|textarea|select/i.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable && wrap.isConnected) { e.preventDefault(); wrap.classList.add("is-open"); input.focus(); } });
  return wrap;
}

// ---------------------------------------------------------------- learner bottom tabs (mobile)
function renderTabbar(path) {
  const user = getUser();
  let bar = $("tabbar");
  if (user.role !== "learner") { bar?.remove(); document.body.classList.remove("has-tabbar"); return; }
  if (!bar) { bar = h("nav", { class: "tabbar", id: "tabbar", "aria-label": "Learner" }); document.querySelector(".app-main").appendChild(bar); }
  document.body.classList.add("has-tabbar");
  const { top } = activeNav(path, currentRoute().query || {}, "learner");
  const current = path.startsWith("/catalog") || path.startsWith("/explore") || path.startsWith("/learn") ? "/my-learning" : top?.path;
  mount(bar, ...learnerTabs.map((t) => h("a", { class: ["tab-item", current === t.path && "is-active"], href: "#" + t.path, "aria-current": current === t.path ? "page" : undefined }, [ico(t.icon, 22), h("span", {}, t.label)])));
}

// ---------------------------------------------------------------- help & support (spec §11.1)
export function openHelp() {
  const user = getUser();
  const path = currentRoute().path;
  const ctxG = contextGuide(path, user.role);
  const list = guidesForRole(user.role).sort((a, b) => (b.id === ctxG?.id) - (a.id === ctxG?.id));
  const support = settings()?.supportEmail;
  const subject = encodeURIComponent(`WorkEasy360 LMS support · ${orgName()}`);
  const bodyText = encodeURIComponent(`Product: WorkEasy360 LMS & Community\nOrganization: ${orgName()}\nView: ${VIEW_LABEL[user.role]}\nScreen: ${path}\n\nDescribe the problem:\n`);
  openDrawer({
    title: "Help & Support",
    content: () => h("div", { class: "stack", "data-help-panel": "" }, [
      h("section", { class: "stack-sm" }, [
        h("h3", {}, "Guides"),
        list.length ? h("div", { class: "stack-sm" }, list.map((g) => {
          const p = guideEngine.progressFor(g.id);
          return h("button", { class: "help-row", type: "button", onclick: (e) => { e.currentTarget.closest(".scrim")?.remove(); guideEngine.open(g.id, { source: "help-menu" }); } }, [
            h("span", { class: "icon-tile", style: "width:36px;height:36px" }, ico("help", 18)),
            h("span", { class: "grow" }, [h("span", { class: "strong small", style: "display:block" }, g.title), h("span", { class: "xs muted" }, `${g.steps.length} steps · ~${g.estimatedMinutes} min`)]),
            p?.status === "completed" ? Badge("Done", "success") : g.id === ctxG?.id ? Badge("Suggested", "primary") : null,
          ]);
        })) : h("p", { class: "small muted" }, "No guides for this view yet."),
      ]),
      h("section", { class: "stack-sm" }, [
        h("h3", {}, "Question about a course or lesson?"),
        h("p", { class: "small muted" }, "Course, content and assessment questions go to your instructor or academy team in Community, so the answer stays with the lesson."),
        Button({ label: "Ask in Community", icon: "chats", href: "/community", onClick: (e) => e.currentTarget.closest(".scrim")?.remove() }),
      ]),
      h("section", { class: "stack-sm" }, [
        h("h3", {}, "Software, account or subscription issue?"),
        h("p", { class: "small muted" }, "Contact WorkEasy360 platform support. The message includes the product, organization and screen; it never attaches learner records unless you add them yourself."),
        support ? Button({ label: `Email ${support}`, icon: "mail", href: null, attrs: { "data-help-support": "" }, onClick: () => { location.href = `mailto:${support}?subject=${subject}&body=${bodyText}`; } }) : h("p", { class: "small muted" }, "Your administrator hasn't set a support address yet (Settings → Academy profile)."),
      ]),
    ]),
  });
}

function changePasswordDialog() {
  const current = Input({ type: "password", autocomplete: "current-password", placeholder: "Current password", "data-pw-current": "" });
  const next = Input({ type: "password", autocomplete: "new-password", placeholder: "At least 8 characters, letters and numbers", "data-pw-new": "" });
  const confirm = Input({ type: "password", autocomplete: "new-password", placeholder: "Repeat the new password", "data-pw-confirm": "" });
  const err = h("div", { class: "hint", role: "alert", style: "color:var(--c-danger)", hidden: true, "data-pw-error": "" });
  openModal({
    title: "Change password", size: "sm",
    content: h("div", { class: "stack" }, [Field({ label: "Current password", control: current }), Field({ label: "New password", hint: "At least 8 characters with a letter and a number.", control: next }), Field({ label: "Confirm new password", control: confirm }), err]),
    footer: (close) => [Button({ label: "Cancel", onClick: close }), Button({ label: "Change password", variant: "primary", attrs: { "data-pw-submit": "" }, onClick: async (e) => {
      const fail = (m) => { err.textContent = m; err.hidden = false; };
      err.hidden = true;
      if (next.value.length < 8 || !/[A-Za-z]/.test(next.value) || !/\d/.test(next.value)) return fail("Use a password of at least 8 characters with at least one letter and one number.");
      if (next.value !== confirm.value) return fail("The two passwords don't match.");
      const btn = e.currentTarget; btn.disabled = true;
      try { await api.changePassword(current.value, next.value); close(); toast("Password changed"); }
      catch (ex) { fail(ex.message || "Could not change the password."); btn.disabled = false; }
    } })],
  });
}

function openNotifications() {
  const user = getUser();
  const items = notificationsFor(user.id);
  openDrawer({
    title: "Notifications",
    content: () => items.length
      ? h("div", { class: "stack-sm" }, [
        ...items.map((n) => h("a", { class: "card card-pad-sm card-link", href: "#" + n.href, style: "display:flex;gap:12px;" + (n.read ? "" : "border-color:var(--c-primary);background:var(--c-primary-soft)"), onclick: (e) => { e.currentTarget.closest(".scrim")?.remove(); } }, [
          h("span", { class: "icon-tile" }, ico({ due: "clock", reply: "message", achievement: "award", submission: "upload", expiry: "shield", insight: "chart", review: "clipboard", enrolment: "book" }[n.kind] || "bell", 18)),
          h("div", { class: "grow" }, [h("div", { class: "strong small" }, n.title), h("div", { class: "small muted" }, n.body), h("div", { class: "xs muted", style: "margin-top:4px" }, timeAgo(n.at))]),
        ])),
        Button({ label: "Mark all as read", variant: "ghost", size: "sm", onClick: () => { markRead(user.id); toast("All caught up", { type: "info" }); refreshChrome(); } }),
      ])
      : EmptyState({ icon: "bell", title: "You're all caught up", description: "New notifications will show up here." }),
  });
}

let chromePath = "/", chromeMeta = {};
export function refreshChrome() { renderSidebar(chromePath); renderTopbar(chromeMeta, chromePath); renderTabbar(chromePath); }

export function setPage(page, path) {
  chromePath = path; chromeMeta = page;
  renderSidebar(path);
  renderTopbar(page, path);
  renderTabbar(path);
  document.title = `${page.title ? page.title + " · " : ""}WorkEasy360 LMS`;
  const main = $("main");
  main.classList.toggle("bleed", !!page.bleed);
  mount(main, h("div", { class: ["page-inner", page.wide && "is-wide", page.innerClass] }, page.el));
  main.scrollTop = 0;
  document.body.classList.remove("nav-open");
  // Navigating away closes any open modal or drawer: a dialog from the previous page must never sit on top of the next one.
  $("overlay-root")?.querySelectorAll(".scrim").forEach((s) => s.remove());
  updateAgent(path);
  const target = main.querySelector("#page-title, h1") || main;
  target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}

export function initShell() {
  $("sidebar-scrim").addEventListener("click", () => document.body.classList.remove("nav-open"));
  document.addEventListener("keydown", (e) => e.key === "Escape" && document.body.classList.remove("nav-open"));
  bus.on("data:notifications", () => getUser() && refreshChrome());
  bus.on("data:plan", () => getUser() && renderSidebar(chromePath));
  bus.on("data:settings", () => getUser() && $("frame") && !$("frame").hidden && refreshChrome());
  initAgent($("app"));
  // Desktop fit: scale the app frame to the 1672 × 941 design (see lib/zoom.js), now and whenever the window changes.
  applyZoom($("frame"));
  addEventListener("resize", () => applyZoom($("frame")));
}


