import test from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_ATTEMPT_MS, attemptExpired, attemptStatus, hasAttemptLimit } from "../lib/attempts.js";

const student = { student_id: "A01234567", course_id: "fundamentos-de-programacion",
  assignment_id: "fundamentos-programacion-examen-conceptos-v1", teacher_id: "fundamentos-programacion-docente" };
const submissions = [
  { ...student, submission_id: "uno" },
  { ...student, student_id: "a01234567", submission_id: "dos" },
  { ...student, assignment_id: "fundamentos-programacion-propuesta-python-v1", submission_id: "otra-actividad" },
  { ...student, student_id: "OTRO", submission_id: "otro-alumno" }
];
const now = Date.parse("2026-12-08T22:00:00Z");

test("Fundamentos, Cálculo y ambas Estancias tienen tres entrevistas por actividad", () => {
  assert.equal(hasAttemptLimit(student.course_id), true);
  assert.equal(hasAttemptLimit("calculo-diferencial-integral-ma1054"), true);
  assert.equal(hasAttemptLimit("estancia-investigacion-ma3014"), true);
  assert.equal(hasAttemptLimit("estancia-laboral-tc3076"), true);
  assert.equal(hasAttemptLimit("urbanismo-ii-arc-1039"), false);
  const sessions = [
    { submission_id: "uno", status: "completed" },
    { submission_id: "dos", status: "completed" },
    { submission_id: "otra-actividad", status: "completed" },
    { submission_id: "otro-alumno", status: "completed" }
  ];
  assert.deepEqual(attemptStatus(submissions, sessions, student, now),
    { limit: 3, completed: 2, active: 0, remaining: 1 });
  sessions.push({ submission_id: "uno", status: "completed" });
  assert.equal(attemptStatus(submissions, sessions, student, now).remaining, 0);
});

test("una entrevista interrumpida no consume intento y una activa reserva lugar durante una hora", () => {
  const sessions = [
    { submission_id: "uno", status: "completed" },
    { submission_id: "dos", status: "aborted" },
    { submission_id: "dos", status: "active", created_at: new Date(now - 1000).toISOString() }
  ];
  assert.deepEqual(attemptStatus(submissions, sessions, student, now),
    { limit: 3, completed: 1, active: 1, remaining: 1 });
  sessions[2].created_at = new Date(now - ACTIVE_ATTEMPT_MS).toISOString();
  assert.equal(attemptExpired(sessions[2], now), true);
  assert.deepEqual(attemptStatus(submissions, sessions, student, now),
    { limit: 3, completed: 1, active: 0, remaining: 2 });
});
