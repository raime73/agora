import { bestPreliminaryScore, compareInterviews, compareInterviewsForReview, estimatedRecordingDuration, formatDuration, hasOrientativeScore, pendingEvaluations, preliminaryScore, questionVideoPosition, studentKey } from "./interview-selection.js";

const $ = (id) => document.getElementById(id);
const state = { sessions: [], submissions: [], survey: null, catalog: null, storageMode: "local", selected: null, selectedStudent: null,
  batchRunning: false, stopAfterCurrent: false, editorCatalog: null, editorProposal: null, recognition: null };

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function status(message, error = false) {
  $("adminStatus").textContent = message;
  $("adminStatus").classList.toggle("error", error);
}
function editorStatus(message, error = false) {
  $("editorStatus").textContent = message;
  $("editorStatus").classList.toggle("error", error);
}
function showAdminUser(username) {
  $("adminUser").textContent = username && username !== "local" ? `Docente: ${username[0].toUpperCase()}${username.slice(1)}` : "";
  $("adminUser").classList.toggle("hidden", !$("adminUser").textContent);
}
async function api(url, options = {}) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || `Error ${response.status}`), { status: response.status });
  return data;
}
const post = (url, value) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(value) });
const date = (value) => value ? new Date(value).toLocaleString("es-MX") : "—";
const statusLabel = (value) => ({ completed: "Terminada", active: "En curso", aborted: "Interrumpida" }[value] || value);

function section(title) {
  const box = el("section", undefined, "detail-section");
  box.append(el("h3", title));
  return box;
}
function labelValue(label, value) {
  const p = el("p"); p.append(el("strong", `${label}: `), document.createTextNode(String(value ?? "—")));
  return p;
}
function submissionFor(session) { return state.submissions.find((item) => item.submission_id === session.submission_id); }
function courseLabel(course) { return course.code ? `${course.title} · ${course.code}` : course.title; }
function courseTitle(id) { const course = state.catalog?.courses.find((item) => item.course_id === id); return course ? courseLabel(course) : id; }
function assignmentTitle(id) { return state.catalog?.assignments.find((item) => item.assignment_id === id)?.title || id; }
function needsReview(session) { return Boolean(session.evaluation && (!session.teacher_review || session.teacher_review.status === "needs_followup")); }
function recordingLabel(session) { return session.media?.video ? "Video registrado" : session.media?.audio ? "Solo audio" : "Sin grabación"; }
function currentAssignmentVersion(session) {
  const assignmentId = submissionFor(session)?.assignment_id;
  return state.catalog?.assignments.find((item) => item.assignment_id === assignmentId)?.version || null;
}
function hasPreviousCriteria(session) {
  const current = currentAssignmentVersion(session);
  return Boolean(current && session.assignment_version && current !== session.assignment_version);
}
function durationLabel(session) {
  const seconds = estimatedRecordingDuration(session);
  return seconds === null ? "Duración no disponible" : `Duración aprox. ${formatDuration(seconds)}`;
}
function responseLabel(session) { return session.questions_asked
  ? `${session.answers_recorded || 0}/${session.questions_asked} respuestas`
  : "Sin preguntas registradas"; }
function evaluationLabel(session) {
  const score = preliminaryScore(session);
  const suffix = hasPreviousCriteria(session) ? " · Criterios anteriores" : "";
  if (score !== null) return (hasOrientativeScore(session)
    ? `Valoración IA · Score orientativo: ${score}/100 · Revisión obligatoria`
    : `Valoración IA · Score de IA: ${score}/100${session.evaluation.human_review_required ? " · Revisar" : ""}`) + suffix;
  return (session.evaluation ? "Valoración IA · Score pendiente de revisión" : session.status === "completed" ? "Valoración IA pendiente" : "Sin valoración IA") + suffix;
}

