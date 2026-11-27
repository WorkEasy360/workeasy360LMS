// One set of reporting definitions for Home, People, course pages and Reports (development note §8.2):
// - new enrolments are counted by enrolment date, completions by completion date, certificates by issue date;
// - completion rate = completed enrolments in a labelled enrolment cohort / all enrolments in that cohort,
//   and there is NO rate (null) when the cohort is empty — never 0% or 100%;
// - every figure says which date it is based on.
import { load } from "../lib/store.js";
import { listCourses, lessonsOf, getCourse } from "./courses.js";
import { courseProgress, allCertificates } from "./learning.js";
import { users } from "./people.js";

const DAY = 86400000;
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

export const PERIODS = [
  { id: "month", label: "This Month" },
  { id: "last-month", label: "Last Month" },
  { id: "30d", label: "Last 30 Days" },
  { id: "90d", label: "Last 90 Days" },
  { id: "year", label: "This Year" },
];

/** {from, to} (to exclusive) for a period id, plus the equal-length window before it for comparisons. */
export function periodRange(id = "month", now = Date.now()) {
  const d = new Date(now);
  let from, to;
  if (id === "month") { from = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); to = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(); }
  else if (id === "last-month") { from = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(); to = new Date(d.getFullYear(), d.getMonth(), 1).getTime(); }
  else if (id === "year") { from = new Date(d.getFullYear(), 0, 1).getTime(); to = new Date(d.getFullYear() + 1, 0, 1).getTime(); }
  else { const n = id === "90d" ? 90 : 30; to = startOfDay(now) + DAY; from = to - n * DAY; }
  const len = to - from;
  const prev = id === "month" || id === "last-month"
    ? { from: new Date(new Date(from).getFullYear(), new Date(from).getMonth() - 1, 1).getTime(), to: from }
    : id === "year" ? { from: new Date(new Date(from).getFullYear() - 1, 0, 1).getTime(), to: from } : { from: from - len, to: from };
  const fmt = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return { id, from, to, prev, label: `${fmt(from)} – ${fmt(to - 1)}` };
}

const inRange = (t, r) => t != null && t >= r.from && t < r.to;
const pctChange = (now, before) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/** Completion rate of the enrolment cohort that started in range r: null when nobody enrolled. */
export function cohortCompletion(r, courseId = null) {
  const cohort = load("enrollments").filter((e) => inRange(e.startedAt, r) && (!courseId || e.courseId === courseId));
  if (!cohort.length) return { rate: null, cohort: 0, completed: 0 };
  const completed = cohort.filter((e) => e.completedAt).length;
  return { rate: Math.round((completed / cohort.length) * 100), cohort: cohort.length, completed };
}

/** Admin Home summary for a period. Each figure carries its comparison with the previous period when it can be computed. */
export function academySummary(periodId = "month") {
  const r = periodRange(periodId);
  const es = load("enrollments");
  const courses = listCourses();
  const learnerIds = new Set(users().filter((u) => u.role === "learner").map((u) => u.id));

  const coursesAt = (t) => courses.filter((c) => (c.createdAt || 0) < t).length;
  const enrolled = es.filter((e) => inRange(e.startedAt, r)).length;
  const enrolledPrev = es.filter((e) => inRange(e.startedAt, r.prev)).length;
  const active = new Set(es.filter((e) => inRange(e.lastActiveAt, r)).map((e) => e.userId)).size;
  const certs = allCertificates();
  const issued = certs.filter((c) => inRange(c.issuedAt, r)).length;
  const issuedPrev = certs.filter((c) => inRange(c.issuedAt, r.prev)).length;
  const comp = cohortCompletion(r), compPrev = cohortCompletion(r.prev);

  return {
    range: r,
    totalCourses: courses.length, coursesDelta: pctChange(coursesAt(r.to), coursesAt(r.from)),
    activeLearners: active, learners: learnerIds.size,
    enrolments: enrolled, enrolmentsDelta: pctChange(enrolled, enrolledPrev),
    completion: comp, completionDelta: comp.rate != null && compPrev.rate != null ? comp.rate - compPrev.rate : null,
    certificates: issued, certificatesDelta: pctChange(issued, issuedPrev),
    byStatus: ["published", "draft", "in_review", "archived"].map((s) => ({ status: s, count: courses.filter((c) => c.status === s).length })),
  };
}

/** Day-by-day completion rate of the period's enrolment cohort (null on days before anyone in it enrolled). */
export function completionTrend(periodId = "month") {
  const r = periodRange(periodId);
  const cohort = load("enrollments").filter((e) => inRange(e.startedAt, r));
  const days = Math.round((r.to - r.from) / DAY);
  const step = days > 62 ? 7 : 1;
  const out = [];
  for (let i = 0; i < days; i += step) {
    const end = r.from + (i + 1) * DAY;
    const enrolled = cohort.filter((e) => e.startedAt < end).length;
    const done = cohort.filter((e) => e.completedAt && e.completedAt < end).length;
    out.push({ t: r.from + i * DAY, value: enrolled ? Math.round((done / enrolled) * 100) : null, future: r.from + i * DAY > Date.now() });
  }
  return out;
}

/** Average progress of a course's enrolled learners; null when nobody is enrolled. */
export function courseAverage(course) {
  const es = load("enrollments").filter((e) => e.courseId === course.id);
  if (!es.length) return { learners: 0, avg: null };
  const avg = Math.round(es.reduce((n, e) => n + courseProgress(e.userId, course.id).pct, 0) / es.length);
  return { learners: es.length, avg };
}

/** Assignment submissions waiting for a reviewer, across the courses this person may review. */
export function pendingSubmissions(courseIds = null) {
  const out = [];
  load("enrollments").forEach((e) => {
    if (courseIds && !courseIds.has(e.courseId)) return;
    Object.entries(e.submissions || {}).forEach(([lessonId, s]) => {
      if (s.status !== "submitted") return;
      const course = getCourse(e.courseId);
      if (course) out.push({ enrollment: e, course, lesson: lessonsOf(course).find((l) => l.id === lessonId), submission: s });
    });
  });
  return out.sort((a, b) => (a.submission.at || 0) - (b.submission.at || 0));
}

/** Enrolments past their due date and not complete. */
export function overdueEnrolments(courseIds = null) {
  const now = Date.now();
  return load("enrollments").filter((e) => e.dueAt && e.dueAt < now && !e.completedAt && (!courseIds || courseIds.has(e.courseId)));
}
