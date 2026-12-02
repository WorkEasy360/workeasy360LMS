// Persisted collections (localStorage) with a clean seam for a future backend.
// load(key) returns the live in-memory object; call save(key) after mutating it.
import { bus } from "./events.js";
import { makeSeed } from "./mockData.js";
import { api, setToken, getToken, getSessionKey, hasWorkeasy360Session, setWorkeasy360Session, setUnauthorizedHandler } from "../services/api.js";

const PREFIX = "we360.v3.";
const cache = {};
let seedCache;

// Demo tooling (one-click demo workspaces on the sign-in page, the `?as=<role>` shortcut, "View as") exists for the
// automated test suites and for explicit demos ONLY. It activates when the test runner's query parameters are present
// (`?as=` / `?selftest=`, which hash navigation preserves for the whole session) or when a page sets
// `window.WE360_DEMO = true`. Plain browsing — any environment, localhost included — is real-accounts only.
export const DEMO_ENABLED = typeof window === "undefined"
  ? false
  : window.WE360_DEMO ?? (!window.WE360_API_BASE && /(^|[?&])(as|selftest)=/.test(window.location.search));

// The demo seed (Maya, Daniel, demo courses, enrolments, certificates, posts…) is for demo mode only. A normal visit
// starts empty and shows what the server sends; only neutral settings exist until the academy's own settings arrive.
const realSeed = () => ({
  settings: [{ maxVideoMB: 200, instructorPublish: true, orgName: "", orgLogo: null, plan: null, supportEmail: "", certExpiryDefault: 12, guidesEnabled: true, communityEnabled: true, brandHue: 250 }],
  guideProgress: {},
});

function seed() {
  return (seedCache ||= DEMO_ENABLED ? makeSeed() : realSeed());
}

export function load(key) {
  if (key in cache) return cache[key];
  let value;
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw) value = JSON.parse(raw);
  } catch {}
  if (value === undefined) {
    value = structuredClone(seed()[key] ?? []);
    cache[key] = value;
    persist(key);
  }
  cache[key] = value;
  return value;
}

function persist(key) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(cache[key]));
  } catch (err) {
    console.warn("[store] could not persist", key, err);
  }
}

export function save(key) {
  persist(key);
  bus.emit("data:" + key);
  bus.emit("data");
}

export function replace(key, value) {
  cache[key] = value;
  save(key);
}

export function resetAll() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k));
  } catch {}
  Object.keys(cache).forEach((k) => delete cache[k]);
  seedCache = null;
  try { localStorage.setItem(DATA_MODE_KEY, DEMO_ENABLED ? "demo" : "real"); } catch {}
  bus.emit("data:reset");
}

// ---- session (mock authentication) ----
const SESSION_KEY = PREFIX + "session";

// "Remember me" off: the session ends when the browser closes. Sign-in sets a browser-session cookie (no expiry, so the
// browser drops it on exit, and every tab shares it); a later start that finds the "don't remember" flag but no cookie
// signs the person out. Opening a second tab keeps the session.
const NO_REMEMBER_KEY = PREFIX + "noRemember";
const ALIVE_COOKIE = "we360_alive";
const aliveCookie = () => { try { return document.cookie.split("; ").some((c) => c === `${ALIVE_COOKIE}=1`); } catch { return false; } };
export function setRemember(on) {
  try {
    if (on) localStorage.removeItem(NO_REMEMBER_KEY);
    else { localStorage.setItem(NO_REMEMBER_KEY, "1"); document.cookie = `${ALIVE_COOKIE}=1; path=/; SameSite=Lax`; }
  } catch {}
}
try {
  if (localStorage.getItem(NO_REMEMBER_KEY) === "1" && !aliveCookie()) {
    localStorage.removeItem(SESSION_KEY); localStorage.removeItem(NO_REMEMBER_KEY);
    setToken(null);
  }
} catch {}

