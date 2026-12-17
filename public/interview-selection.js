export function interviewCounts(turns = []) {
  const questions = turns.filter((turn) => turn.speaker === "agora");
  const answers = turns.filter((turn) => turn.speaker === "student" && String(turn.text || "").trim());
  const questionIds = new Set(questions.map((turn) => turn.question_id).filter(Boolean));
  if (!questionIds.size) return { questions_asked: questions.length, answers_recorded: Math.min(questions.length, answers.length) };
  const answerIds = new Set(answers.map((turn) => turn.question_id).filter(Boolean));
  return { questions_asked: questionIds.size,
    answers_recorded: [...questionIds].filter((id) => answerIds.has(id)).length };
}

export function studentKey(submission) {
  return String(submission?.student_id || submission?.student_name || "sin-identificar").trim().toLocaleLowerCase("es");
}

export function estimatedRecordingDuration(session) {
  if (!session?.media?.video && !session?.media?.audio) return null;
  const start = Date.parse(session.created_at);
  const end = Date.parse(session.completed_at);
  const seconds = Math.round((end - start) / 1000);
  if (!Number.isFinite(seconds) || seconds < 1 || seconds > 24 * 60 * 60) return null;
  return seconds;
}

export function formatDuration(seconds) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;
  return hours ? `${hours} h ${minutes} min ${remaining} s` : minutes ? `${minutes} min ${remaining} s` : `${remaining} s`;
}

export function questionVideoPosition(session, turn, videoDuration) {
  const recorded = turn?.video_offset_seconds;
  if (typeof recorded === "number" && Number.isFinite(recorded) && recorded >= 0)
    return { seconds: Math.max(0, recorded - 0.5), estimated: false };
  const askedAt = Date.parse(turn?.at);
  const completedAt = Date.parse(session?.completed_at);
  if (Number.isFinite(askedAt) && Number.isFinite(completedAt) &&
      Number.isFinite(videoDuration) && videoDuration > 0) {
    return { seconds: Math.max(0, videoDuration - (completedAt - askedAt) / 1000 - 2), estimated: true };
  }
  const createdAt = Date.parse(session?.created_at);
  if (Number.isFinite(askedAt) && Number.isFinite(createdAt))
    return { seconds: Math.max(0, (askedAt - createdAt) / 1000 - 5), estimated: true };
  return null;
}

function evidenceOrder(session) {
  const asked = Number(session.questions_asked) || 0;
  const answered = Number(session.answers_recorded) || 0;
  return [
    session.status === "completed" ? 2 : session.status === "aborted" ? 1 : 0,
    asked ? answered / asked : 0,
    answered,
    session.media?.video ? 1 : 0,
    session.media?.audio ? 1 : 0,
    session.survey ? 1 : 0
  ];
}

// Esta jerarquía sólo mide integridad del expediente, nunca aprendizaje o nota.
export function compareInterviews(a, b) {
  const left = evidenceOrder(a), right = evidenceOrder(b);
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return right[i] - left[i];
  return String(b.created_at || "").localeCompare(String(a.created_at || ""));
}

export function preliminaryScore(session) {
  const score = session?.evaluation?.score ?? session?.score_ia_orientativo;
  return typeof score === "number" && Number.isFinite(score) ? score : null;
}

export function hasOrientativeScore(session) {
  return session?.evaluation?.score == null && preliminaryScore(session) !== null;
}

export function compareInterviewsForReview(a, b) {
  if (a.status !== b.status && (a.status === "completed" || b.status === "completed"))
    return a.status === "completed" ? -1 : 1;
  const left = preliminaryScore(a), right = preliminaryScore(b);
  if (left !== null || right !== null) {
    if (left === null) return 1;
    if (right === null) return -1;
    if (left !== right) return right - left;
  }
  if (Boolean(a.evaluation) !== Boolean(b.evaluation)) return a.evaluation ? -1 : 1;
  return compareInterviews(a, b);
}

export function bestPreliminaryScore(sessions = []) {
  const scores = sessions.filter((session) => session.status === "completed")
    .map(preliminaryScore).filter((score) => score !== null);
  return scores.length ? Math.max(...scores) : null;
}

export function pendingEvaluations(sessions = []) {
  return sessions.filter((session) => session.status === "completed" && !session.evaluation);
}