function editorAssignment() {
  return state.editorCatalog?.assignments.find((item) => item.assignment_id === $("editorAssignment").value);
}
function clearEditorProposal() {
  state.editorProposal = null;
  $("editorPreview").classList.add("hidden");
  $("editorPreview").replaceChildren();
}
function showCurrentCriteria() {
  clearEditorProposal();
  const assignment = editorAssignment();
  const box = $("editorCurrent"); box.replaceChildren();
  const details = $("activeCriteriaDetails");
  const content = $("activeCriteriaContent");
  content.replaceChildren();
  if (!assignment) {
    details.classList.add("hidden");
    $("teacherGuidance").value = "";
    return;
  }
  details.classList.remove("hidden");
  details.querySelector("summary").textContent = `Ver especificaciones activas · versión ${assignment.version}`;
  box.append(el("strong", `${assignment.title} · versión ${assignment.version}`));
  const list = el("ul");
  for (const item of assignment.criteria) list.append(el("li", `${item.label} · ${item.weight} %`));
  box.append(list);
  const revision = assignment.assessment_revision;
  content.append(el("p", revision?.updated_at
    ? `Última actualización: ${date(revision.updated_at)}`
    : "Especificación base de la actividad.", "muted"));
  content.append(el("h4", "Enfoque del docente"));
  content.append(el("p", revision?.teacher_text || "No se guardó texto docente adicional en esta versión."));
  content.append(el("h4", "Criterios y porcentajes"));
  for (const criterion of assignment.criteria) {
    const card = el("article", undefined, "active-criterion");
    card.append(el("h5", `${criterion.label} · ${criterion.weight} %`),
      labelValue("Qué debe demostrar el alumno", criterion.anchor),
      labelValue("Comprensión que se busca observar", criterion.core_understanding),
      labelValue("Por qué importa", criterion.why_relevant),
      labelValue("Enfoque de la pregunta", criterion.question_focus));
    content.append(card);
  }
  $("teacherGuidance").value = revision?.teacher_text || "";
  editorStatus("Escribe o dicta el enfoque que quieres aplicar a esta actividad.");
}
function populateEditorAssignments() {
  const courseId = $("editorCourse").value;
  const choices = state.editorCatalog?.assignments.filter((item) => item.course_id === courseId) || [];
  const selected = $("editorAssignment").value;
  $("editorAssignment").replaceChildren(...choices.map((item) => new Option(item.title, item.assignment_id)));
  if (choices.some((item) => item.assignment_id === selected)) $("editorAssignment").value = selected;
  showCurrentCriteria();
}
async function loadEditor() {
  editorStatus("Cargando criterios de las actividades...");
  try {
    const selectedCourse = $("editorCourse").value;
    state.editorCatalog = await api("/api/teacher/assignments");
    $("editorCourse").replaceChildren(...state.editorCatalog.courses.map((item) => new Option(courseLabel(item), item.course_id)));
    if (state.editorCatalog.courses.some((item) => item.course_id === selectedCourse)) $("editorCourse").value = selectedCourse;
    populateEditorAssignments();
  } catch (error) { editorStatus(error.message, true); }
}
function editorField(label, value, name, multiline = false) {
  const wrapper = el("label", label);
  const input = el(multiline ? "textarea" : "input");
  input.name = name;
  if (multiline) input.rows = 3;
  else if (name === "weight") { input.type = "number"; input.min = "1"; input.max = "100"; input.step = "1"; }
  input.value = value;
  wrapper.append(input);
  return wrapper;
}
function renderEditorPreview(proposal) {
  const box = $("editorPreview"); box.replaceChildren(); box.classList.remove("hidden");
  const heading = el("div", undefined, "editor-preview-header");
  heading.append(el("h3", `Propuesta para la versión ${proposal.next_version}`),
    el("p", proposal.summary || "Revisa cada criterio y ajusta los textos o pesos antes de activarla."));
  box.append(heading);
  const total = el("p", undefined, "editor-weight-total");
  box.append(total);
  const updateTotal = () => {
    const sum = [...box.querySelectorAll('input[name="weight"]')].reduce((value, input) => value + Number(input.value || 0), 0);
    total.textContent = `Suma de pesos: ${sum} % de 100 %`;
    total.classList.toggle("error", sum !== 100);
  };
  for (const criterion of proposal.criteria) {
    const card = el("article", undefined, "editor-criterion");
    card.dataset.criterionId = criterion.criterion_id;
    card.append(el("h4", criterion.criterion_id));
    const short = el("div", undefined, "grid two");
    short.append(editorField("Nombre del criterio", criterion.label, "label"),
      editorField("Peso (%)", criterion.weight, "weight"));
    card.append(short,
      editorField("Qué debe demostrar el alumno en su respuesta", criterion.anchor, "anchor", true),
      editorField("Comprensión que se busca observar", criterion.core_understanding, "core_understanding", true),
      editorField("Por qué importa", criterion.why_relevant, "why_relevant", true),
      editorField("Enfoque de la pregunta", criterion.question_focus, "question_focus", true));
    box.append(card);
  }
  box.querySelectorAll('input[name="weight"]').forEach((input) => input.addEventListener("input", updateTotal));
  updateTotal();
  const activate = el("button", `Activar versión ${proposal.next_version}`, "primary");
  activate.type = "button";
  activate.onclick = publishEditorPreview;
  box.append(activate, el("p", "Las entrevistas ya realizadas conservarán sus criterios originales y se marcarán como versión anterior.", "muted"));
}
function previewCriteria() {
  return [...$("editorPreview").querySelectorAll(".editor-criterion")].map((card) => {
    const value = (name) => card.querySelector(`[name="${name}"]`).value.trim();
    return { criterion_id: card.dataset.criterionId, label: value("label"), weight: Number(value("weight")),
      anchor: value("anchor"), core_understanding: value("core_understanding"),
      why_relevant: value("why_relevant"), question_focus: value("question_focus") };
  });
}
async function proposeEditorPreview() {
  const assignment = editorAssignment();
  const teacherText = $("teacherGuidance").value.trim();
  if (!assignment || teacherText.length < 20) return editorStatus("Selecciona una actividad y describe tu enfoque en al menos 20 caracteres.", true);
  $("proposeCriteriaBtn").disabled = true;
  clearEditorProposal(); editorStatus("La IA está interpretando el enfoque docente...");
  try {
    const proposal = await post(`/api/teacher/assignments/${assignment.assignment_id}/propose`, { teacher_text: teacherText });
    state.editorProposal = { ...proposal, teacherText, assignmentId: assignment.assignment_id };
    renderEditorPreview(proposal);
    editorStatus("Propuesta lista. Revisa y corrige los criterios antes de activarla.");
  } catch (error) { editorStatus(error.message, true); }
  finally { $("proposeCriteriaBtn").disabled = false; }
}
async function publishEditorPreview() {
  const proposal = state.editorProposal;
  if (!proposal || proposal.assignmentId !== $("editorAssignment").value) return editorStatus("Genera una propuesta para esta actividad.", true);
  if ($("teacherGuidance").value.trim() !== proposal.teacherText)
    return editorStatus("Cambió el texto docente. Vuelve a preparar la propuesta para incluir ese cambio.", true);
  const button = $("editorPreview").querySelector("button.primary");
  button.disabled = true; editorStatus("Activando la nueva versión...");
  try {
    const saved = await post(`/api/teacher/assignments/${proposal.assignmentId}/publish`, {
      base_hash: proposal.base_hash, teacher_text: proposal.teacherText, criteria: previewCriteria()
    });
    await loadOverview(); await loadEditor();
    editorStatus(`Versión ${saved.version} activa. Las valoraciones anteriores se identifican en los expedientes.`);
  } catch (error) { editorStatus(error.message, true); button.disabled = false; }
}
function toggleDictation() {
  if (state.recognition) { state.recognition.stop(); return; }
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return editorStatus("Este navegador no ofrece dictado. Puedes pegar o escribir el texto.", true);
  const recognition = new Recognition();
  recognition.lang = "es-MX"; recognition.continuous = true; recognition.interimResults = true;
  const original = $("teacherGuidance").value.trim();
  let finalText = "";
  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const phrase = event.results[i][0]?.transcript || "";
      if (event.results[i].isFinal) finalText += `${phrase} `;
      else interim += phrase;
    }
    $("teacherGuidance").value = [original, finalText.trim(), interim.trim()].filter(Boolean).join(" ");
  };
  recognition.onerror = (event) => editorStatus(`El dictado se detuvo: ${event.error}. Puedes continuar escribiendo.`, true);
  recognition.onend = () => { state.recognition = null; $("dictateGuidanceBtn").classList.remove("recording");
    $("dictateGuidanceBtn").setAttribute("aria-label", "Iniciar dictado"); $("dictateGuidanceBtn").title = "Dictar texto"; };
  try { recognition.start(); state.recognition = recognition; $("dictateGuidanceBtn").classList.add("recording");
    $("dictateGuidanceBtn").setAttribute("aria-label", "Detener dictado"); $("dictateGuidanceBtn").title = "Detener dictado";
    editorStatus("Dictando. Habla con calma y detén el dictado cuando termines."); }
  catch (error) { editorStatus(`No se pudo iniciar el dictado: ${error.message}`, true); }
}

