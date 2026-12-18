export const MAX_ATTEMPTS = 3;
export const ACTIVE_ATTEMPT_MS = 60 * 60 * 1000;

const LIMITED_COURSES = new Set(["fundamentos-de-programacion", "calculo-diferencial-integral-ma1054", "estancia-investigacion-ma3014", "estancia-laboral-tc3076"]);

export function hasAttemptLimit(courseId) { return LIMITED_COURSES.has(courseId); }

export function attemptExpired(session, now = Date.now()) {
  const started = Date.parse(session.created_at);
  return session.status === "active" && (!Number.isFinite(started) || now - started >= ACTIVE_ATTEMPT_MS);
}

export function attemptStatus(submissions, sessions, student, now = Date.now()) {
  if (!hasAttemptLimit(student.course_id)) return null;
  const studentId = String(student.student_id || "").trim().toUpperCase();
  const matching = new Set(submissions.filter((item) =>
    String(item.student_id || "").trim().toUpperCase() === studentId &&
    item.course_id === student.course_id && item.assignment_id === student.assignment_id &&
    item.teacher_id === student.teacher_id).map((item) => item.submission_id));
  let completed = 0, active = 0;
  for (const session of sessions) {
    if (!matching.has(session.submission_id)) continue;
    if (session.status === "completed") completed++;
    else if (session.status === "active" && !attemptExpired(session, now)) active++;
  }
  return { limit: MAX_ATTEMPTS, completed, active, remaining: Math.max(0, MAX_ATTEMPTS - completed - active) };
}
