import { createAnswerBuffer } from "./answer-buffer.js";

const $ = (id) => document.getElementById(id);
const state = { catalog: null, submissionId: null, submissionKey: null, sessionId: null, sessionKey: null, storageMode: "local", question: null, stage: "studentPanel", deviceReady: false,
  replacingSubmission: null,
  stream: null, pc: null, channel: null, remoteStream: null, audioContext: null,
  meterContext: null, meterFrame: null,
  mixedDestination: null, videoRecorder: null, audioRecorder: null, videoChunks: [], audioChunks: [],
  recordingStartedAt: null, questionVideoOffsetSeconds: null,
  busy: false, asking: false, heardItems: new Set(), stopped: false, answerBuffer: null, surveyItems: [], pendingMedia: [], mediaUploadBusy: false, interrupted: false };

function status(id, message, isError = false) { const el = $(id); el.textContent = message; el.classList.toggle("error", isError); }
function element(tag, text, className) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; if (className) el.className = className; return el; }
function appendTurn(speaker, text) {
  const card = element("div", undefined, `turn ${speaker === "Ágora" ? "agora" : ""}`);
  card.append(element("b", speaker), element("span", text)); $("transcript").append(card);
  card.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
async function api(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (state.sessionId && state.sessionKey && url.startsWith(`/api/sessions/${state.sessionId}/`)) headers.set("X-Agora-Session-Key", state.sessionKey);
  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    let message = `Error ${response.status}`;
    try { message = (await response.json()).error || message; } catch {}
    const error = new Error(message); error.status = response.status; throw error;
  }
  return response.headers.get("content-type")?.includes("application/json") ? response.json() : response.text();
}
const post = (url, value, headers = {}) => api(url, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(value) });
const studentStages = ["studentPanel", "consentPanel", "devicePanel", "instructionsPanel", "interviewPanel", "surveyPanel", "completionPanel"];
function showStage(panelId) {
  state.stage = panelId;
  for (const id of studentStages) $(id).classList.toggle("hidden", id !== panelId);
  $("hero").classList.toggle("hidden", panelId !== "studentPanel");
  $(panelId).scrollIntoView({ behavior: "smooth", block: "start" });
}
function stopMicMeter() {
  if (state.meterFrame) cancelAnimationFrame(state.meterFrame);
  state.meterFrame = null;
  state.meterContext?.close().catch(() => {});
  state.meterContext = null;
  $("micLevel").style.width = "0%";
}
function startMicMeter(stream) {
  try {
    const context = new AudioContext(), analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    state.meterContext = context;
    const update = () => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const value of samples) sum += ((value - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / samples.length);
      $("micLevel").style.width = `${Math.min(100, Math.round(rms * 450))}%`;
      state.meterFrame = requestAnimationFrame(update);
    };
    update();
  } catch { status("deviceStatus", "Dispositivos conectados, pero no se pudo mostrar el nivel del micrófono.", true); }
}
function releasePreview() {
  stopMicMeter();
  state.stream?.getTracks().forEach((track) => track.stop());
  state.stream = null; state.deviceReady = false;
  $("devicePreview").srcObject = null; $("preview").srcObject = null;
  $("cameraCheck").textContent = "Pendiente"; $("microphoneCheck").textContent = "Pendiente";
  $("deviceNextBtn").disabled = true;
}
function deviceError(error) {
  if (["NotAllowedError", "PermissionDeniedError"].includes(error?.name)) return "El navegador bloqueó el acceso. Permite cámara y micrófono para este sitio y pulsa el botón de nuevo.";
  if (["NotFoundError", "DevicesNotFoundError"].includes(error?.name)) return "No se encontró cámara o micrófono. Conéctalos y vuelve a intentarlo.";
  if (["NotReadableError", "TrackStartError"].includes(error?.name)) return "Otro programa podría estar usando la cámara o el micrófono. Ciérralo y vuelve a intentarlo.";
  return error?.message || "No se pudieron comprobar los dispositivos.";
}
async function checkDevices() {
  if (!$("consentRecording").checked || !$("consentAnalysis").checked) return status("deviceStatus", "Primero acepta la grabación y el análisis facial y vocal.", true);
  releasePreview();
  $("checkDevicesBtn").disabled = true;
  status("deviceStatus", "Solicitando permisos al navegador...");
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("Este navegador no permite comprobar cámara y micrófono. Usa Chrome o Edge actualizado.");
    if (!window.MediaRecorder) throw new Error("Este navegador no admite la grabación necesaria para la entrevista.");
    const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }, audio: { echoCancellation: true, noiseSuppression: true } });
    if (state.stage !== "devicePanel" || !$("consentRecording").checked) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const camera = stream.getVideoTracks()[0], microphone = stream.getAudioTracks()[0];
    if (camera?.readyState !== "live" || microphone?.readyState !== "live") {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("La cámara y el micrófono deben estar disponibles al mismo tiempo.");
    }
    state.stream = stream; state.deviceReady = true;
    $("devicePreview").srcObject = stream; $("preview").srcObject = stream;
    startMicMeter(stream);
    $("cameraCheck").textContent = "Lista"; $("microphoneCheck").textContent = "Conectado";
    $("deviceNextBtn").disabled = false;
    status("deviceStatus", "Dispositivos disponibles. Habla un momento para confirmar que el micrófono seleccionado es el correcto. Aún no se está grabando.");
  } catch (error) {
    status("deviceStatus", deviceError(error), true);
  } finally { $("checkDevicesBtn").disabled = false; }
}
function devicesLive() {
  return state.deviceReady && state.stream?.getVideoTracks()[0]?.readyState === "live" &&
    state.stream?.getAudioTracks()[0]?.readyState === "live";
}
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
function courseLabel(course) { return course.code ? `${course.title} · ${course.code}` : course.title; }
function renderActivityChoices(assignments) {
  const multiple = assignments.length > 1;
  $("assignmentLabel").classList.toggle("hidden", multiple);
  $("assignmentChoices").classList.toggle("hidden", !multiple);
  $("assignmentChoices").replaceChildren(...(multiple ? assignments.map((item) => {
    const button = element("button", undefined, "activity-choice");
    button.type = "button";
    button.dataset.assignmentId = item.assignment_id;
    button.append(element("strong", item.title), element("span", item.assessment_mode === "concept_exam"
      ? "Examen oral de cinco conceptos · sin archivo" : "Defensa oral basada en tu trabajo entregado"));
    button.onclick = () => { $("assignment").value = item.assignment_id; updateAssignment(); };
    return button;
  }) : []));
}
function updateCourse() {
  const course = state.catalog.courses.find((item) => item.course_id === $("course").value);
  selectOptions($("teacher"), course?.instructors || [], "id", "name");
  const assignments = state.catalog.assignments.filter((item) => item.course_id === course?.course_id)
    .sort((a, b) => Number(a.assessment_mode === "concept_exam") - Number(b.assessment_mode === "concept_exam"));
  selectOptions($("assignment"), assignments, "assignment_id", "title");
  renderActivityChoices(assignments);
  updateAssignment();
}
function updateAssignment() {
  const assignment = state.catalog.assignments.find((item) => item.assignment_id === $("assignment").value);
  if (state.replacingSubmission && state.replacingSubmission.assignment_id !== assignment?.assignment_id)
    state.replacingSubmission = null;
  for (const button of $("assignmentChoices").querySelectorAll("button"))
    button.setAttribute("aria-pressed", String(button.dataset.assignmentId === assignment?.assignment_id));
  const exam = assignment?.assessment_mode === "concept_exam";
  selectOptions($("axis"), (assignment?.axes || []).map((axis) => ({ value: axis, label: axis })), "value", "label");
  const group = assignment?.artifact_expectations?.report?.scope === "team";
  $("team").required = false;
  $("teamLabel").firstChild.textContent = group ? "Equipo (opcional; si trabajaste en equipo)" : "Equipo (opcional)";
  $("workFile").required = !exam;
  for (const id of ["teamLabel", "axisLabel", "workFileLabel"]) $(id).classList.toggle("hidden", exam);
  $("uploadBtn").textContent = exam ? "Continuar al consentimiento" : "Guardar entrega";
  $("lookupBtn").textContent = exam ? "Buscar examen previo" : "Buscar mi entrega";
  $("heroEyebrow").textContent = exam ? "EXAMEN ORAL DE CONCEPTOS" : "DEFENSA ORAL BASADA EN TU TRABAJO";
  $("heroDescription").textContent = exam ? "Explica con tus palabras para qué sirven cinco conceptos de Python. La valoración llega después del examen." : "Una conversación sobre las decisiones detrás de tu trabajo. La valoración llega después de la entrevista.";
  $("studentStepTitle").textContent = exam ? "Prepara tu examen" : "Prepara tu defensa";
  $("studentStepDescription").textContent = exam ? "Selecciona la materia y el examen. Sólo necesitas tu matrícula y nombre; no se adjunta archivo." : "Selecciona tu actividad, identifícate y adjunta el trabajo que defenderás.";
  $("consentDescription").textContent = exam ? "Ágora te preguntará para qué sirven for, while, if, match y las funciones. Puedes pensar, hacer pausas, reformular una respuesta o decir que no sabes algo. La IA no te dará respuestas ni una calificación durante la conversación." : "Ágora hará preguntas sobre tu trabajo para observar qué comprendes y cómo razonas. Puedes pensar, hacer pausas, reformular una respuesta o decir que no sabes algo. La IA no te dará respuestas ni una calificación durante la conversación.";
  $("recordingDescription").textContent = exam ? "Cuando inicies formalmente el examen, se grabarán el video de tu cámara y el audio de la conversación. El audio de tu micrófono también se guardará por separado. Se conservarán las preguntas, tus respuestas transcritas y las grabaciones para que el docente las revise y solicite una valoración preliminar." : "Cuando inicies formalmente la entrevista, se grabarán el video de tu cámara y el audio de la conversación. El audio de tu micrófono también se guardará por separado. Se conservarán tu entrega, las preguntas, las respuestas transcritas y las grabaciones para que el docente las revise y solicite una valoración preliminar.";
  $("consentRecordingText").textContent = exam ? "Acepto que se graben mi cámara y micrófono durante el examen y que mis respuestas, el video y el audio se guarden para la revisión académica descrita arriba." : "Acepto que se graben mi cámara y micrófono durante la entrevista y que mi entrega, mis respuestas, el video y el audio se guarden para la revisión académica descrita arriba.";
  $("firstInstruction").textContent = exam ? "Ágora hará una pregunta a la vez sobre for, while, if, match y las funciones." : "Ágora hará una pregunta a la vez sobre el trabajo que seleccionaste.";
  $("thirdInstruction").textContent = exam ? "Si ya explicaste cuándo usarías un concepto, Ágora avanzará. Si falta esa parte, puede hacer una pregunta breve de aplicación. No necesitas memorizar sintaxis." : "Las preguntas pueden adaptarse a tus respuestas y explorar decisiones, alternativas y límites. No necesitas memorizar sintaxis.";
  if (state.storageMode === "drive") $("storageDisclosure").textContent = exam ? "Las respuestas y las grabaciones se conservarán en una carpeta privada de Google Drive administrada por el proyecto. El docente accede a los expedientes mediante una contraseña. Todavía no hay borrado automático. No se graba tu pantalla. Puedes interrumpir el examen; quedará registrado como interrumpido y sin valoración." : "La entrega, las respuestas y las grabaciones se conservarán en una carpeta privada de Google Drive administrada por el proyecto. El docente accede a los expedientes mediante una contraseña. Todavía no hay borrado automático. No se graba tu pantalla. Puedes interrumpir la entrevista; quedará registrada como interrumpida y sin valoración.";
  $("assignmentNote").textContent = assignment ? (exam ? "Examen oral de cinco conceptos, sin archivo. Puede haber una repregunta de aplicación por concepto si aún no explicaste cuándo lo usarías." : `Contexto: ${assignment.case_study}. Entrega ${group ? "en equipo" : "individual"}; defensa individual.${assignment.upload_note ? ` ${assignment.upload_note}` : ""}`) : "";
}
function identity() { return { course_id: $("course").value, teacher_id: $("teacher").value, assignment_id: $("assignment").value,
  student_id: $("studentId").value.trim(), student_name: $("studentName").value.trim(), team: $("team").value.trim(), axis: $("axis").value }; }
