const $ = (id) => document.getElementById(id);
const state = { sessions: [], submissions: [], survey: null, catalog: null, storageMode: "local", selected: null };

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
function courseTitle(id) { return state.catalog?.courses.find((item) => item.course_id === id)?.title || id; }
function assignmentTitle(id) { return state.catalog?.assignments.find((item) => item.assignment_id === id)?.title || id; }
function needsReview(session) { return Boolean(session.evaluation && (!session.teacher_review || session.teacher_review.status === "needs_followup")); }

function renderSummary() {
  const sessions = state.sessions;
  const cards = [
    ["Entrevistas", sessions.length],
    ["Terminadas", sessions.filter((item) => item.status === "completed").length],
    ["Por valorar", sessions.filter((item) => item.status === "completed" && !item.evaluation).length],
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
  return state.sessions.filter((session) => {
    const submission = submissionFor(session);
    const haystack = [submission?.student_name, submission?.student_id, submission?.assignment_id, submission?.course_id, session.session_id]
      .join(" ").toLocaleLowerCase("es");
    const matches = !query || haystack.includes(query);
    if (!matches) return false;
    if (filter === "completed") return session.status === "completed";
    if (filter === "pending") return session.status === "completed" && !session.evaluation;
    if (filter === "review") return needsReview(session);
    return true;
  }).sort((a, b) => b.created_at.localeCompare(a.created_at));
}

function renderList() {
  const rows = filteredSessions();
  if (!rows.length) { $("sessionList").replaceChildren(el("p", "No hay entrevistas para este filtro.", "muted")); return; }
  $("sessionList").replaceChildren(...rows.map((session) => {
    const submission = submissionFor(session);
    const button = el("button", undefined, `session-card${session.session_id === state.selected ? " selected" : ""}`);
    button.type = "button";
    const result = session.evaluation?.score == null ? (session.evaluation ? "Valoración por revisar" : "Sin valorar") : `${session.evaluation.score}/100`;
    button.append(el("strong", submission?.student_name || "Estudiante sin identificar"),
      el("small", `${courseTitle(submission?.course_id) || "Materia"} · ${date(session.created_at)}`),
      el("small", `${statusLabel(session.status)} · ${result}${session.survey ? " · Encuesta" : ""}`));
    button.onclick = () => loadDetail(session.session_id);
    return button;
  }));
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
    renderSummary(); renderList(); renderSurveySummary();
    status(`${data.sessions.length} entrevista(s) y ${data.submissions.length} entrega(s) registradas.`);
  } catch (error) { status(error.message, true); }
}

