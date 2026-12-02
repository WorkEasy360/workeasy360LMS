// Thin fetch wrapper around the Java/Spring Boot backend (backend/). One place for base URL, auth header,
// and error shape — nothing else in the app should call fetch() directly against /api.
//
// Errors thrown here always have {status, message} so call sites can render a real error state
// ("Unable to save course [Retry]") instead of failing silently, per the app's error-handling contract.
// Deployments on another host set `window.WE360_API_BASE` in index.html before src/app.js loads.
export const API_BASE = (typeof window !== "undefined" && window.WE360_API_BASE) || "http://localhost:8080/api";

const TOKEN_KEY = "we360.v3.token";
// A WorkEasy360 sign-in leaves no token in the browser: the session lives on the server behind an httpOnly cookie that
// script cannot read. This marker only records "this tab's session is a WorkEasy360 one" (a random value per sign-in,
// so a new sign-in counts as a new session); it is not a credential and grants nothing.
const W360_SESSION_KEY = "we360.v3.w360session";

export const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
export const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };
const getW360Session = () => { try { return localStorage.getItem(W360_SESSION_KEY); } catch { return null; } };
export const hasWorkeasy360Session = () => !!getW360Session();
export const setWorkeasy360Session = (on) => {
  try { on ? localStorage.setItem(W360_SESSION_KEY, Math.random().toString(36).slice(2) + Date.now().toString(36)) : localStorage.removeItem(W360_SESSION_KEY); } catch {}
};
// Which backend session requests run under (a password sign-in's token, or a WorkEasy360 session): null = none.
export const getSessionKey = () => getToken() || (getW360Session() ? "w360:" + getW360Session() : null);

// The CSRF token the backend issues to a session (cookie-to-header). Over https only the __Host- cookie is honoured:
// a sibling subdomain can plant an unprefixed cookie, never a __Host- one.
function csrfToken() {
  if (typeof document === "undefined") return null;
  const names = location.protocol === "https:" ? ["__Host-XSRF-TOKEN"] : ["__Host-XSRF-TOKEN", "XSRF-TOKEN"];
  const jar = document.cookie.split(";").map((c) => c.trim());
  for (const name of names) {
    const c = jar.find((x) => x.startsWith(name + "="));
    if (c) return decodeURIComponent(c.slice(name.length + 1));
  }
  return null;
}
/** Headers a write needs: the bearer token of a password session, or the CSRF token of a WorkEasy360 session. */
export function authHeaders(method = "POST") {
  const token = getToken();
  if (token) return { Authorization: "Bearer " + token };
  if (!/^(GET|HEAD|OPTIONS)$/i.test(method)) { const x = csrfToken(); if (x) return { "X-XSRF-TOKEN": x }; }
  return {};
}

export class ApiError extends Error {
  constructor(status, message, code, reason) { super(message); this.status = status; this.code = code; this.reason = reason; }
}

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => (onUnauthorized = fn);
// WorkEasy360 ended this organization's or person's access (403 workeasy360_access_ended, integration guide section 7):
// the session itself stays valid, so the app shows one "access has ended" page instead of failing request by request.
export const ACCESS_ENDED = "workeasy360_access_ended";
let onAccessEnded = () => {};
export const setAccessEndedHandler = (fn) => (onAccessEnded = fn);

