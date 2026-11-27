// Persisted collections (localStorage) with a clean seam for a future backend.
// load(key) returns the live in-memory object; call save(key) after mutating it.
import { bus } from "./events.js";
import { makeSeed } from "./mockData.js";
import { api, setToken, getToken, setUnauthorizedHandler } from "../services/api.js";

const PREFIX = "we360.v3.";
const cache = {};
let seedCache;

function seed() {
  return (seedCache ||= makeSeed());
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
  bus.emit("session");
}

export const DEMO_USER_BY_ROLE = { learner: "u-maya", instructor: "u-daniel", admin: "u-priya" };
export const DEMO_EMAIL_BY_ROLE = { learner: "maya@workeasy360.dev", instructor: "daniel@workeasy360.dev", admin: "admin@workeasy360.dev" };
export const DEMO_PASSWORD = "password123";
// Demo tooling (one-click demo workspaces on the sign-in page, the `?as=<role>` shortcut, "View as") exists for the
// automated test suites and for explicit demos ONLY. It activates when the test runner's query parameters are present
// (`?as=` / `?selftest=`, which hash navigation preserves for the whole session) or when a page sets
// `window.WE360_DEMO = true`. Plain browsing — any environment, localhost included — is real-accounts only.
export const DEMO_ENABLED = typeof window === "undefined"
  ? false
  : window.WE360_DEMO ?? (!window.WE360_API_BASE && /(^|[?&])(as|selftest)=/.test(window.location.search));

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
  registerSession(token, user);
  return user;
}

/** Stores a backend session (token + user) — used by sign-in and by self-registration. */
export function registerSession(token, user) {
  ++loginSeq;
  setToken(token);
  // Any account can sign in, not only the seeded demo people: make sure the directory cache knows this user.
  const people = load("users"), i = people.findIndex((u) => u.id === user.id), cur = i >= 0 ? people[i] : { joinedAt: Date.now(), base: {}, targets: {} };
  const row = { ...cur, id: user.id, name: user.name, email: user.email ?? cur.email ?? "", role: String(user.role).toLowerCase(), title: user.title ?? cur.title ?? "", dept: user.dept ?? cur.dept ?? "", hue: user.hue ?? cur.hue ?? 250, streak: user.streak ?? cur.streak ?? 0 };
  if (i >= 0) people[i] = row; else people.push(row);
  persist("users");
  login(user.id);
  return user;
}

export const isBackendOnline = () => !!getToken();

// An expired or revoked token: end the session cleanly and return to sign-in, instead of leaving the person on a
// page where every save quietly fails. api.js only calls this for a 401 on the token that is still current, and
// never for /auth/login itself (a wrong password during re-login must not end the session in use).
setUnauthorizedHandler(() => {
  setToken(null);
  if (getUser()) { logout(); location.hash = "#/login"; }
});
