import { createAnswerBuffer } from "./answer-buffer.js";

const $ = (id) => document.getElementById(id);
const state = { catalog: null, submissionId: null, sessionId: null, question: null,
  stream: null, pc: null, channel: null, remoteStream: null, audioContext: null,
  mixedDestination: null, videoRecorder: null, audioRecorder: null, videoChunks: [], audioChunks: [],
  busy: false, asking: false, heardItems: new Set(), stopped: false, answerBuffer: null };

function status(id, message, isError = false) { const el = $(id); el.textContent = message; el.classList.toggle("error", isError); }
function element(tag, text, className) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; }
function appendTurn(speaker, text) {
  const card = element("div", undefined, `turn ${speaker === "Ágora" ? "agora" : ""}`);
  card.append(element("b", speaker), element("span", text)); $("transcript").append(card);
  card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
async function api(url, options = {}) {
  const response = await fetch(url, options);
  if (!response.ok) {
    let message = `Error ${response.status}`;
    try { message = (await response.json()).error || message; } catch {}
    throw new Error(message);
  }
  return response.headers.get("content-type")?.includes("application/json") ? response.json() : response.text();
}
const post = (url, value, headers = {}) => api(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(value) });
function updateAnswerControls() {
  const button = $("finishAnswerBtn");
  button.classList.toggle("hidden", state.stopped || state.asking || !state.question);
  button.disabled = state.busy || !state.answerBuffer?.canFinish();
}
state.answerBuffer = createAnswerBuffer({ onReady: (answer) => submitAnswer(answer), onChange: updateAnswerControls });

function selectOptions(select, items, valueKey, labelKey) {
  select.replaceChildren(...items.map((item) => {
    const option = document.createElement("option"); option.value = item[valueKey]; option.textContent = item[labelKey]; return option;
  }));
}
function updateCourse() {
  const course = state.catalog.courses.find((item) => item.course_id === $("course").value);
  selectOptions($("teacher"), course?.instructors || [], "id", "name");
  selectOptions($("assignment"), state.catalog.assignments.filter((item) => item.course_id === course?.course_id), "assignment_id", "title");
  updateAssignment();
}
function updateAssignment() {
  const assignment = state.catalog.assignments.find((item) => item.assignment_id === $("assignment").value);
  selectOptions($("axis"), (assignment?.axes || []).map((axis) => ({ value: axis, label: axis })), "value", "label");
  const group = assignment?.artifact_expectations?.report?.scope === "team";
  const individualRequired = Boolean(assignment?.artifact_expectations?.individual_log?.required);
  $("team").required = Boolean(group);
  $("individualFile").required = individualRequired;
  $("assignmentNote").textContent = assignment ? `Contexto: ${assignment.case_study}. La defensa será individual.${individualRequired ? " Adjunta el archivo individual requerido." : ""}` : "";
}
function identity() { return { course_id: $("course").value, teacher_id: $("teacher").value, assignment_id: $("assignment").value,
  student_id: $("studentId").value.trim(), student_name: $("studentName").value.trim(), team: $("team").value.trim(), axis: $("axis").value }; }