async function request(path, { method = "GET", body, form, headers = {}, keepalive = false } = {}) {
  const session = getSessionKey();
  // credentials: a WorkEasy360 session is the httpOnly cookie, which the browser sends only when asked to (the API is
  // another origin in local development). keepalive: lets a final progress save outlive page unload.
  const opts = { method, headers: { ...headers, ...authHeaders(method) }, keepalive, credentials: "include" };
  if (form) opts.body = form; // browser sets multipart boundary
  else if (body !== undefined) { opts.headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }

  let res;
  try {
    res = await fetch(API_BASE + path, opts);
  } catch (err) {
    throw new ApiError(0, "Can't reach the server. Check that the backend is running.");
  }
  if (res.status === 401) {
    // Only the session this request was sent with can be declared expired: a request that left before sign-in
    // finished (no session, or an older one) must not end the session a newer sign-in has started since. A 401 from
    // the login/register endpoints means bad credentials, not an expired session, so it never signs anyone out.
    if (session && getSessionKey() === session && !path.startsWith("/auth/login") && !path.startsWith("/auth/register")) onUnauthorized();
    throw new ApiError(401, session ? "Your session expired. Please sign in again." : "Sign in to continue.");
  }
  if (res.status === 204) return null;
  const isJson = (res.headers.get("content-type") || "").includes("application/json");
  const payload = isJson ? await res.json().catch(() => null) : await res.text().catch(() => null);
  if (!res.ok) {
    if (res.status === 403 && payload && payload.code === ACCESS_ENDED) { try { onAccessEnded({ reason: payload.reason, message: payload.message }); } catch {} }
    throw new ApiError(res.status, (payload && payload.message) || `Request failed (${res.status}) on ${method} ${path}`, payload && payload.code, payload && payload.reason);
  }
  return payload;
}

const get = (path) => request(path);
const post = (path, body) => request(path, { method: "POST", body });
const put = (path, body) => request(path, { method: "PUT", body });
const del = (path) => request(path, { method: "DELETE" });
const clean = (p) => Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined && v !== null && v !== "")); // drop empty filters