function jumpToQuestion(video, session, turn) {
  const position = questionVideoPosition(session, turn, video.duration);
  if (!position) return status("No se pudo ubicar esta pregunta en el video.", true);
  const end = Number.isFinite(video.duration) ? Math.max(0, video.duration - 0.25) : position.seconds;
  video.currentTime = Math.min(position.seconds, end);
  video.scrollIntoView({ behavior: "smooth", block: "center" });
  video.play().catch(() => {});
  if (position.estimated) status("Video situado cerca del inicio de la pregunta. El tiempo de esta entrevista es aproximado.");
}

function renderBatchControls() {
  const count = pendingEvaluations(filteredSessions()).length;
  const button = $("evaluateAllBtn");
  button.textContent = `Valorar todas las pendientes (${count})`;
  button.disabled = state.batchRunning || count === 0;
  $("refreshBtn").disabled = state.batchRunning;
  $("stopBatchBtn").classList.toggle("hidden", !state.batchRunning);
  $("stopBatchBtn").disabled = state.stopAfterCurrent;
}

function populateFilters() {
  const course = $("courseFilter"), selectedCourse = course.value;
  course.replaceChildren(new Option("Todas las materias", "all"),
    ...(state.catalog?.courses || []).map((item) => new Option(courseLabel(item), item.course_id)));
  course.value = [...course.options].some((item) => item.value === selectedCourse) ? selectedCourse : "all";
  populateAssignmentFilter();
}
function populateAssignmentFilter() {
  const assignment = $("assignmentFilter"), selectedAssignment = assignment.value;
  const courseId = $("courseFilter").value;
  assignment.replaceChildren(new Option("Todas las actividades", "all"),
    ...(state.catalog?.assignments || []).filter((item) => courseId === "all" || item.course_id === courseId)
      .map((item) => new Option(item.title, item.assignment_id)));
  assignment.value = [...assignment.options].some((item) => item.value === selectedAssignment) ? selectedAssignment : "all";
}

function renderSummary() {
  const sessions = state.sessions;
  const cards = [
    ["Entrevistas", sessions.length],
    ["Terminadas", sessions.filter((item) => item.status === "completed").length],
    ["Por valorar", pendingEvaluations(sessions).length],
    ["Por revisar", sessions.filter(needsReview).length],
    ["Encuestas", state.survey?.responses || 0]
  ];
  $("summaryCards").replaceChildren(...cards.map(([label, count]) => {
    const card = el("article", undefined, "summary-card");
    card.append(el("strong", String(count)), el("span", label)); return card;
  }));
}

