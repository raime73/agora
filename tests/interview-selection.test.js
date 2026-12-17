import test from "node:test";
import assert from "node:assert/strict";
import { bestPreliminaryScore, compareInterviews, compareInterviewsForReview, estimatedRecordingDuration, formatDuration, hasOrientativeScore, interviewCounts, pendingEvaluations, questionVideoPosition, studentKey } from "../public/interview-selection.js";

test("el salto usa el inicio de la pregunta y distingue entrevistas antiguas", () => {
  const session = { created_at: "2026-12-09T18:00:00Z", completed_at: "2026-12-09T18:02:00Z" };
  const turn = { speaker: "agora", at: "2026-12-09T18:01:00Z", video_offset_seconds: 57.2 };
  assert.deepEqual(questionVideoPosition(session, turn, 120), { seconds: 56.7, estimated: false });
  assert.deepEqual(questionVideoPosition(session, { ...turn, video_offset_seconds: undefined }, 118),
    { seconds: 56, estimated: true });
  assert.deepEqual(questionVideoPosition(session, { at: undefined }, 118), null);
});

test("la duración de la grabación se estima del intervalo de entrevista", () => {
  const session = { created_at: "2026-12-09T18:00:00Z", completed_at: "2026-12-09T18:12:04Z",
    media: { video: {}, audio: {} } };
  assert.equal(estimatedRecordingDuration(session), 724);
  assert.equal(formatDuration(724), "12 min 4 s");
  assert.equal(estimatedRecordingDuration({ ...session, media: {} }), null);
  assert.equal(estimatedRecordingDuration({ ...session, completed_at: undefined }), null);
});

test("el resumen cuenta respuestas vinculadas a preguntas", () => {
  assert.deepEqual(interviewCounts([
    { speaker: "agora", question_id: "Q1", text: "Pregunta" },
    { speaker: "student", question_id: "Q1", text: "Respuesta" },
    { speaker: "agora", question_id: "Q2", text: "Pregunta" },
    { speaker: "student", question_id: "Q2", text: "  " }
  ]), { questions_asked: 2, answers_recorded: 1 });
});

test("las entrevistas se ordenan por evidencia, sin usar la calificación", () => {
  const base = { status: "completed", questions_asked: 6, answers_recorded: 6, created_at: "2026-12-09T18:00:00Z" };
  const partial = { ...base, answers_recorded: 5, media: { video: {}, audio: {} }, evaluation: { score: 100 } };
  const audio = { ...base, media: { audio: {} }, evaluation: { score: 60 } };
  const video = { ...base, media: { video: {}, audio: {} }, evaluation: { score: 40 } };
  assert.deepEqual([partial, audio, video].sort(compareInterviews), [video, audio, partial]);
});

test("la revisión prioriza la mejor valoración preliminar y el lote omite las ya valoradas", () => {
  const base = { status: "completed", questions_asked: 6, answers_recorded: 6 };
  const high = { ...base, evaluation: { score: 90 }, media: { audio: {} } };
  const low = { ...base, evaluation: { score: 50 }, media: { video: {} } };
  const unscored = { ...base, evaluation: { score: null } };
  const pending = { ...base, evaluation: null };
  const aborted = { ...base, status: "aborted", evaluation: null };
  assert.deepEqual([aborted, pending, low, unscored, high].sort(compareInterviewsForReview),
    [high, low, unscored, pending, aborted]);
  assert.equal(bestPreliminaryScore([high, low, pending]), 90);
  assert.deepEqual(pendingEvaluations([high, low, unscored, pending, aborted]), [pending]);
});

test("el score orientativo se ordena pero conserva su marca de revisión", () => {
  const official = { status: "completed", evaluation: { score: 40 } };
  const orientative = { status: "completed", evaluation: { score: null }, score_ia_orientativo: 43.8 };
  assert.deepEqual([official, orientative].sort(compareInterviewsForReview), [orientative, official]);
  assert.equal(hasOrientativeScore(orientative), true);
  assert.equal(hasOrientativeScore(official), false);
});

test("se agrupan matrículas iguales aunque el nombre tenga variantes", () => {
  assert.equal(studentKey({ student_id: "A01234567", student_name: "Ximena" }),
    studentKey({ student_id: "a01234567", student_name: "Ximena G." }));
});