export const api = {
  // auth
  login: (email, password) => post("/auth/login", { email, password }),
  register: (name, email, password) => post("/auth/register", { name, email, password }), // public; always creates a LEARNER
  me: () => get("/auth/me"),
  forgotPassword: (email) => post("/auth/forgot", { email }), // always 200; {sent} only says whether this server e-mails
  resetPassword: (token, password) => post("/auth/reset", { token, password }), // signs in on success
  userResetToken: (id) => post(`/users/${id}/reset-token`), // admin: one-time reset link (also e-mailed when SMTP is on)
  changePassword: (currentPassword, newPassword) => post("/auth/password", { currentPassword, newPassword }), // signed-in, proves the current password
  session: () => get("/auth/session"), // who is signed in, and how ("password" | "workeasy360"); 401 = nobody
  ssoConfig: () => get("/auth/workeasy360/config"), // public: whether "Continue with WorkEasy360" is offered, SSO-only
  logoutSession: () => post("/auth/logout"), // ends the server-side session (WorkEasy360 sign-ins); 204
  workeasy360StartUrl: ({ next, organization } = {}) => `${API_BASE}/auth/workeasy360/start?${new URLSearchParams({ ...(next && { next }), ...(organization && { organization }) })}`,
  workeasy360LogoutUrl: () => `${API_BASE}/auth/workeasy360/logout`, // then WorkEasy360's end_session_endpoint

  // users / settings
  users: (role) => get("/users" + (role ? `?role=${role}` : "")),
  createUser: (body) => post("/users", body), // admin; returns {user, temporaryPassword} (password shown once, never stored in clear)
  updateUser: (id, patch) => put(`/users/${id}`, patch), // admin: role/title/dept/status
  deleteUser: (id) => del(`/users/${id}`), // admin: permanent; refused for yourself and for instructors who still own courses
  notifications: () => get("/notifications"),
  syncTicket: () => post("/sync/ticket"), // one-time ticket for the real-time event stream

  // public commercial surface (no sign-in)
  publicPlans: () => get("/public/plans"),
  registerOrganization: (body) => post("/public/organizations", body), // {company, adminName, adminEmail, planId} → trial org + admin reset link

  // platform owner (WorkEasy360 staff only)
  platformOrgs: (q) => get("/platform/organizations" + (q ? `?q=${encodeURIComponent(q)}` : "")),
  platformOrgStatus: (id, status) => post(`/platform/organizations/${id}/status`, { status }),
  platformStats: () => get("/platform/stats"),
  platformPlans: () => get("/platform/plans"),
  platformUpsertPlan: (body) => post("/platform/plans", body),
  platformAudit: (orgId) => get("/platform/audit" + (orgId ? `?orgId=${encodeURIComponent(orgId)}` : "")),
  markNotificationRead: (id) => post(`/notifications/${id}/read`),
  markAllNotificationsRead: () => post("/notifications/read-all"),
  systemStatus: () => get("/system/status"), // admin: database, storage, AI provider, CORS — no secrets
  settings: () => get("/settings"),
  orgSubscription: () => get("/org/subscription"), // admin: this organization's LMS plan (owned by the platform's billing)
  updateSettings: (patch) => put("/settings", patch),

  // courses
  listCourses: ({ status, mine } = {}) => get(`/courses?${new URLSearchParams({ ...(status && { status }), ...(mine && { mine: "true" }) })}`),
  catalog: () => get("/courses/catalog"),
  getCourse: (id) => get(`/courses/${id}`),
  courseTrees: () => get("/courses/trees"), // every course tree in the caller's scope, one request (hydration)
  readiness: (id) => get(`/courses/${id}/readiness`),
  createCourse: (id, title) => post("/courses", { id, title }),
  updateCourse: (id, patch) => put(`/courses/${id}`, patch),
  publishCourse: (id) => post(`/courses/${id}/publish`),
  unpublishCourse: (id) => post(`/courses/${id}/unpublish`),
  archiveCourse: (id) => post(`/courses/${id}/archive`),
  restoreCourse: (id) => post(`/courses/${id}/restore`),
  assignInstructor: (id, instructorId) => post(`/courses/${id}/assign-instructor`, { instructorId }),
  deleteCourse: (id) => del(`/courses/${id}`),

  // modules
  addModule: (courseId, id, title) => post(`/courses/${courseId}/modules`, { id, title }),
  updateModule: (id, patch) => put(`/modules/${id}`, patch),
  reorderModules: (courseId, orderedIds) => put(`/courses/${courseId}/modules/reorder`, { orderedIds }),
  deleteModule: (id) => del(`/modules/${id}`),

  // lessons
  addLesson: (moduleId, id, title, type) => post(`/modules/${moduleId}/lessons`, { id, title, type }),
  updateLesson: (id, patch) => put(`/lessons/${id}`, patch),
  moveLesson: (id, toModuleId, toIndex) => post(`/lessons/${id}/move`, { toModuleId, toIndex }),
  duplicateLesson: (id) => post(`/lessons/${id}/duplicate`),
  deleteLesson: (id) => del(`/lessons/${id}`),

  // video
  uploadVideo: (form) => request("/videos", { method: "POST", form }),
  addExternalVideo: (courseId, body) => post(`/videos/external?courseId=${encodeURIComponent(courseId)}`, body),
  getVideo: (id) => get(`/videos/${id}`),
  updateVideo: (id, patch) => put(`/videos/${id}`, patch),
  deleteVideo: (id) => del(`/videos/${id}`),
  // A password session passes its token in the URL (a <video> cannot send headers); a WorkEasy360 session needs nothing:
  // the browser sends its cookie.
  videoStreamUrl: (id) => `${API_BASE}/videos/${id}/stream` + (getToken() ? `?access_token=${encodeURIComponent(getToken())}` : ""),

  // enrollment / progress
  enroll: (courseId, dueAt) => post(`/courses/${courseId}/enroll`, { dueAt }),
  myEnrollments: () => get("/me/courses"),
  courseLearners: (courseId) => get(`/courses/${courseId}/learners`),
  removeLearner: (courseId, userId) => del(`/courses/${courseId}/learners/${userId}`),
  assignLearner: (courseId, userId, dueAt) => post(`/courses/${courseId}/learners/${userId}`, { dueAt }), // instructor/admin enrols a learner

  // course access + purchases (entitlement is decided server-side; the mock outcome endpoint only exists with the mock provider)
  courseAccess: (courseId) => get(`/courses/${courseId}/access`),
  paymentsStatus: () => get("/payments/status"),
  createOrder: (courseId) => post("/orders", { courseId }),
  myOrders: () => get("/orders"),
  allOrders: () => get("/orders?all=true"),
  getOrder: (id) => get(`/orders/${id}`),
  cancelOrder: (id) => post(`/orders/${id}/cancel`),
  mockOrderOutcome: (id, outcome) => post(`/orders/${id}/mock-outcome`, { outcome }),
  courseProgress: (courseId, userId) => get(`/courses/${courseId}/progress` + (userId ? `?userId=${userId}` : "")),
  progressDetail: (courseId) => get(`/courses/${courseId}/progress/detail`),
  updateLessonProgress: (lessonId, patch, { keepalive = false } = {}) => request(`/lessons/${lessonId}/progress`, { method: "POST", body: patch, keepalive }),

  // certificates
  certificates: (all) => get("/certificates" + (all ? "?all=true" : "")),
  verifyCertificate: (number) => get(`/certificates/verify/${encodeURIComponent(number)}`),
  revokeCertificate: (id, reason) => post(`/certificates/${id}/revoke`, { reason }), // admin; reason is audited
  renewCertificate: (id) => post(`/certificates/${id}/renew`),

  // quizzes
  submitQuizAttempt: (lessonId, body) => post(`/lessons/${lessonId}/quiz-attempts`, body),
  quizAttempts: (lessonId) => get(`/lessons/${lessonId}/quiz-attempts`),

  // assignments
  submitAssignment: (lessonId, body) => post(`/lessons/${lessonId}/submissions`, { body }),
  mySubmission: (lessonId) => get(`/lessons/${lessonId}/submissions/me`),
  pendingSubmissions: (courseId) => get(`/courses/${courseId}/submissions`),
  reviewSubmission: (id, feedback) => post(`/submissions/${id}/review`, { feedback }),

  // community
  posts: ({ groupId, courseId, lessonId, kind } = {}) => get(`/community/posts?${new URLSearchParams({ ...(groupId && { groupId }), ...(courseId && { courseId }), ...(lessonId && { lessonId }), ...(kind && { kind }) })}`),
  createPost: (body) => post("/community/posts", body),
  addComment: (postId, id, body, parentId) => post(`/community/posts/${postId}/comments`, { id, body, parentId }),
  reactToPost: (postId, type) => post(`/community/posts/${postId}/reactions`, { type }),
  reactToComment: (commentId, postId, type) => post(`/community/comments/${commentId}/reactions?postId=${postId}`, { type }),
  togglePinPost: (postId) => post(`/community/posts/${postId}/pin`),
  groups: () => get("/community/groups"),
  toggleGroupMembership: (groupId) => post(`/community/groups/${groupId}/toggle-membership`),
  createGroup: (body) => post("/community/groups", body), // admin: {name, description}
  markAnswered: (postId) => post(`/community/posts/${postId}/answered`), // author or staff; toggles
  closePost: (postId) => post(`/community/posts/${postId}/close`), // staff; toggles
  reportPost: (postId, reason) => post(`/community/posts/${postId}/report`, { reason }),
  communityReports: () => get("/community/reports"), // staff: open reports, one row per post
  dismissReports: (postId) => post(`/community/posts/${postId}/reports/dismiss`),
  returnCourse: (id, feedback) => post(`/courses/${id}/return`, { feedback }), // admin review: back to draft with feedback

  // skills library + mappings + learner standing + learning paths
  skills: (includeInactive) => get("/skills" + (includeInactive ? "?includeInactive=true" : "")),
  createSkill: (body) => post("/skills", body),
  updateSkill: (id, body) => put(`/skills/${id}`, body),
  deactivateSkill: (id) => post(`/skills/${id}/deactivate`),
  activateSkill: (id) => post(`/skills/${id}/activate`),
  skillCategories: () => get("/skills/categories"),
  createSkillCategory: (body) => post("/skills/categories", body),
  courseSkills: (courseId) => get(`/courses/${courseId}/skills`),
  setCourseSkills: (courseId, list) => put(`/courses/${courseId}/skills`, list),
  lessonSkills: (lessonId) => get(`/lessons/${lessonId}/skills`),
  setLessonSkills: (lessonId, list) => put(`/lessons/${lessonId}/skills`, list),
  mySkills: () => get("/me/skills"),
  recalculateMySkills: () => post("/me/skills/recalculate"),
  userSkills: (userId) => get(`/users/${userId}/skills`),
  learningPaths: () => get("/learning-paths"),

  // analytics (read-only; scope + authorisation decided server-side)
  analyticsOverview: (p = {}) => get(`/analytics/overview?${new URLSearchParams(clean(p))}`),
  analyticsCourses: (p = {}) => get(`/analytics/courses?${new URLSearchParams(clean(p))}`),
  analyticsCourse: (courseId, p = {}) => get(`/analytics/courses/${courseId}?${new URLSearchParams(clean(p))}`),
  analyticsLearners: (p = {}) => get(`/analytics/learners?${new URLSearchParams(clean(p))}`),
  analyticsLearner: (userId, p = {}) => get(`/analytics/learners/${userId}?${new URLSearchParams(clean(p))}`),
  analyticsSkills: (p = {}) => get(`/analytics/skills?${new URLSearchParams(clean(p))}`),
  analyticsActivity: (p = {}) => get(`/analytics/activity?${new URLSearchParams(clean(p))}`),
  analyticsHealth: (p = {}) => get(`/analytics/health?${new URLSearchParams(clean(p))}`),
  myProgress: () => get("/analytics/me"),
  analyticsGuides: () => get("/analytics/guides"),
  analyticsCoach: () => get("/analytics/coach"), // admin: privacy-safe coach / recommendation / AI adoption counts

  // AI course builder / quiz generator (drafts only; never publishes)
  aiStatus: () => get("/ai/status"),
  aiGenerateCourse: (body) => post("/ai/course/generate", body),
  aiGenerateQuiz: (body) => post("/ai/quiz/generate", body),
  aiGenerations: () => get("/ai/generations"),
  aiGeneration: (id) => get(`/ai/generations/${id}`),
  aiApply: (id, body) => post(`/ai/generations/${id}/apply`, body),

  // learning coach / recommendations / learning plans (learner-private; ownership enforced server-side)
  coachContext: (lessonId) => get("/coach/context" + (lessonId ? `?lessonId=${encodeURIComponent(lessonId)}` : "")),
  coachMessage: (body) => post("/coach/message", body),
  coachConversations: () => get("/coach/conversations"),
  coachConversation: (id) => get(`/coach/conversations/${id}`),
  coachOperation: (messageId, index) => post(`/coach/messages/${encodeURIComponent(messageId)}/operations/${index}`), // runs a task the agent proposed, once the person confirms
  recommendations: () => get("/recommendations"),
  recommendationFeedback: (id, value) => post(`/recommendations/${id}/feedback`, { value }),
  recommendationDismiss: (id) => post(`/recommendations/${id}/dismiss`),
  learningPlans: () => get("/learning-plans"),
  createLearningPlan: (body) => post("/learning-plans", body),
  learningPlan: (id) => get(`/learning-plans/${id}`),
  learningPlanAction: (id, action) => post(`/learning-plans/${id}/${action}`),
  learningPlanItemDone: (id, itemId) => post(`/learning-plans/${id}/items/${itemId}/done`),

  // guides
  guideProgress: () => get("/guides/progress"),
  updateGuideProgress: (guideId, body) => put(`/guides/${guideId}/progress`, body),
  logGuideEvent: (guideId, body) => post(`/guides/${guideId}/analytics`, body),
};