// ---- data cached in this browser belongs to one mode and one person ----
// Until now every browser got the demo seed on its first visit and server data was merged into it, so a real academy
// could see demo people and figures. The collections the seed fills are now tied to the data mode (demo or real) and,
// for real accounts, to the person signed in: a visit in the other mode, a sign-out, or a different person signing in
// starts again from what the server (or, in demo mode, the seed) provides. The session, token, chosen view and
// display preferences are separate keys and stay.
const DATA_MODE_KEY = PREFIX + "dataMode";
const DATA_OWNER_KEY = PREFIX + "dataOwner";
const SEEDED_KEYS = ["users", "skills", "courses", "enrollments", "certificates", "journeys", "groups", "posts", "notifications", "settings", "guideAnalytics"];
function clearCachedData(keepUser = null) {
  SEEDED_KEYS.forEach((k) => { delete cache[k]; try { localStorage.removeItem(PREFIX + k); } catch {} });
  if (keepUser) { cache.users = [keepUser]; persist("users"); }
}
try {
  const mode = DEMO_ENABLED ? "demo" : "real";
  if (localStorage.getItem(DATA_MODE_KEY) !== mode) {
    // First start in this mode (or the first since this fix): keep only the signed-in person's own row so their
    // session survives; the server fills everything else again.
    const userId = getSession()?.userId;
    let keep = null;
    if (mode === "real" && userId) { try { keep = (JSON.parse(localStorage.getItem(PREFIX + "users")) || []).find((u) => u.id === userId) || null; } catch {} }
    clearCachedData(keep);
    localStorage.setItem(DATA_MODE_KEY, mode);
    if (keep) localStorage.setItem(DATA_OWNER_KEY, keep.id); else localStorage.removeItem(DATA_OWNER_KEY);
  }
} catch {}

export function getSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY)) || null;
  } catch {
    return null;
  }
}

// ---- role-based views (spec 1.1): one account, a clear switch between the views its role allows ----
// The person's real role never changes here (the backend authorises every call from the signed JWT); the view only
// decides which workspace the UI shows. An admin can work as an instructor or learn; an instructor can learn.
export const VIEWS_BY_ROLE = { admin: ["admin", "instructor", "learner"], instructor: ["instructor", "learner"], learner: ["learner"], platform: ["platform"] };
const VIEW_KEY = PREFIX + "view";
function storedView(userId) {
  try { const v = JSON.parse(localStorage.getItem(VIEW_KEY)); return v?.userId === userId ? v.view : null; } catch { return null; }
}
export function setView(view) {
  const s = getSession();
  const u = s && load("users").find((x) => x.id === s.userId);
  if (!u || !(VIEWS_BY_ROLE[u.role] || []).includes(view)) return;
  try { localStorage.setItem(VIEW_KEY, JSON.stringify({ userId: u.id, view })); } catch {}
  bus.emit("session");
}

/** The signed-in person as the UI should see them: `role` is the active view, `baseRole` the account's real role. */
export function getUser() {
  const s = getSession();
  if (!s) return null;
  const u = load("users").find((x) => x.id === s.userId) || null;
  if (!u) return null;
  const view = storedView(u.id);
  if (!view || view === u.role || !(VIEWS_BY_ROLE[u.role] || []).includes(view)) return u;
  return { ...u, role: view, baseRole: u.role };
}

export function login(userId) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify({ userId })); } catch {}
  bus.emit("session");
}

export function logout() {
  try { localStorage.removeItem(SESSION_KEY); localStorage.removeItem(VIEW_KEY); } catch {}
  setToken(null);
  setWorkeasy360Session(false);
  // Real accounts: a shared computer must not show the next person what was cached for this one.
  if (!DEMO_ENABLED) { clearCachedData(); try { localStorage.removeItem(DATA_OWNER_KEY); } catch {} }
  bus.emit("session");
}

/**
 * Signs out of LMS. A WorkEasy360 session is ended on the server first (POST /api/auth/logout, which also leaves the
 * "signed out" marker so nothing starts a new sign-in by itself); a password session only drops its token, as before.
 * With `workeasy360: true` the browser then goes on to WorkEasy360's own sign-out.
 *
 * The server's answer matters: a session it still holds would sign the person straight back in at the next page load.
 * So the request is tried twice (a 401 means it had ended already); if it still fails, this throws and the person
 * stays signed in, and is told so.
 */
export async function signOut({ workeasy360 = false } = {}) {
  const wasW360 = hasWorkeasy360Session();
  if (wasW360) {
    for (let attempt = 1; ; attempt++) {
      try { await api.logoutSession(); break; }
      catch (err) {
        if (err.status === 401) break;
        console.warn("[auth] server sign-out failed:", err.message);
        if (attempt >= 2) throw new Error("You couldn't be signed out just now. Check your connection and try again.");
      }
    }
  }
  logout();
  if (wasW360 && workeasy360) { location.href = api.workeasy360LogoutUrl(); return true; }
  return false;
}