function appendEvaluation(box, session) {
  const evaluation = session.evaluation;
  const pane = section("Valoración de aprendizaje");
  if (!evaluation) { pane.append(el("p", "Aún no se ha generado la valoración preliminar.", "muted")); box.append(pane); return; }
  const score = el("div", undefined, "score-box");
  score.append(el("strong", evaluation.score == null ? "Pendiente" : `${evaluation.score}/100`),
    el("span", evaluation.human_review_required ? "Requiere revisión humana" : "Valoración preliminar"));
  pane.append(score, el("p", evaluation.summary || "Sin resumen."));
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
  const raw = el("details"); raw.append(el("summary", "Ver salida auditable completa"), el("pre", JSON.stringify(evaluation, null, 2))); pane.append(raw);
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
      await loadOverview(); await loadDetail(session.session_id); }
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
  state.selected = sessionId; renderList(); status("Cargando evidencia...");
  try {
    const { session, submission } = await api(`/api/teacher/sessions/${sessionId}`);
    if (state.selected !== sessionId) return;
    $("detailTitle").textContent = submission.student_name || "Entrevista";
    const box = $("sessionDetail"); box.replaceChildren();
    const intro = section("Expediente");
    intro.append(labelValue("Materia", courseTitle(submission.course_id)), labelValue("Actividad", assignmentTitle(submission.assignment_id)),
      labelValue("Matrícula", submission.student_id), labelValue("Estado", statusLabel(session.status)),
      labelValue("Versión del encargo", session.assignment_version), labelValue("Entrevista", date(session.created_at)));
    if (session.attempt_number) intro.append(labelValue("Intento", `${session.attempt_number} de ${session.attempt_limit}`));
    if (submission.axis) intro.append(labelValue("Variante", submission.axis));
    if (session.status === "completed") {
      const actions = el("div", undefined, "actions");
      const evaluate = el("button", session.evaluation ? "Volver a valorar" : "Generar valoración", "primary");
      evaluate.type = "button";
      evaluate.onclick = async () => { evaluate.disabled = true; status("Analizando la comprensión demostrada...");
        try { await post(`/api/sessions/${sessionId}/evaluate`, {}); await loadOverview(); await loadDetail(sessionId); }
        catch (error) { status(error.message, true); evaluate.disabled = false; } };
      actions.append(evaluate);
      if (state.storageMode === "local" && session.media?.video && session.consent?.optional_analysis) {
        const analyze = el("button", "Analizar señales opcionales", "secondary"); analyze.type = "button";
        analyze.onclick = async () => { analyze.disabled = true; status("Procesando señales de video y voz...");
          try { await post(`/api/sessions/${sessionId}/analyze`, {}); await loadDetail(sessionId); }
          catch (error) { status(error.message, true); analyze.disabled = false; } };
        actions.append(analyze);
      }
      intro.append(actions);
    }
    box.append(intro);
    appendEvaluation(box, session);
    const oral = section("Preguntas y respuestas");
    for (const turn of session.turns || []) {
      const row = el("div", undefined, `turn${turn.speaker === "agora" ? " agora" : ""}`);
      row.append(el("b", turn.speaker === "agora" ? "Ágora" : "Estudiante"), el("span", turn.text)); oral.append(row);
    }
    box.append(oral);
    if (submission.original_filename) {
      const work = section("Trabajo entregado");
      const source = el("details"); source.append(el("summary", `${submission.original_filename} · ver texto extraído`), el("pre", submission.extracted_text)); work.append(source);
      if (submission.individual_log_text) { const log = el("details"); log.append(el("summary", "Ver bitácora individual"), el("pre", submission.individual_log_text)); work.append(log); }
      box.append(work);
    }
    const media = section("Grabación y señales");
    if (session.media?.video) { const video = el("video"); video.controls = true; video.preload = "metadata"; video.src = `/api/teacher/video/${sessionId}`; media.append(video); }
    else media.append(el("p", "No hay video guardado para esta sesión.", "muted"));
    if (session.multimodal) { const details = el("details"); details.append(el("summary", "Ver análisis exploratorio de señales"), el("pre", JSON.stringify(session.multimodal, null, 2))); media.append(details); }
    if (state.storageMode === "drive") media.append(el("p", "La grabación fue autorizada. Ágora en línea todavía no realiza análisis facial y vocal, por lo que no solicitó ese permiso adicional.", "muted"));
    else if (!session.consent?.optional_analysis) media.append(el("p", "El estudiante no autorizó el análisis facial y vocal opcional.", "muted"));
    box.append(media);
    appendSurvey(box, session);
    status("Expediente cargado.");
  } catch (error) { status(error.message, true); }
}

$("refreshBtn").onclick = loadOverview;
$("searchInput").oninput = renderList;
$("statusFilter").onchange = renderList;
$("adminLoginForm").onsubmit = async (event) => {
  event.preventDefault();
  $("loginStatus").textContent = "Comprobando acceso...";
  try {
    await post("/api/teacher/login", { password: $("adminPassword").value });
    $("adminPassword").value = "";
    $("adminLogin").classList.add("hidden"); $("adminDashboard").classList.remove("hidden");
    $("logoutBtn").classList.remove("hidden");
    await loadOverview();
  } catch (error) { $("loginStatus").textContent = error.message; }
};
$("logoutBtn").onclick = async () => {
  await post("/api/teacher/logout", {});
  state.sessions = []; state.submissions = []; state.selected = null;
  $("adminDashboard").classList.add("hidden"); $("adminLogin").classList.remove("hidden");
  $("logoutBtn").classList.add("hidden");
};
try {
  await api("/api/teacher/me");
  $("adminDashboard").classList.remove("hidden"); $("logoutBtn").classList.remove("hidden");
  await loadOverview();
} catch (error) {
  $("adminLogin").classList.remove("hidden");
  if (error.status !== 401) $("loginStatus").textContent = error.message;
}
