export function canReplaceSubmission(submission, sessions) {
  return !submission.withdrawn_at &&
    !sessions.some((session) => session.submission_id === submission.submission_id);
}
