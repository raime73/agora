// A VAD transcript is a fragment of speech, not necessarily the whole answer.
export function createAnswerBuffer({ delayMs = 3500, onReady, onChange = () => {},
  setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let questionId = null;
  let parts = [];
  let speaking = false;
  let timer = null;
  const pendingTranscripts = new Set();
  const completedTranscripts = new Set();

  const text = () => parts.join(" ").replace(/\s+/g, " ").trim();
  const substantive = () => {
    const words = text().match(/[\p{L}\p{N}]+/gu) || [];
    return words.length >= 3 && words.join("").length >= 12;
  };
  const canFinish = () => Boolean(questionId) && !speaking && pendingTranscripts.size === 0 && Boolean(text());
  function cancelPending() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }
  function clear() {
    cancelPending();
    questionId = null;
    parts = [];
    speaking = false;
    pendingTranscripts.clear();
    completedTranscripts.clear();
    onChange();
  }
  function reset(id) {
    clear();
    questionId = id;
    onChange();
  }
  function finish() {
    if (!canFinish()) return null;
    const answer = text();
    clear();
    return answer;
  }
  function schedule() {
    cancelPending();
    if (!questionId || speaking || pendingTranscripts.size || !substantive()) return;
    timer = setTimer(() => {
      timer = null;
      const answer = finish();
      if (answer) onReady(answer);
    }, delayMs);
  }
  function speechStarted() {
    if (!questionId) return;
    speaking = true;
    cancelPending();
    onChange();
  }
  function speechStopped(itemId) {
    if (!questionId) return;
    speaking = false;
    if (itemId && !completedTranscripts.has(itemId)) pendingTranscripts.add(itemId);
    schedule();
    onChange();
  }
  function addTranscript(fragment, itemId) {
    if (!questionId || !String(fragment || "").trim()) return false;
    if (itemId) { pendingTranscripts.delete(itemId); completedTranscripts.add(itemId); }
    parts.push(String(fragment).trim());
    schedule();
    onChange();
    return true;
  }
  function transcriptionFailed(itemId) {
    if (itemId) pendingTranscripts.delete(itemId);
    else pendingTranscripts.clear();
    schedule();
    onChange();
  }
  function restore(answer, id) {
    reset(id);
    parts = [answer];
    onChange();
  }
  return { reset, clear, finish, speechStarted, speechStopped, addTranscript, transcriptionFailed, restore,
    canFinish, text, substantive };
}