export const DEMO_USER_BY_ROLE = { learner: "u-maya", instructor: "u-daniel", admin: "u-priya" };
export const DEMO_EMAIL_BY_ROLE = { learner: "maya@workeasy360.dev", instructor: "daniel@workeasy360.dev", admin: "admin@workeasy360.dev" };
export const DEMO_PASSWORD = "password123";

// ---- real backend auth ----
// Signs in against the Java backend (backend/) and keeps the existing localStorage session in lock-step, using
// the SAME user id on both sides (see backend DataSeeder), so every existing getUser()-based call site keeps
// working unchanged whether or not the backend happens to be reachable — this only adds a real JWT on top.
let loginSeq = 0;
export async function loginReal(email, password) {
  const seq = ++loginSeq;
  const { token, user } = await api.login(email, password);
  // Only the most recent sign-in may apply: a slower earlier request (e.g. the demo `?as=` boot login) resolving
  // after a newer one must not clobber the newer token — every later API call would silently run as the wrong user.
  if (seq !== loginSeq) return user;
  // A WorkEasy360 session this browser may still hold is ended: one person, one session.
  if (hasWorkeasy360Session()) api.logoutSession().catch(() => {});
  registerSession(token, user);
  return user;
}

/** Stores a backend session (token + user) — used by sign-in and by self-registration. */
export function registerSession(token, user) {
  ++loginSeq;
  claimCachedData(user);
  setWorkeasy360Session(false);
  setToken(token);
  return rememberUser(user);
}

/** A WorkEasy360 session: the server holds it behind an httpOnly cookie, so nothing secret is stored here. */
export function registerWorkeasy360Session(user) {
  ++loginSeq;
  claimCachedData(user);
  setToken(null);
  setWorkeasy360Session(true);
  return rememberUser(user);
}

// Real accounts: what this browser cached belongs to whoever signed in before. A different person (possibly from
// another academy) starts from the server's data only, never mixed with theirs. Both sign-in paths (password and
// WorkEasy360) go through here.
function claimCachedData(user) {
  if (DEMO_ENABLED) return;
  let owner = null;
  try { owner = localStorage.getItem(DATA_OWNER_KEY); } catch {}
  if (owner !== String(user.id)) clearCachedData();
  try { localStorage.setItem(DATA_OWNER_KEY, String(user.id)); } catch {}
}

function rememberUser(user) {
  // Any account can sign in, not only the seeded demo people: make sure the directory cache knows this user.
  const people = load("users"), i = people.findIndex((u) => u.id === user.id), cur = i >= 0 ? people[i] : { joinedAt: Date.now(), base: {}, targets: {} };
  const row = { ...cur, id: user.id, name: user.name, email: user.email ?? cur.email ?? "", role: String(user.role).toLowerCase(), title: user.title ?? cur.title ?? "", dept: user.dept ?? cur.dept ?? "", hue: user.hue ?? cur.hue ?? 250, streak: user.streak ?? cur.streak ?? 0 };
  if (i >= 0) people[i] = row; else people.push(row);
  persist("users");
  login(user.id);
  return user;
}

export const isBackendOnline = () => !!getSessionKey();

/**
 * On a page load without a password token: does this browser hold a WorkEasy360 session (the httpOnly cookie, which
 * script cannot see)? Asks the server once, bounded, so an unreachable backend never holds the page up.
 */
export async function restoreWorkeasy360Session({ timeoutMs = 4000 } = {}) {
  if (getToken()) return null;
  const timeout = new Promise((resolve) => setTimeout(() => resolve("timeout"), timeoutMs));
  try {
    const answer = await Promise.race([api.session(), timeout]);
    if (answer === "timeout" || !answer) return null;
    if (answer.method === "workeasy360" && answer.user) {
      const known = hasWorkeasy360Session() && getUser()?.id === answer.user.id;
      if (!known) registerWorkeasy360Session(answer.user);
      return answer;
    }
  } catch (err) {
    if (err.status === 401 && hasWorkeasy360Session()) logout(); // the server ended it (expired, or signed out elsewhere)
  }
  return null;
}

// An expired or revoked token: end the session cleanly and return to sign-in, instead of leaving the person on a
// page where every save quietly fails. api.js only calls this for a 401 on the token that is still current, and
// never for /auth/login itself (a wrong password during re-login must not end the session in use).
setUnauthorizedHandler(() => {
  setToken(null);
  setWorkeasy360Session(false);
  if (getUser()) { logout(); location.hash = "#/login"; }
});