function savedSubmissionKeys() {
  const keys = {};
  try { for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    if (name?.startsWith("agora-submission:")) keys[name.slice("agora-submission:".length)] = localStorage.getItem(name);
  } } catch {}
  return keys;
}
function chooseSubmission(item) {
  state.replacingSubmission = null;
  const assignment = state.catalog.assignments.find((entry) => entry.assignment_id === $("assignment").value);
  $("uploadBtn").textContent = assignment?.assessment_mode === "concept_exam" ? "Continuar al consentimiento" : "Guardar entrega";
  const submissionKey = item.submission_key || savedSubmissionKeys()[item.submission_id] || null;
  if (state.storageMode === "drive" && !submissionKey) return status("submissionStatus", "La clave de esta entrega no está en este navegador; vuelve a adjuntar el trabajo.", true);
  if (item.attempts?.remaining === 0) return status("submissionStatus", "Ya utilizaste los tres intentos de esta actividad. Consulta a tu docente.", true);
  $("attemptNotice").classList.toggle("hidden", !item.attempts);
  $("attemptNotice").textContent = item.attempts ? `Intento ${item.attempts.limit - item.attempts.remaining + 1} de ${item.attempts.limit}. Una entrevista interrumpida no consume un intento; una en curso reserva su lugar durante una hora.` : "";
  releasePreview();
  state.submissionId = item.submission_id; state.submissionKey = submissionKey;
  state.sessionId = null; state.sessionKey = null; state.question = null; state.stopped = false;
  $("transcript").replaceChildren();
  $("recordingBadge").textContent = "CÁMARA EN ESPERA"; $("recordingBadge").classList.remove("live");
  $("startBtn").disabled = false; status("startStatus", "");
  $("consentRecording").checked = false; $("consentAnalysis").checked = false;
  $("consentNextBtn").disabled = true;
  showStage("consentPanel");
}
function showSubmissions(items) {
  $("submissionList").replaceChildren();
  for (const item of items) {
    const card = element("div", undefined, "card");
    const info = element("div"); info.append(element("strong", item.original_filename || "Examen de conceptos"), element("small", `${item.team || "Equipo"} · ${new Date(item.created_at).toLocaleString("es-MX")}${item.attempts ? ` · ${item.attempts.remaining} de ${item.attempts.limit} intentos disponibles` : ""}`));
    const button = element("button", item.original_filename ? "Elegir entrega" : "Elegir examen", "secondary"); button.type = "button"; button.disabled = item.attempts?.remaining === 0; button.onclick = () => chooseSubmission(item);
    card.append(info, button);
    const key = item.submission_key || savedSubmissionKeys()[item.submission_id];
    if (item.can_replace) {
      const replace = element("button", state.replacingSubmission?.submission_id === item.submission_id ? "Cancelar reemplazo" : "Reemplazar archivo", "secondary");
      replace.type = "button"; replace.disabled = !key;
      replace.onclick = () => {
        if (state.replacingSubmission?.submission_id === item.submission_id) {
          state.replacingSubmission = null;
          $("uploadBtn").textContent = "Guardar entrega";
          $("workFile").value = "";
          status("submissionStatus", "Reemplazo cancelado.");
          showSubmissions(items);
          return;
        }
        state.replacingSubmission = { ...item, submission_key: key };
        $("uploadBtn").textContent = "Reemplazar entrega";
        $("workFile").value = "";
        status("submissionStatus", "Selecciona la versión corregida y pulsa «Reemplazar entrega».");
        showSubmissions(items);
        $("workFile").click();
      };
      card.append(replace);
    }
    const withdraw = element("button", "Retirar de mi lista", "secondary");
    withdraw.type = "button"; withdraw.disabled = !key;
    withdraw.onclick = async () => {
      if (!window.confirm("La entrega dejará de aparecer en tu lista y no podrás volver a seleccionarla. El docente conservará esta entrega y sus entrevistas; podrás cargar una nueva versión. Esta acción no se puede deshacer desde aquí. ¿Retirarla?")) return;
      withdraw.disabled = true;
      try {
        await post(`/api/submissions/${item.submission_id}/withdraw`, { submission_key: key });
        state.replacingSubmission = null;
        await lookup();
        status("submissionStatus", "Entrega retirada de tu lista. El expediente se conserva para el docente.");
      } catch (error) { status("submissionStatus", error.message, true); withdraw.disabled = false; }
    };
    card.append(withdraw);
    $("submissionList").append(card);
  }
}
async function fileBase64(file) {
  return new Promise((resolve, reject) => { const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",", 2)[1]); reader.onerror = () => reject(reader.error); reader.readAsDataURL(file); });
}
async function uploadToDrive(file) {
  const upload = await post("/api/uploads/init", { name: file.name, size: file.size });
  await uploadInChunks(file, upload);
  return { name: file.name, file_id: upload.file_id };
}
async function uploadInChunks(blob, upload) {
  const chunkSize = 3 * 1024 * 1024;
  let stalls = 0;
  while ((upload.nextOffset || 0) < blob.size) {
    const start = upload.nextOffset || 0;
    const end = Math.min(start + chunkSize, blob.size);
    let result;
    try {
      result = await api("/api/uploads/chunk", { method: "POST", headers: {
        "Content-Type": "application/octet-stream", "Content-Range": `bytes ${start}-${end - 1}/${blob.size}`,
        "X-Agora-Upload-Token": upload.upload_token }, body: blob.slice(start, end) });
    } catch (error) {
      try {
        result = await api("/api/uploads/chunk", { method: "POST", headers: {
          "Content-Range": `bytes */${blob.size}`, "X-Agora-Upload-Token": upload.upload_token } });
      } catch { throw error; }
    }
    if (result.complete) { upload.nextOffset = blob.size; return; }
    if (!Number.isSafeInteger(result.next_offset) || result.next_offset < start || result.next_offset > end)
      throw new Error("Google Drive devolvió un avance de carga inválido.");
    upload.nextOffset = result.next_offset;
    if (result.next_offset === start) {
      if (++stalls >= 3) throw new Error("La carga no avanzó después de varios intentos.");
      await new Promise((resolve) => setTimeout(resolve, stalls * 500));
    } else stalls = 0;
  }
}
async function submissionFile(file) {
  return state.storageMode === "drive" ? uploadToDrive(file) : { name: file.name, base64: await fileBase64(file) };
}
async function uploadSubmission() {
  const file = $("workFile").files[0];
  const data = identity();
  const assignment = state.catalog.assignments.find((item) => item.assignment_id === data.assignment_id);
  const exam = assignment?.assessment_mode === "concept_exam";
  if (state.replacingSubmission) {
    const target = state.replacingSubmission;
    if (!file) return status("submissionStatus", "Selecciona el archivo corregido antes de reemplazar la entrega.", true);
    if (file.size > 12 * 1024 * 1024) return status("submissionStatus", "El límite es 12 MB.", true);
    $("uploadBtn").disabled = true;
    status("submissionStatus", "Validando y reemplazando la entrega...");
    try {
      const result = await post(`/api/submissions/${target.submission_id}/replace`, {
        submission_key: target.submission_key, file: await submissionFile(file)
      });
      state.replacingSubmission = null;
      $("uploadBtn").textContent = exam ? "Continuar al consentimiento" : "Guardar entrega";
      showSubmissions([{ ...target, original_filename: result.original_filename, can_replace: true }]);
      status("submissionStatus", `Entrega reemplazada. Se extrajeron ${result.extraction_chars.toLocaleString("es-MX")} caracteres.${result.warning ? ` ${result.warning}` : ""}`);
    } catch (error) { status("submissionStatus", error.message, true); }
    finally { $("uploadBtn").disabled = false; }
    return;
  }
  if (!exam && !file) return status("submissionStatus", "Selecciona el archivo de la entrega.", true);
  if (!exam && file.size > 12 * 1024 * 1024) return status("submissionStatus", "El límite es 12 MB.", true);
  const group = assignment?.artifact_expectations?.report?.scope === "team";
  if (!data.student_id || !data.student_name) return status("submissionStatus", "Completa matrícula y nombre.", true);
  $("uploadBtn").disabled = true; status("submissionStatus", exam ? "Preparando el examen..." : "Extrayendo texto y guardando la entrega...");
  try {
    const result = await post("/api/submissions", exam ? data : { ...data, file: await submissionFile(file) });
    try { localStorage.setItem(`agora-submission:${result.submission_id}`, result.submission_key); } catch {}
    chooseSubmission({ submission_id: result.submission_id, submission_key: result.submission_key, original_filename: exam ? null : file.name, attempts: result.attempts });
    showSubmissions([{ submission_id: result.submission_id, assignment_id: data.assignment_id, submission_key: result.submission_key, can_replace: !exam,
      original_filename: exam ? null : file.name, team: data.team || data.student_name, created_at: new Date().toISOString(), attempts: result.attempts }]);
    status("submissionStatus", exam ? "Examen preparado. Revisa el consentimiento antes de continuar." : `Entrega guardada. Se extrajeron ${result.extraction_chars.toLocaleString("es-MX")} caracteres.${result.warning ? ` ${result.warning}` : ""}`);
  } catch (error) { status("submissionStatus", error.message, true); }
  finally { $("uploadBtn").disabled = false; }
}
async function lookup() {
  state.replacingSubmission = null;
  const assignment = state.catalog.assignments.find((entry) => entry.assignment_id === $("assignment").value);
  $("uploadBtn").textContent = assignment?.assessment_mode === "concept_exam" ? "Continuar al consentimiento" : "Guardar entrega";
  const data = identity();
  if (!data.student_id || !data.student_name) return status("submissionStatus", "Escribe matrícula y nombre completo para buscar.", true);
  status("submissionStatus", "Buscando entrega...");
  try { const result = await post("/api/submissions/lookup", { ...data, access_keys: savedSubmissionKeys() }); showSubmissions(result.submissions);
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
  state.videoRecorder = new MediaRecorder(combined, { ...(videoMime ? { mimeType: videoMime } : {}), videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 64_000 });
  state.audioRecorder = new MediaRecorder(new MediaStream([mic]), audioMime ? { mimeType: audioMime } : undefined);
  state.videoRecorder.ondataavailable = (event) => { if (event.data.size) state.videoChunks.push(event.data); };
  state.audioRecorder.ondataavailable = (event) => { if (event.data.size) state.audioChunks.push(event.data); };
  state.videoRecorder.start(1000); state.audioRecorder.start(1000);
  state.recordingStartedAt = performance.now();
  $("recordingBadge").textContent = "GRABANDO"; $("recordingBadge").classList.add("live");
}
function stopRecorder(recorder) {
  if (!recorder || recorder.state === "inactive") return Promise.resolve();
  return new Promise((resolve) => { recorder.addEventListener("stop", resolve, { once: true }); recorder.stop(); });
}
async function uploadPendingMedia() {
  if (state.mediaUploadBusy || !state.pendingMedia.length) return;
  state.mediaUploadBusy = true;
  $("retryMediaBtn").disabled = true;
  status("interviewStatus", "Guardando video y audio...");
  const failed = [];
  for (const item of state.pendingMedia) {
    const { kind, blob } = item;
    try {
      if (state.storageMode === "drive") {
        if (!item.fileId) {
          item.upload ||= await post(`/api/sessions/${state.sessionId}/media-upload`, { kind, size: blob.size });
          await uploadInChunks(blob, item.upload);
          item.fileId = item.upload.file_id;
        }
        await post(`/api/sessions/${state.sessionId}/media-complete`, { kind, file_id: item.fileId });
      } else await api(`/api/sessions/${state.sessionId}/${kind}`, { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
    } catch (error) {
      if (error.status === 403 && !item.fileId) item.upload = null;
      item.error = error.message || "Error de red";
      failed.push(item);
    }
  }
  state.pendingMedia = failed;
  state.mediaUploadBusy = false;
  $("retryMediaBtn").disabled = false;
  if (failed.length) {
    $("retryMediaBtn").classList.remove("hidden");
    const details = failed.map(({ kind, blob, error }) => `${kind === "video" ? "Video" : "Audio"} (${(blob.size / 1048576).toFixed(1)} MB): ${error}`).join(" · ");
    status("interviewStatus", `No se ha confirmado el guardado de toda la grabación. ${details}. Conserva esta pestaña abierta y pulsa «Reintentar guardar grabación»; si vuelve a fallar, avisa a tu docente.`, true);
    return;
  }
  $("retryMediaBtn").classList.add("hidden");
  state.videoChunks = []; state.audioChunks = [];
  status("interviewStatus", "Video y audio guardados y confirmados.");
  if (state.interrupted) {
    $("completionReceipt").classList.add("hidden");
    $("completionTitle").textContent = "Sesión interrumpida";
    $("completionMessage").textContent = "La grabación quedó guardada. La sesión se interrumpió y quedó sin valoración.";
    showStage("completionPanel");
  } else await openSurvey();
}
async function finishInterview(aborted = false) {
  if (state.stopped) return; state.stopped = true; state.interrupted = aborted;
  state.answerBuffer.clear();
  $("stopBtn").classList.add("hidden");
  status("interviewStatus", aborted ? "Cerrando sesión interrumpida..." : "Guardando grabación...");
  await Promise.all([stopRecorder(state.videoRecorder), stopRecorder(state.audioRecorder)]);
  state.pendingMedia = [
    { kind: "video", blob: new Blob(state.videoChunks, { type: state.videoRecorder?.mimeType || "video/webm" }) },
    { kind: "audio", blob: new Blob(state.audioChunks, { type: state.audioRecorder?.mimeType || "audio/webm" }) }
  ].filter(({ blob }) => blob.size);
  state.pc?.close(); state.stream?.getTracks().forEach((track) => track.stop()); state.audioContext?.close();
  state.deviceReady = false;
  $("recordingBadge").textContent = "SESIÓN FINALIZADA"; $("recordingBadge").classList.remove("live");
  $("questionText").textContent = aborted ? "Sesión interrumpida" :
    (state.catalog.assignments.find((item) => item.assignment_id === $("assignment").value)?.assessment_mode === "concept_exam" ? "Gracias por explicar los conceptos." : "Gracias por explicar tu trabajo.");
  if (state.pendingMedia.length !== 2) {
    $("completionReceipt").classList.add("hidden");
    $("completionTitle").textContent = "Grabación incompleta";
    $("completionMessage").textContent = "No se generaron ambos archivos de grabación. Avisa a tu docente y repite la defensa; esta sesión no debe considerarse completa.";
    showStage("completionPanel");
    return;
  }
  await uploadPendingMedia();
}

async function openSurvey() {
  showStage("surveyPanel");
  try {
    const definition = await api("/api/survey");
    state.surveyItems = definition.items;
    $("surveyItems").replaceChildren(...definition.items.map(({ id, label }) => {
      const group = element("fieldset", undefined, "survey-item");
      group.append(element("legend", label));
      const scale = element("div", undefined, "survey-scale");
      for (let value = 1; value <= 5; value++) {
        const choice = element("label", undefined, "survey-choice");
        const input = document.createElement("input");
        input.type = "radio"; input.name = `survey-${id}`; input.value = String(value);
        choice.append(input, element("span", String(value)));
        scale.append(choice);
      }
      group.append(scale);
      return group;
    }));
    $("submitSurveyBtn").disabled = false;
  } catch (error) {
    status("surveyStatus", `${error.message} Pulsa «Enviar encuesta y terminar» para reintentar.`, true);
  }
}

async function submitSurvey() {
  if (!state.surveyItems.length) return openSurvey();
  const answers = {};
  for (const { id } of state.surveyItems) {
    const choice = document.querySelector(`input[name="survey-${id}"]:checked`);
    if (!choice) return status("surveyStatus", "Responde las siete afirmaciones antes de enviar.", true);
    answers[id] = Number(choice.value);
  }
  $("submitSurveyBtn").disabled = true;
  status("surveyStatus", "Guardando encuesta...");
  try {
    const saved = await post(`/api/sessions/${state.sessionId}/survey`, { answers, comment: $("surveyComment").value });
    const receipt = saved.receipt;
    if (receipt?.session_id) {
      $("receiptThanks").textContent = `Gracias, ${receipt.student_name}.`;
      $("receiptName").textContent = receipt.student_name;
      $("receiptStudentId").textContent = receipt.student_id;
      $("receiptCourse").textContent = receipt.course_title;
      $("receiptAssignment").textContent = receipt.assignment_title;
      $("receiptDate").textContent = new Date(receipt.registered_at).toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" });
      $("receiptFolio").textContent = receipt.session_id;
      $("completionReceipt").classList.remove("hidden");
    }
    $("completionTitle").textContent = "Actividad registrada";
    $("completionMessage").textContent = "Gracias por realizar la actividad. Conserva una captura de esta pantalla si necesitas mostrar al docente que terminaste. La valoración de aprendizaje se realiza después.";
    showStage("completionPanel");
  } catch (error) {
    status("surveyStatus", error.message, true);
    $("submitSurveyBtn").disabled = false;
  }
}
function sendEvent(value) { if (state.channel?.readyState !== "open") throw new Error("El canal de voz no está disponible."); state.channel.send(JSON.stringify(value)); }
function speakQuestion(question) {
  state.question = question; state.asking = true;
  state.questionVideoOffsetSeconds = state.recordingStartedAt === null ? null
    : Math.max(0, (performance.now() - state.recordingStartedAt) / 1000);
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
    const result = await post(`/api/sessions/${state.sessionId}/answer`, {
      question_id: questionId, text, video_offset_seconds: state.questionVideoOffsetSeconds
    });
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
  if (!state.submissionId || !$("consentRecording").checked || !$("consentAnalysis").checked) return status("startStatus", "Vuelve al consentimiento y acepta ambas condiciones antes de iniciar.", true);
  if (!devicesLive()) return status("startStatus", "La cámara o el micrófono ya no están disponibles. Vuelve a revisarlos.", true);
  $("startBtn").disabled = true;
  status("startStatus", "Iniciando la entrevista y la grabación...");
  try {
    const created = await post("/api/sessions", { submission_id: state.submissionId, submission_key: state.submissionKey, student_id: $("studentId").value.trim(),
      consent: { version: state.catalog.consent_version, recording: true, optional_analysis: $("consentAnalysis").checked } });
    state.sessionId = created.session_id; state.sessionKey = created.session_key || null; state.stopped = false; state.heardItems.clear();
    status("startStatus", "Conectando la voz...");
    await connectVoice(); stopMicMeter(); startRecording();
    showStage("interviewPanel");
    $("stopBtn").classList.remove("hidden");
    speakQuestion(created.question);
  } catch (error) { status("startStatus", error.message, true); $("startBtn").disabled = false;
    if (state.sessionId) post(`/api/sessions/${state.sessionId}/abort`, {}).catch(() => {});
    state.sessionId = null; state.sessionKey = null; state.pc?.close();
    await Promise.all([stopRecorder(state.videoRecorder), stopRecorder(state.audioRecorder)]);
    state.audioContext?.close(); state.audioContext = null;
    if (!devicesLive()) releasePreview(); }
}

$("course").onchange = updateCourse; $("assignment").onchange = updateAssignment;
$("uploadBtn").onclick = uploadSubmission; $("lookupBtn").onclick = lookup;
function updateConsentNext() { $("consentNextBtn").disabled = !$("consentRecording").checked || !$("consentAnalysis").checked; }
$("consentRecording").onchange = updateConsentNext;
$("consentAnalysis").onchange = updateConsentNext;
$("backToSubmissionBtn").onclick = () => showStage("studentPanel");
$("consentNextBtn").onclick = () => { if ($("consentRecording").checked && $("consentAnalysis").checked) showStage("devicePanel"); };
$("checkDevicesBtn").onclick = checkDevices;
$("backToConsentBtn").onclick = () => { releasePreview(); showStage("consentPanel"); };
$("deviceNextBtn").onclick = () => { if (devicesLive()) showStage("instructionsPanel"); else status("deviceStatus", "Vuelve a comprobar cámara y micrófono.", true); };
$("backToDevicesBtn").onclick = () => { showStage("devicePanel"); if (devicesLive() && !state.meterContext) startMicMeter(state.stream); };
$("startBtn").onclick = startInterview;
$("stopBtn").onclick = async () => { if (state.sessionId) await post(`/api/sessions/${state.sessionId}/abort`, {}); await finishInterview(true); };
$("retryMediaBtn").onclick = uploadPendingMedia;
window.addEventListener("beforeunload", (event) => {
  if (!state.pendingMedia.length) return;
  event.preventDefault();
  event.returnValue = "";
});
$("finishAnswerBtn").onclick = () => { const answer = state.answerBuffer.finish(); if (answer) submitAnswer(answer); };
$("manualBtn").onclick = () => { const text = $("manualAnswer").value.trim(); if (text) { $("manualAnswer").value = ""; state.answerBuffer.clear(); submitAnswer(text); } };
$("submitSurveyBtn").onclick = submitSurvey;
$("newInterviewBtn").onclick = () => window.location.assign("/");
try { const [catalog, storage] = await Promise.all([api("/api/catalog"), api("/api/storage-mode")]);
  state.catalog = catalog; state.storageMode = storage.mode;
  $("pilotBadge").textContent = storage.mode === "drive" ? "PILOTO EN LÍNEA" : "PILOTO LOCAL";
  if (storage.mode === "drive") {
    $("storageDisclosure").textContent = "La entrega, las respuestas y las grabaciones se conservarán en una carpeta privada de Google Drive administrada por el proyecto. El docente accede a los expedientes mediante una contraseña. Todavía no hay borrado automático. No se graba tu pantalla. Puedes interrumpir la entrevista; quedará registrada como interrumpida y sin valoración.";
  }
  selectOptions($("course"), state.catalog.courses.map((course) => ({ ...course, display_name: courseLabel(course) })), "course_id", "display_name"); updateCourse(); }
catch (error) { status("submissionStatus", error.message, true); }