function chooseSubmission(item) {
  state.submissionId = item.submission_id;
  $("interviewPanel").classList.remove("hidden");
  $("startBtn").disabled = false;
  $("questionText").textContent = `Entrega seleccionada: ${item.original_filename || item.submission_id}. Inicia cuando tengas cámara y micrófono disponibles.`;
  status("submissionStatus", "Entrega seleccionada. Ya puedes iniciar la defensa oral.");
}
function showSubmissions(items) {
  $("submissionList").replaceChildren();
  for (const item of items) {
    const card = element("div", undefined, "card");
    const info = element("div"); info.append(element("strong", item.original_filename || "Entrega"), element("small", `${item.team || "Equipo"} · ${new Date(item.created_at).toLocaleString("es-MX")}`));
    const button = element("button", "Elegir entrega", "secondary"); button.type = "button"; button.onclick = () => chooseSubmission(item);
    card.append(info, button); $("submissionList").append(card);
  }
}
async function fileBase64(file) {
  return new Promise((resolve, reject) => { const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1]); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file); });
}
async function uploadSubmission() {
  const file = $("workFile").files[0];
  const individualFile = $("individualFile").files[0];
  if (!file) return status("submissionStatus", "Selecciona el archivo de la entrega.", true);
  if (file.size > 12 * 1024 * 1024) return status("submissionStatus", "El límite es 12 MB.", true);
  if (individualFile && individualFile.size > 12 * 1024 * 1024) return status("submissionStatus", "El límite de la bitácora es 12 MB.", true);
  const data = identity();
  const assignment = state.catalog.assignments.find((item) => item.assignment_id === data.assignment_id);
  const group = assignment?.artifact_expectations?.report?.scope === "team";
  if (!data.student_id || !data.student_name || (group && !data.team)) return status("submissionStatus", "Completa matrícula, nombre y equipo cuando corresponda.", true);
  if (assignment?.artifact_expectations?.individual_log?.required && !individualFile) return status("submissionStatus", "Adjunta el archivo individual requerido.", true);
  $("uploadBtn").disabled = true; status("submissionStatus", "Extrayendo texto y guardando la entrega...");
  try {
    const result = await post("/api/submissions", { ...data, file: { name: file.name, base64: await fileBase64(file) },
      ...(individualFile ? { individual_file: { name: individualFile.name, base64: await fileBase64(individualFile) } } : {}) });
    chooseSubmission({ submission_id: result.submission_id, original_filename: file.name });
    showSubmissions([{ submission_id: result.submission_id, original_filename: file.name, team: data.team, created_at: new Date().toISOString() }]);
    status("submissionStatus", `Entrega guardada. Se extrajeron ${result.extraction_chars.toLocaleString("es-MX")} caracteres.${result.warning ? ` ${result.warning}` : ""}`);
  } catch (error) { status("submissionStatus", error.message, true); }
  finally { $("uploadBtn").disabled = false; }
}
async function lookup() {
  const data = identity();
  if (!data.student_id || !data.student_name) return status("submissionStatus", "Escribe matrícula y nombre completo para buscar.", true);
  status("submissionStatus", "Buscando entrega...");
  try { const result = await post("/api/submissions/lookup", data); showSubmissions(result.submissions);
    status("submissionStatus", result.submissions.length ? `Encontré ${result.submissions.length} entrega(s).` : "No encontré una entrega con estos datos."); }
  catch (error) { status("submissionStatus", error.message, true); }
}