function filteredSessions() {
  const query = $("searchInput").value.trim().toLocaleLowerCase("es");
  const filter = $("statusFilter").value;
  const course = $("courseFilter").value, assignment = $("assignmentFilter").value;
  return state.sessions.filter((session) => {
    const submission = submissionFor(session);
    const haystack = [submission?.student_name, submission?.student_id, submission?.assignment_id, submission?.course_id, session.session_id]
      .join(" ").toLocaleLowerCase("es");
    const matches = !query || haystack.includes(query);
    if (!matches || (course !== "all" && submission?.course_id !== course) ||
      (assignment !== "all" && submission?.assignment_id !== assignment)) return false;
    if (filter === "completed") return session.status === "completed";
    if (filter === "pending") return pendingEvaluations([session]).length > 0;
    if (filter === "review") return needsReview(session);
    return true;
  }).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function studentGroups(rows = filteredSessions()) {
  const groups = new Map();
  for (const session of rows) {
    const submission = submissionFor(session), key = studentKey(submission);
    if (!groups.has(key)) groups.set(key, { key, name: submission?.student_name || "Estudiante sin identificar",
      studentId: submission?.student_id || "", sessions: [] });
    groups.get(key).sessions.push(session);
  }
  return [...groups.values()].sort((a, b) => {
    const mode = $("sortFilter").value;
    if (mode === "score") {
      const left = bestPreliminaryScore(a.sessions), right = bestPreliminaryScore(b.sessions);
      if (left !== null || right !== null) {
        if (left === null) return 1;
        if (right === null) return -1;
        if (left !== right) return right - left;
      }
    }
    if (mode !== "name") {
      const left = [...a.sessions].sort(compareInterviews)[0], right = [...b.sessions].sort(compareInterviews)[0];
      const evidence = compareInterviews(left, right);
      if (evidence) return evidence;
    }
    return a.name.localeCompare(b.name, "es");
  });
}

function resetDetail() {
  $("detailTitle").textContent = "Elige un estudiante";
  $("sessionDetail").replaceChildren(el("p", "Selecciona a un estudiante para ver sus entrevistas."));
  $("interviewPicker").replaceChildren();
}

function renderList() {
  const groups = studentGroups();
  $("studentCount").textContent = `${groups.length} estudiante(s) · ${groups.reduce((total, group) => total + group.sessions.length, 0)} entrevista(s)`;
  if (!groups.some((group) => group.key === state.selectedStudent)) {
    state.selectedStudent = null; state.selected = null; resetDetail();
  }
  if (!groups.length) { $("sessionList").replaceChildren(el("p", "No hay estudiantes para este filtro.", "muted")); return; }
  $("sessionList").replaceChildren(...groups.map((group) => {
    const button = el("button", undefined, `session-card student-card${group.key === state.selectedStudent ? " selected" : ""}`);
    button.type = "button";
    button.append(el("strong", group.name), el("small", group.studentId),
      el("small", `${group.sessions.length} entrevista(s) · ${group.sessions.filter((item) => item.status === "completed").length} terminada(s)`));
    const best = bestPreliminaryScore(group.sessions);
    const valued = group.sessions.filter((item) => item.status === "completed" && item.evaluation).length;
    if (best !== null) {
      const orientative = !group.sessions.some((item) => item.status === "completed" && item.evaluation?.score === best);
      button.append(el("small", `Mejor score de IA: ${best}/100${orientative ? " · orientativo" : ""} · ${valued} ${valued === 1 ? "valoración" : "valoraciones"} IA`));
    }
    else if (valued) button.append(el("small", `${valued} ${valued === 1 ? "valoración" : "valoraciones"} IA · Score pendiente de revisión`));
    button.onclick = () => selectStudent(group.key);
    return button;
  }));
}

function renderInterviewPicker() {
  const picker = $("interviewPicker"); picker.replaceChildren();
  const group = studentGroups().find((item) => item.key === state.selectedStudent);
  if (!group) return null;
  $("detailTitle").textContent = group.name;
  picker.append(el("h3", "Elige la entrevista"),
    el("p", $("sortFilter").value === "score"
      ? "Primero aparecen las entrevistas terminadas con mayor score de IA; los scores orientativos requieren revisión obligatoria. Sin score, se prioriza la evidencia disponible."
      : "La primera de cada actividad tiene el expediente más completo. El orden no representa una calificación.", "muted"));
  const byAssignment = new Map();
  for (const session of group.sessions) {
    const submission = submissionFor(session);
    const key = `${submission?.course_id || ""}:${submission?.assignment_id || ""}`;
    if (!byAssignment.has(key)) byAssignment.set(key, { submission, sessions: [] });
    byAssignment.get(key).sessions.push(session);
  }
  const activities = [...byAssignment.values()].sort((a, b) =>
    String(b.sessions[0].created_at).localeCompare(String(a.sessions[0].created_at)));
  let first = null;
  for (const activity of activities) {
    const box = el("section", undefined, "interview-group");
    box.append(el("h4", `${courseTitle(activity.submission?.course_id)} · ${assignmentTitle(activity.submission?.assignment_id)}`));
    const choices = el("div", undefined, "interview-options");
    const ordered = activity.sessions.sort($("sortFilter").value === "score" ? compareInterviewsForReview : compareInterviews);
    first ||= ordered[0];
    ordered.forEach((session, index) => {
      const button = el("button", undefined, `interview-choice${session.session_id === state.selected ? " selected" : ""}`);
      button.type = "button";
      const lead = index === 0 ? $("sortFilter").value === "score"
        ? hasOrientativeScore(session) ? "Mejor score orientativo · " : preliminaryScore(session) !== null ? "Mejor score de IA · " : session.evaluation ? "Primera para revisar · " : "Expediente más completo · "
        : "Expediente más completo · " : "";
      button.append(el("strong", `${lead}Intento ${session.attempt_number || "—"} · ${statusLabel(session.status)}`),
        el("small", date(session.created_at)),
        el("small", `${responseLabel(session)} · ${recordingLabel(session)}${session.survey ? " · Encuesta" : ""}`),
        el("small", evaluationLabel(session), preliminaryScore(session) !== null ? "interview-score" : ""));
      if (session.media?.video || session.media?.audio) button.append(el("small", durationLabel(session)));
      button.onclick = () => loadDetail(session.session_id);
      choices.append(button);
    });
    box.append(choices);
    picker.append(box);
  }
  return first;
}

function selectStudent(key) {
  state.selectedStudent = key; state.selected = null;
  renderList();
  const first = renderInterviewPicker();
  if (first) loadDetail(first.session_id);
}

function updateNavigation() {
  renderList();
  const first = renderInterviewPicker();
  renderBatchControls();
  if (state.selectedStudent && !filteredSessions().some((item) => item.session_id === state.selected)) {
    state.selected = null;
    if (first) loadDetail(first.session_id);
  }
}

function renderSurveySummary() {
  const box = $("surveySummary"); box.replaceChildren();
  const summary = state.survey;
  if (!summary?.responses) { box.append(el("p", "Todavía no hay encuestas respondidas.", "muted")); return; }
  box.append(el("p", `${summary.responses} encuesta(s). Escala de 1 a 5; en la última afirmación, un valor alto indica más nerviosismo.`));
  for (const item of summary.items) {
    const row = el("div", undefined, "survey-row");
    row.append(el("span", item.label), el("strong", item.mean == null ? "—" : `${item.mean}/5`));
    const bars = el("div", undefined, "survey-bars");
    for (const count of item.counts) {
      const bar = el("span"); bar.style.flex = String(count || 0.05); bar.title = `${count} respuesta(s)`; bars.append(bar);
    }
    row.append(bars); box.append(row);
  }
}

async function loadOverview() {
  status("Cargando entrevistas y encuestas...");
  try {
    const [data, survey, catalog, storage] = await Promise.all([api("/api/teacher/submissions"), api("/api/teacher/surveys"), api("/api/catalog"), api("/api/storage-mode")]);
    state.sessions = data.sessions; state.submissions = data.submissions; state.survey = survey; state.catalog = catalog; state.storageMode = storage.mode;
    populateFilters(); renderSummary(); updateNavigation(); renderSurveySummary();
    status(`${data.sessions.length} entrevista(s) y ${data.submissions.length} entrega(s) registradas.`);
  } catch (error) { status(error.message, true); }
}

async function evaluateAllPending() {
  if (state.batchRunning) return;
  const queue = pendingEvaluations(filteredSessions()).map((session) => session.session_id);
  if (!queue.length) return;
  const prompt = `Se valorarán ${queue.length} entrevista(s) terminada(s) y pendientes que coinciden con los filtros actuales. Cada valoración llama a OpenAI y puede generar un costo. Las ya valoradas no se repetirán. ¿Continuar?`;
  if (!window.confirm(prompt)) return;
  state.batchRunning = true; state.stopAfterCurrent = false; renderBatchControls();
  const progress = $("batchStatus"); progress.classList.remove("error");
  let done = 0, failure = null;
  const skipped = [];
  try {
    for (const sessionId of queue) {
      if (state.stopAfterCurrent) break;
      progress.textContent = `Valorando ${done + skipped.length + 1} de ${queue.length} · ${done} guardada(s). Puedes detener el lote después de la entrevista actual.`;
      try {
        const evaluation = await post(`/api/sessions/${sessionId}/evaluate`, {});
        const session = state.sessions.find((item) => item.session_id === sessionId);
        if (session) { session.evaluation = evaluation; session.teacher_review = null; }
        done++;
        renderSummary(); updateNavigation();
      } catch (error) {
        if (error.status === 409) { skipped.push(sessionId); continue; }
        failure = error; break;
      }
    }
  } finally {
    await loadOverview();
    if (state.selected && filteredSessions().some((item) => item.session_id === state.selected)) await loadDetail(state.selected);
    state.batchRunning = false; renderBatchControls();
    progress.classList.toggle("error", Boolean(failure));
    const omitted = skipped.length ? ` ${skipped.length} entrevista(s) no pudieron valorarse por datos incompletos; revísalas individualmente.` : "";
    progress.textContent = failure
      ? `Lote detenido tras ${done} de ${queue.length} valoración(es). ${failure.message} Puedes reanudar: se omitirán las ya guardadas.${omitted}`
      : state.stopAfterCurrent ? `Lote detenido: ${done} de ${queue.length} valoración(es) guardada(s). Puedes reanudar las pendientes.${omitted}`
        : `Lote terminado: ${done} valoración(es) guardada(s). Revisa las puntuaciones preliminares en las tarjetas.${omitted}`;
    state.stopAfterCurrent = false;
  }
}

function appendEvaluation(box, session) {
  const evaluation = session.evaluation;
  const responsesOnly = evaluation?.basis === "oral_responses_only" || (!evaluation && state.storageMode === "local");
  const pane = section(responsesOnly ? "Valoración IA de respuestas" : "Valoración IA de aprendizaje");
  if (responsesOnly) pane.append(el("p", "La IA valora únicamente lo que el estudiante explicó en la entrevista. El video, la voz y la entrega no aportan puntos a esta valoración.", "muted"));
  if (!evaluation) { pane.append(el("p", "Aún no se ha generado la valoración IA.", "muted")); box.append(pane); return; }
  const score = el("div", undefined, "score-box");
  const displayedScore = preliminaryScore(session);
  score.append(el("strong", displayedScore === null ? "Sin score" : `${displayedScore}/100`),
    el("span", hasOrientativeScore(session) ? "Score de IA orientativo · revisión obligatoria" :
      evaluation.human_review_required ? "Score de IA pendiente de revisión humana" : "Score de IA · preliminar"));
  pane.append(score, el("p", evaluation.summary || "Sin resumen."));
  if (hasOrientativeScore(session)) pane.append(el("p", "Score orientativo calculado con los niveles de rúbrica ya guardados. La alerta sobre la voz sigue vigente; el docente debe comprobar la entrevista antes de usar este número.", "review-alert"));
  if (evaluation.human_review_reasons?.length) {
    const alert = el("div", undefined, "review-alert");
    alert.append(el("strong", "Motivos para revisar"));
    const list = el("ul"); for (const reason of evaluation.human_review_reasons) list.append(el("li", reason));
    alert.append(list); pane.append(alert);
  }
  const rubric = new Map((session.assignment_snapshot?.oral_rubric || []).map((item) => [item.id, item]));
  for (const observation of evaluation.observations || []) {
    const criterion = rubric.get(observation.criterion_id);
    const card = el("article", undefined, "criterion-card");
    card.append(el("h4", `${criterion?.label || observation.criterion_id} · ${observation.not_observed ? "Sin evidencia suficiente" : `Nivel ${observation.level}/4`} · ${criterion?.weight || 0}%`));
    if (observation.student_quote) card.append(labelValue("Dijo", `“${observation.student_quote}”`));
    if (observation.artifact_quote) card.append(labelValue("Entrega", `“${observation.artifact_quote}”`));
    card.append(el("p", observation.reason || "Sin explicación registrada.")); pane.append(card);
  }
  const trace = el("details", undefined, "evaluation-trace");
  const traceBody = el("div", undefined, "evaluation-trace-body");
  traceBody.append(
    labelValue("Evidencia utilizada", responsesOnly ? "Solo las respuestas de la entrevista" : "Respuestas de la entrevista y contexto de la entrega"),
    labelValue("Fecha de la valoración", date(evaluation.created_at)),
    labelValue("Modelo de IA", evaluation.model || "No registrado"),
    labelValue("Alertas automáticas", evaluation.human_review_required ? "Sí; consulta los motivos indicados arriba" : "Ninguna registrada")
  );
  traceBody.append(el("p", "El score se calcula sumando el aporte de cada criterio: su peso multiplicado por el nivel alcanzado, de 0 a 4, dividido entre 4. Si falta evidencia, puede quedar pendiente.", "muted"));
  trace.append(el("summary", "Cómo se obtuvo esta valoración"), traceBody);
  pane.append(trace);
  if (session.teacher_review) pane.append(labelValue("Revisión docente", `${session.teacher_review.status === "reviewed" ? "Revisada" : "Necesita seguimiento"} · ${session.teacher_review.notes || "Sin notas"} · ${date(session.teacher_review.reviewed_at)}`));
  const form = el("div", undefined, "review-form");
  form.append(el("h4", "Registrar revisión docente"));
  const statusField = el("label", "Resultado de la revisión");
  const select = el("select");
  for (const [value, title] of [["reviewed", "Revisión concluida"], ["needs_followup", "Necesita seguimiento"]]) {
    const option = el("option", title); option.value = value; select.append(option);
  }
  select.value = session.teacher_review?.status || "reviewed";
  statusField.append(select);
  const noteField = el("label", "Notas para el expediente local");
  const notes = el("textarea"); notes.rows = 3; notes.maxLength = 2000; notes.value = session.teacher_review?.notes || "";
  noteField.append(notes);
  const save = el("button", "Guardar revisión", "secondary"); save.type = "button";
  save.onclick = async () => {
    save.disabled = true; status("Guardando revisión...");
    try { await post(`/api/teacher/sessions/${session.session_id}/review`, { status: select.value, notes: notes.value });
      await loadOverview();
      if (filteredSessions().some((item) => item.session_id === session.session_id)) await loadDetail(session.session_id); }
    catch (error) { status(error.message, true); save.disabled = false; }
  };
  form.append(statusField, noteField, save); pane.append(form); box.append(pane);
}

function appendSurvey(box, session) {
  const pane = section("Encuesta final");
  if (!session.survey) { pane.append(el("p", "Sin encuesta respondida.", "muted")); box.append(pane); return; }
  const labels = new Map((state.survey?.items || []).map((item) => [item.id, item.label]));
  for (const [id, value] of Object.entries(session.survey.answers)) {
    const row = el("div", undefined, "survey-answer");
    row.append(el("span", labels.get(id) || id), el("strong", ` ${value}/5`)); pane.append(row);
  }
  if (session.survey.comment) pane.append(labelValue("Comentario", session.survey.comment));
  pane.append(el("p", "Estas respuestas no forman parte de la nota.", "muted"));
  box.append(pane);
}

async function loadDetail(sessionId) {
  const summary = state.sessions.find((item) => item.session_id === sessionId);
  if (!summary || !filteredSessions().some((item) => item.session_id === sessionId)) return;
  state.selectedStudent = studentKey(submissionFor(summary));
  state.selected = sessionId; renderList(); renderInterviewPicker(); status("Cargando evidencia...");
  try {
    const { session, submission } = await api(`/api/teacher/sessions/${sessionId}`);
    if (state.selected !== sessionId) return;
    $("detailTitle").textContent = submission.student_name || "Entrevista";
    const box = $("sessionDetail"); box.replaceChildren();
    const intro = section("Expediente");
    intro.append(labelValue("Materia", courseTitle(submission.course_id)), labelValue("Actividad", assignmentTitle(submission.assignment_id)),
      labelValue("Matrícula", submission.student_id), labelValue("Estado", statusLabel(session.status)),
      labelValue("Versión del encargo", session.assignment_version), labelValue("Entrevista", date(session.created_at)));
    if (submission.withdrawn_at) intro.append(labelValue("Estado de la entrega", `Retirada por el estudiante · ${date(submission.withdrawn_at)}`));
    if (session.attempt_number) intro.append(labelValue("Intento", `${session.attempt_number} de ${session.attempt_limit}`));
    if (submission.axis) intro.append(labelValue("Variante", submission.axis));
    if (hasPreviousCriteria(session)) intro.append(el("p",
      `Esta entrevista y su valoración usan los criterios del JSON versión ${session.assignment_version}. La versión vigente es ${currentAssignmentVersion(session)}. Revisa el cambio antes de comparar puntuaciones o aplicar los criterios nuevos; esta entrevista puede no haber preguntado los temas modificados.`, "review-alert"));
    if (session.status === "completed") {
      const actions = el("div", undefined, "actions");
      const evaluate = el("button", state.storageMode === "local"
        ? (session.evaluation ? "Volver a valorar respuestas con IA" : "Valorar respuestas con IA")
        : (session.evaluation ? "Volver a valorar" : "Generar valoración"), "primary");
      evaluate.type = "button";
      evaluate.onclick = async () => { evaluate.disabled = true; status("Analizando la comprensión demostrada...");
        try { await post(`/api/sessions/${sessionId}/evaluate`, {}); await loadOverview();
          if (filteredSessions().some((item) => item.session_id === sessionId)) await loadDetail(sessionId); }
        catch (error) { status(error.message, true); evaluate.disabled = false; } };
      actions.append(evaluate);
      intro.append(actions);
    }
    box.append(intro);
    appendEvaluation(box, session);
    const oral = section("Preguntas y respuestas");
    let videoPlayer = null;
    const turns = session.turns || [];
    const answers = turns.filter((turn) => turn.speaker === "student");
    const usedAnswers = new Set();
    let questionNumber = 0;
    for (const turn of turns.filter((item) => item.speaker === "agora")) {
      questionNumber++;
      const row = el("div", undefined, "question-row");
      const item = el("details", undefined, "question-item");
      item.append(el("summary", `Pregunta ${questionNumber}. ${turn.text}`));
      const answer = answers.find((candidate) => candidate.question_id === turn.question_id && !usedAnswers.has(candidate));
      if (answer) usedAnswers.add(answer);
      const body = el("div", undefined, "question-answer");
      body.append(el("b", "Respuesta del estudiante"), el("p", answer?.text || "Sin respuesta registrada."));
      item.append(body);
      row.append(item);
      if (session.media?.video) {
        const link = el("button", "Ir al video", "video-jump");
        link.type = "button";
        link.title = turn.video_offset_seconds == null ? "Ir al momento aproximado de esta pregunta" : "Ir al inicio de esta pregunta";
        link.onclick = () => videoPlayer && jumpToQuestion(videoPlayer, session, turn);
        row.append(link);
      }
      oral.append(row);
    }
    for (const answer of answers.filter((item) => !usedAnswers.has(item))) {
      const row = el("div", undefined, "turn");
      row.append(el("b", "Respuesta sin pregunta asociada"), el("span", answer.text));
      oral.append(row);
    }
    box.append(oral);
    if (submission.original_filename) {
      const work = section("Trabajo entregado");
      const source = el("details"); source.append(el("summary", `${submission.original_filename} · ver texto extraído`), el("pre", submission.extracted_text)); work.append(source);
      if (state.storageMode === "local" && submission.drive_file_id) {
        const link = el("a", "Descargar archivo original"); link.href = `/api/teacher/file/${submission.submission_id}/report`; work.append(link);
      }
      if (submission.individual_log_text) { const log = el("details"); log.append(el("summary", "Ver bitácora individual"), el("pre", submission.individual_log_text)); work.append(log); }
      if (state.storageMode === "local" && submission.individual_drive_file_id) {
        const link = el("a", "Descargar bitácora original"); link.href = `/api/teacher/file/${submission.submission_id}/individual`; work.append(link);
      }
      box.append(work);
    }
    const media = section("Grabación y señales");
    if (session.media?.video || session.media?.audio) {
      const kind = session.media.video && session.media.audio ? "video y audio" : session.media.video ? "video" : "audio";
      const seconds = estimatedRecordingDuration(session);
      media.append(labelValue(`Duración estimada de ${kind}`, seconds === null ? "No disponible" : formatDuration(seconds)));
      if (seconds !== null) media.append(el("p", "Estimación basada en el inicio y cierre registrados de la entrevista; puede diferir del tiempo mostrado por el reproductor.", "muted"));
    }
    if (session.media?.video) { const video = el("video"); video.controls = true; video.preload = "metadata"; video.src = `/api/teacher/video/${sessionId}`; videoPlayer = video; media.append(video);
      if (session.media.video.recovered_from_drive) media.append(el("p", "Video recuperado de Drive por el folio de sesión; la confirmación original de carga no quedó registrada.", "muted")); }
    else { media.append(el("p", "No se recibió video de esta entrevista.", "muted"));
      if (state.storageMode === "local" && session.media?.audio) {
        const audio = el("audio"); audio.controls = true; audio.preload = "metadata"; audio.src = `/api/teacher/audio/${sessionId}`;
        media.append(el("p", "Se conserva la pista de audio del estudiante:", "muted"), audio);
      }
    }
    if (state.storageMode === "local" && session.status === "completed" && session.media?.video && session.consent?.optional_analysis === true) {
      const analyze = el("button", session.multimodal ? "Volver a analizar video y voz" : "Analizar video y voz", "secondary");
      analyze.type = "button";
      analyze.onclick = async () => { analyze.disabled = true; status("Procesando señales de video y voz...");
        try { await post(`/api/sessions/${sessionId}/analyze`, {}); await loadDetail(sessionId); }
        catch (error) { status(error.message, true); analyze.disabled = false; } };
      media.append(analyze, el("p", "Análisis exploratorio independiente de la valoración académica; no modifica la nota.", "muted"));
    }
    if (session.multimodal) { const details = el("details"); details.append(el("summary", "Ver análisis exploratorio de señales"), el("pre", JSON.stringify(session.multimodal, null, 2))); media.append(details); }
    if (state.storageMode === "drive") media.append(el("p", "La grabación fue autorizada. Ágora en línea todavía no realiza análisis facial y vocal, por lo que no solicitó ese permiso adicional.", "muted"));
    else if (!session.consent?.optional_analysis) media.append(el("p", session.consent?.storage_mode === "drive"
      ? "Esta entrevista en línea autorizó la grabación, pero la versión usada no solicitó permiso específico para el análisis facial y vocal. Por eso ese análisis no está habilitado para esta sesión."
      : "La grabación se autorizó, pero esta sesión no registra permiso para el análisis facial y vocal. Ese análisis no está habilitado.", "muted"));
    box.append(media);
    appendSurvey(box, session);
    status("Expediente cargado.");
  } catch (error) { status(error.message, true); }
}

$("refreshBtn").onclick = loadOverview;
$("evaluateAllBtn").onclick = evaluateAllPending;
$("stopBatchBtn").onclick = () => { state.stopAfterCurrent = true; renderBatchControls(); $("batchStatus").textContent = "Se detendrá al concluir la valoración actual."; };
$("searchInput").oninput = updateNavigation;
$("courseFilter").onchange = () => { populateAssignmentFilter(); updateNavigation(); };
$("assignmentFilter").onchange = updateNavigation;
$("statusFilter").onchange = updateNavigation;
$("sortFilter").onchange = updateNavigation;
$("criteriaEditor").ontoggle = () => { if ($("criteriaEditor").open && !state.editorCatalog) loadEditor(); };
$("editorCourse").onchange = populateEditorAssignments;
$("editorAssignment").onchange = showCurrentCriteria;
$("dictateGuidanceBtn").onclick = toggleDictation;
$("proposeCriteriaBtn").onclick = proposeEditorPreview;
$("adminLoginForm").onsubmit = async (event) => {
  event.preventDefault();
  $("loginStatus").textContent = "Comprobando acceso...";
  try {
    const login = await post("/api/teacher/login", { username: $("adminUsername").value, password: $("adminPassword").value });
    $("adminPassword").value = "";
    showAdminUser(login.username);
    $("adminLogin").classList.add("hidden"); $("adminDashboard").classList.remove("hidden");
    $("logoutBtn").classList.remove("hidden");
    await loadOverview();
  } catch (error) { $("loginStatus").textContent = error.message; }
};
$("logoutBtn").onclick = async () => {
  await post("/api/teacher/logout", {});
  state.sessions = []; state.submissions = []; state.selected = null; state.selectedStudent = null;
  state.editorCatalog = null; showAdminUser(null);
  $("adminDashboard").classList.add("hidden"); $("adminLogin").classList.remove("hidden");
  $("logoutBtn").classList.add("hidden");
};
try {
  const account = await api("/api/teacher/me");
  showAdminUser(account.username);
  $("adminDashboard").classList.remove("hidden"); $("logoutBtn").classList.remove("hidden");
  await loadOverview();
} catch (error) {
  $("adminLogin").classList.remove("hidden");
  if (error.status !== 401) $("loginStatus").textContent = error.message;
}
