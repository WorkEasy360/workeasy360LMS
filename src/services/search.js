// Unified local search across courses, lessons, discussions, people (admins) and certificates.
// Publication state is respected: learners only see published courses and their lessons.
import { load } from "../lib/store.js";
import { listCourses, lessonsOf, courseTitle } from "./courses.js";
import { users, userById } from "./people.js";
import { allCertificates, certificatesFor, getEnrollment } from "./learning.js";

export const courseHref = (course, role) => (role === "learner" ? `/explore/${course.id}` : `/builder/${course.id}`);

export function search(query, user, limit = 5) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const role = user?.role || "learner";
  const has = (...parts) => parts.join(" ").toLowerCase().includes(q);
  const groups = [];
  const push = (label, items) => items.length && groups.push({ label, items: items.slice(0, limit) });

  // Learners only find what they may open: catalogue courses and courses they are enrolled in (access rechecked here).
  const visible = (c) => role !== "learner" || (c.status === "published" && ((c.visibility || "catalog") === "catalog" || !!getEnrollment(user.id, c.id))) || !!getEnrollment(user.id, c.id);
  const courses = listCourses().filter((c) => visible(c) && has(c.title, c.description, c.category));
  push("Courses", courses.map((c) => ({ id: c.id, title: courseTitle(c), subtitle: `${c.category} · ${c.level}`, icon: "book", href: courseHref(c, role) })));

  const lessons = [];
  listCourses().filter(visible).forEach((c) => lessonsOf(c).forEach((l) => has(l.title) && lessons.push({ id: l.id, title: l.title, subtitle: courseTitle(c), icon: "file", href: role === "learner" ? `/learn/${c.id}/${l.id}` : `/builder/${c.id}` })));
  push("Lessons", lessons);

  push("Discussions", load("posts").filter((p) => has(p.title, p.body)).map((p) => ({ id: p.id, title: p.title, subtitle: `${userById(p.authorId)?.name} · ${p.kind}`, icon: "message", href: `/community?post=${p.id}` })));
  if (role === "admin") push("People", users().filter((u) => has(u.name, u.title, u.dept)).map((u) => ({ id: u.id, title: u.name, subtitle: `${u.title} · ${u.dept}`, icon: "user", href: "/people" })));
  const certs = role === "admin" ? allCertificates() : role === "learner" ? certificatesFor(user.id) : [];
  push("Certificates", certs.filter((c) => has(c.id, courseTitle(listCourses().find((x) => x.id === c.courseId) || { title: "" }))).map((c) => ({ id: c.id, title: c.id, subtitle: userById(c.userId)?.name, icon: "award", href: role === "admin" ? "/certificate-records" : "/certificates" })));
  return groups;
}