function preferredMime(candidates) { return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || ""; }
function startRecording() {
  if (!window.MediaRecorder) throw new Error("Este navegador no admite grabación.");
  const mic = state.stream.getAudioTracks()[0];
  state.audioContext = new AudioContext();
  state.mixedDestination = state.audioContext.createMediaStreamDestination();
  state.audioContext.createMediaStreamSource(new MediaStream([mic])).connect(state.mixedDestination);
  if (state.remoteStream?.getAudioTracks().length) state.audioContext.createMediaStreamSource(state.remoteStream).connect(state.mixedDestination);
  const combined = new MediaStream([...state.stream.getVideoTracks(), ...state.mixedDestination.stream.getAudioTracks()]);
  const videoMime = preferredMime(["video/webm;codecs=vp8,opus", "video/webm;codecs=vp9,opus", "video/webm"]);
  const audioMime = preferredMime(["audio/webm;codecs=opus", "audio/webm"]);
  state.videoChunks = []; state.audioChunks = [];
  state.videoRecorder = new MediaRecorder(combined, videoMime ? { mimeType: videoMime } : undefined);
  state.audioRecorder = new MediaRecorder(new MediaStream([mic]), audioMime ? { mimeType: audioMime } : undefined);
  state.videoRecorder.ondataavailable = (event) => { if (event.data.size) state.videoChunks.push(event.data); };
  state.audioRecorder.ondataavailable = (event) => { if (event.data.size) state.audioChunks.push(event.data); };
  state.videoRecorder.start(1000); state.audioRecorder.start(1000);
  $("recordingBadge").textContent = "GRABANDO"; $("recordingBadge").classList.add("live");
}
function stopRecorder(recorder) {
  if (!recorder || recorder.state === "inactive") return Promise.resolve();
  return new Promise((resolve) => { recorder.addEventListener("stop", resolve, { once: true }); recorder.stop(); });
}
async function finishInterview(aborted = false) {
  if (state.stopped) return; state.stopped = true;
  state.answerBuffer.clear();
  $("stopBtn").classList.add("hidden");
  status("interviewStatus", aborted ? "Cerrando sesión interrumpida..." : "Guardando grabación...");
  await Promise.all([stopRecorder(state.videoRecorder), stopRecorder(state.audioRecorder)]);
  const uploads = [
    ["video", new Blob(state.videoChunks, { type: state.videoRecorder?.mimeType || "video/webm" })],
    ["audio", new Blob(state.audioChunks, { type: state.audioRecorder?.mimeType || "audio/webm" })]
  ].filter(([, blob]) => blob.size);
  let failed = false;
  for (const [kind, blob] of uploads) {
    try { await api(`/api/sessions/${state.sessionId}/${kind}`, { method: "POST", headers: { "Content-Type": blob.type }, body: blob }); }
    catch { failed = true; }
  }
  state.pc?.close(); state.stream?.getTracks().forEach((track) => track.stop()); state.audioContext?.close();
  $("recordingBadge").textContent = "SESIÓN FINALIZADA"; $("recordingBadge").classList.remove("live");
  status("interviewStatus", failed ? "La entrevista terminó, pero alguna grabación no pudo guardarse. Avisa a tu docente." : aborted ? "La sesión se interrumpió y quedó sin evaluación." : "Defensa concluida y grabación guardada. El docente revisará la valoración.", failed);
  $("questionText").textContent = aborted ? "Sesión interrumpida" : "Gracias por explicar tu trabajo.";
}
function sendEvent(value) { if (state.channel?.readyState !== "open") throw new Error("El canal de voz no está disponible."); state.channel.send(JSON.stringify(value)); }
function speakQuestion(question) {
  state.question = question; state.asking = true;
  state.answerBuffer.reset(question.id);
  state.stream.getAudioTracks()[0].enabled = false;
  $("questionText").textContent = question.question;
  $("progress").textContent = `Pregunta ${document.querySelectorAll(".turn.agora").length + 1}`;
  appendTurn("Ágora", question.question);
  status("interviewStatus", "Ágora está preguntando...");
  const exact = question.question.replaceAll('"', "'");
  sendEvent({ type: "response.create", response: { output_modalities: ["audio"],
    instructions: `Pronuncia exactamente esta pregunta, sin agregar ninguna palabra antes o después: "${exact}". Después guarda silencio.` } });
}
async function submitAnswer(text) {
  if (state.busy || state.stopped || !state.question || !text.trim()) return;
  const questionId = state.question.id;
  state.busy = true; state.stream.getAudioTracks()[0].enabled = false;
  state.answerBuffer.clear();
  status("interviewStatus", "Guardando tu respuesta y preparando la siguiente pregunta...");
  try {
    const result = await post(`/api/sessions/${state.sessionId}/answer`, { question_id: questionId, text });
    appendTurn("Estudiante", text);
    if (result.done) await finishInterview();
    else speakQuestion(result.question);
  } catch (error) {
    state.answerBuffer.restore(text, questionId);
    status("interviewStatus", `${error.message} Puedes reintentar con «Terminar respuesta» o escribirla.`, true);
    state.stream.getAudioTracks()[0].enabled = true;
  }
  finally { state.busy = false; updateAnswerControls(); }
}
function handleRealtime(event) {
  if (event.type === "input_audio_buffer.speech_started" && !state.asking && !state.busy && !state.stopped) {
    state.answerBuffer.speechStarted();
    status("interviewStatus", "Te escucho. Toma el tiempo que necesites.");
  }
  if (event.type === "input_audio_buffer.speech_stopped" && !state.asking && !state.busy && !state.stopped) {
    state.answerBuffer.speechStopped(event.item_id);
  }
  if (event.type === "conversation.item.input_audio_transcription.completed" && !state.stopped) {
    if (event.item_id && state.heardItems.has(event.item_id)) return;
    if (event.item_id) state.heardItems.add(event.item_id);
    if (!event.transcript?.trim()) { state.answerBuffer.transcriptionFailed(event.item_id); return; }
    if (!state.asking && !state.busy && state.answerBuffer.addTranscript(event.transcript, event.item_id)) {
      status("interviewStatus", "Te escucho. Puedes continuar o pulsar «Terminar respuesta» cuando hayas acabado.");
    }
  }
  if (event.type === "conversation.item.input_audio_transcription.failed" && !state.asking && !state.stopped) {
    state.answerBuffer.transcriptionFailed(event.item_id);
    status("interviewStatus", "No se pudo transcribir un fragmento. Puedes continuar o usar la respuesta escrita.", true);
  }
  if (["response.output_audio_transcript.done", "response.audio_transcript.done"].includes(event.type) && event.transcript && state.question) {
    post(`/api/sessions/${state.sessionId}/spoken`, { question_id: state.question.id, text: event.transcript }).catch(() => {});
  }
  if (event.type === "output_audio_buffer.stopped" && state.asking && !state.stopped && !state.busy) {
    state.asking = false;
    state.stream.getAudioTracks()[0].enabled = true;
    updateAnswerControls();
    status("interviewStatus", "Te escucho. Toma el tiempo que necesites y responde en voz alta.");
  }
  if (event.type === "error") status("interviewStatus", "La voz informó un problema. Puedes usar la respuesta escrita.", true);
}
async function connectVoice() {
  state.pc = new RTCPeerConnection();
  state.remoteStream = new MediaStream();
  state.pc.ontrack = (event) => { state.remoteStream.addTrack(event.track); $("remoteAudio").srcObject = state.remoteStream;
    if (state.audioContext && event.track.kind === "audio") state.audioContext.createMediaStreamSource(new MediaStream([event.track])).connect(state.mixedDestination); };
  state.stream.getAudioTracks().forEach((track) => state.pc.addTrack(track, state.stream));
  state.channel = state.pc.createDataChannel("oai-events");
  state.channel.onmessage = (message) => { try { handleRealtime(JSON.parse(message.data)); } catch (error) { console.warn(error); } };
  const opened = new Promise((resolve, reject) => { state.channel.onopen = resolve; state.channel.onerror = reject; window.setTimeout(() => reject(new Error("La conexión de voz tardó demasiado.")), 20000); });
  const offer = await state.pc.createOffer(); await state.pc.setLocalDescription(offer);
  const answer = await api(`/api/sessions/${state.sessionId}/realtime-connect`, { method: "POST", headers: { "Content-Type": "application/sdp" }, body: offer.sdp });
  await state.pc.setRemoteDescription({ type: "answer", sdp: answer }); await opened;
}
async function startInterview() {
  if (!state.submissionId) return status("interviewStatus", "Selecciona una entrega.", true);
  $("startBtn").disabled = true; status("interviewStatus", "Solicitando cámara y micrófono...");
  try {
    state.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: { echoCancellation: true, noiseSuppression: true } });
    $("preview").srcObject = state.stream;
    status("interviewStatus", "Preparando preguntas a partir de tu trabajo...");
    const created = await post("/api/sessions", { submission_id: state.submissionId, student_id: $("studentId").value.trim() });
    state.sessionId = created.session_id; state.stopped = false; state.heardItems.clear();
    status("interviewStatus", "Conectando voz avanzada...");
    await connectVoice(); startRecording();
    $("stopBtn").classList.remove("hidden"); $("startBtn").classList.add("hidden");
    speakQuestion(created.question);
  } catch (error) { status("interviewStatus", error.message, true); $("startBtn").disabled = false;
    if (state.sessionId) post(`/api/sessions/${state.sessionId}/abort`, {}).catch(() => {});
    state.pc?.close(); state.stream?.getTracks().forEach((track) => track.stop()); }
}

function teacherCard(session, submissions) {
  const submission = submissions.find((item) => item.submission_id === session.submission_id);
  const card = element("div", undefined, "card"); const info = element("div");
  info.append(element("strong", submission?.student_name || session.session_id), element("small", `${submission?.team || ""} · ${session.status} · ${new Date(session.created_at).toLocaleString("es-MX")}`));
  const button = element("button", "Abrir revisión", "secondary"); button.onclick = () => loadDetail(session.session_id);
  card.append(info, button); return card;
}
async function loadTeacher() {
  status("teacherStatus", "Cargando sesiones...");
  try { const data = await api("/api/teacher/submissions");
    $("teacherList").replaceChildren(...data.sessions.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((session) => teacherCard(session, data.submissions)));
    status("teacherStatus", `${data.sessions.length} sesión(es); ${data.submissions.length} entrega(s).`); }
  catch (error) { status("teacherStatus", error.message, true); }
}
async function loadDetail(sessionId) {
  status("teacherStatus", "Cargando evidencia...");
  try {
    const { session, submission } = await api(`/api/teacher/sessions/${sessionId}`);
    const box = $("teacherDetail"); box.replaceChildren();
    box.append(element("h3", `${submission.student_name} · ${submission.team}`), element("p", `${submission.axis} · ${submission.original_filename}`));
    box.append(element("h3", "Entrega extraída"), element("pre", submission.extracted_text));
    if (submission.individual_log_text) box.append(element("h3", "Bitácora individual «Yo + IA»"), element("pre", submission.individual_log_text));
    box.append(element("h3", "Defensa oral"));
    for (const turn of session.turns) box.append(element("div", `${turn.speaker === "agora" ? "Ágora" : "Estudiante"}: ${turn.text}`, `turn ${turn.speaker === "agora" ? "agora" : ""}`));
    const actions = element("div", undefined, "actions");
    const evaluate = element("button", "Generar valoración", "primary"); evaluate.onclick = async () => {
      evaluate.disabled = true; status("teacherStatus", "Analizando comprensión demostrada...");
      try { await post(`/api/sessions/${sessionId}/evaluate`, {}); await loadDetail(sessionId); }
      catch (error) { status("teacherStatus", error.message, true); evaluate.disabled = false; }
    };
    const analyze = element("button", "Analizar señales de video y voz", "secondary"); analyze.onclick = async () => {
      analyze.disabled = true; status("teacherStatus", "Procesando video y voz; puede tardar varios minutos...");
      try { await post(`/api/sessions/${sessionId}/analyze`, {}); await loadDetail(sessionId); }
      catch (error) { status("teacherStatus", error.message, true); analyze.disabled = false; }
    };
    if (session.status === "completed") actions.append(evaluate);
    if (session.media.video) actions.append(analyze);
    box.append(actions);
    if (session.evaluation) { box.append(element("h3", "Valoración de aprendizaje"), element("pre", JSON.stringify(session.evaluation, null, 2))); }
    if (session.multimodal) { box.append(element("h3", "Señales multimodales exploratorias"), element("pre", JSON.stringify(session.multimodal, null, 2))); }
    if (session.media.video) {
      const button = element("button", "Cargar video", "secondary"); box.append(element("h3", "Grabación"), button);
      button.onclick = async () => { button.disabled = true; const response = await fetch(`/api/teacher/video/${sessionId}`);
        if (!response.ok) return status("teacherStatus", "No se pudo cargar el video.", true);
        const video = document.createElement("video"); video.controls = true; video.src = URL.createObjectURL(await response.blob()); box.append(video); button.remove(); };
    }
    status("teacherStatus", "Evidencia cargada.");
  } catch (error) { status("teacherStatus", error.message, true); }
}

$("studentTab").onclick = () => { $("studentTab").classList.add("active"); $("teacherTab").classList.remove("active"); $("studentPanel").classList.remove("hidden"); $("teacherPanel").classList.add("hidden"); $("interviewPanel").classList.toggle("hidden", !state.submissionId); };
$("teacherTab").onclick = () => { $("teacherTab").classList.add("active"); $("studentTab").classList.remove("active"); $("teacherPanel").classList.remove("hidden"); $("studentPanel").classList.add("hidden"); $("interviewPanel").classList.add("hidden"); };
$("course").onchange = updateCourse; $("assignment").onchange = updateAssignment;
$("uploadBtn").onclick = uploadSubmission; $("lookupBtn").onclick = lookup; $("startBtn").onclick = startInterview;
$("stopBtn").onclick = async () => { if (state.sessionId) await post(`/api/sessions/${state.sessionId}/abort`, {}); await finishInterview(true); };
$("finishAnswerBtn").onclick = () => { const answer = state.answerBuffer.finish(); if (answer) submitAnswer(answer); };
$("manualBtn").onclick = () => { const text = $("manualAnswer").value.trim(); if (text) { $("manualAnswer").value = ""; state.answerBuffer.clear(); submitAnswer(text); } };
$("loadTeacherBtn").onclick = loadTeacher;
try { state.catalog = await api("/api/catalog"); selectOptions($("course"), state.catalog.courses, "course_id", "title"); updateCourse(); }
catch (error) { status("submissionStatus", error.message, true); }
