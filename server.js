import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DATA, ROOT, catalog, hash, id, isId, loadEnv, readJson, safeText, sessionPath, submissionPath, validateAssignment, writeJson } from "./lib/core.js";
import { considerFollowup, createRealtimeCall, evaluateInterview, planInterview } from "./lib/ai.js";
import { CONSENT_VERSION, recordConsent } from "./lib/consent.js";
import { SURVEY_ITEMS, SURVEY_VERSION, summarizeSurveys, validateSurvey } from "./lib/survey.js";

const exec = promisify(execFile);
await loadEnv();
const PORT = Number(process.env.AGORA_PORT || 3100);
const HOST = "127.0.0.1";
const PYTHON = process.env.AGORA_PYTHON || await fs.access(path.join(ROOT, ".venv", "bin", "python3")).then(
  () => path.join(ROOT, ".venv", "bin", "python3"), () => "python3");
const CATALOG = await catalog();
for (const assignment of CATALOG.assignments) validateAssignment(assignment, CATALOG.courses.find((course) => course.course_id === assignment.course_id));

function json(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(value));
}
function error(res, status, message) { json(res, status, { error: message }); }
function routeParts(req) { return new URL(req.url, `http://${HOST}:${PORT}`).pathname.split("/").filter(Boolean); }
async function body(req, limit = 20 * 1024 * 1024) {
  const chunks = []; let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > limit) throw Object.assign(new Error("Archivo o solicitud demasiado grande."), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function inputJson(req, limit) {
  try { return JSON.parse((await body(req, limit)).toString("utf8")); }
  catch (cause) { if (cause.status) throw cause; throw Object.assign(new Error("JSON inválido."), { status: 400 }); }
}
function configured(courseId, assignmentId, teacherId) {
  const course = CATALOG.courses.find((item) => item.course_id === courseId);
  const assignment = CATALOG.assignments.find((item) => item.assignment_id === assignmentId && item.course_id === courseId);
  const instructor = course?.instructors?.find((item) => item.id === teacherId);
  if (!course || !assignment || !instructor) throw Object.assign(new Error("Materia, actividad o docente no encontrados."), { status: 400 });
  return { course, assignment, instructor };
}
function assignmentForSession(session, submission) {
  if (session.assignment_snapshot) {
    if (hash(JSON.stringify(session.assignment_snapshot)) !== session.assignment_hash) throw Object.assign(
      new Error("La copia de la actividad no coincide con la versión registrada en la entrevista."), { status: 409 });
    return session.assignment_snapshot;
  }
  const { assignment } = configured(submission.course_id, submission.assignment_id, submission.teacher_id);
  if (hash(JSON.stringify(assignment)) !== session.assignment_hash) throw Object.assign(
    new Error("La actividad cambió desde esta entrevista; se requiere revisión docente de la versión original."), { status: 409 });
  return assignment;
}
async function listStored(dir) {
  try { return await Promise.all((await fs.readdir(dir)).filter((name) => name.endsWith(".json")).map((name) => readJson(path.join(dir, name)))); }
  catch (cause) { if (cause.code === "ENOENT") return []; throw cause; }
}
async function extractText(filePath, ext) {
  if (ext === ".txt" || ext === ".md") return fs.readFile(filePath, "utf8");
  if (ext === ".pdf") {
    try { const { stdout } = await exec("pdftotext", ["-layout", filePath, "-"], { maxBuffer: 6 * 1024 * 1024, timeout: 30000 }); return stdout; }
    catch { throw Object.assign(new Error("No se pudo leer el PDF. Comprueba que pdftotext esté instalado y que el PDF tenga texto seleccionable."), { status: 422 }); }
  }
  throw Object.assign(new Error("Formato admitido: PDF, TXT o Markdown."), { status: 400 });
}
function publicCatalog() {
  return { consent_version: CONSENT_VERSION, courses: CATALOG.courses.map(({ course_id, title, code, instructors }) => ({ course_id, title, code, instructors })),
    assignments: CATALOG.assignments.map(({ assignment_id, course_id, title, case_study, axes, version, modality, artifact_expectations }) =>
      ({ assignment_id, course_id, title, case_study, axes, version, modality, artifact_expectations })) };
}
async function createSubmission(req, res) {
  const input = await inputJson(req, 36 * 1024 * 1024);
  const { assignment } = configured(input.course_id, input.assignment_id, input.teacher_id);
  const studentId = safeText(input.student_id, 70);
  const studentName = safeText(input.student_name, 120);
  const team = safeText(input.team, 120) || (assignment.artifact_expectations.report.scope === "team" ? "" : studentName);
  const axis = safeText(input.axis, 150);
  if (!studentId || !studentName || !team || !assignment.axes.includes(axis)) return error(res, 400, "Completa matrícula, nombre, equipo y eje asignado.");
  if (!input.file?.name || !input.file?.base64) return error(res, 400, "Adjunta el trabajo en PDF, TXT o Markdown.");
  const extension = path.extname(String(input.file.name)).toLowerCase();
  if (![".pdf", ".txt", ".md"].includes(extension)) return error(res, 400, "Formato admitido: PDF, TXT o Markdown.");
  const bytes = Buffer.from(input.file.base64, "base64");
  if (!bytes.length || bytes.length > 12 * 1024 * 1024) return error(res, 413, "El archivo debe medir entre 1 byte y 12 MB.");
  if (extension === ".pdf" && bytes.subarray(0, 5).toString() !== "%PDF-") return error(res, 400, "El archivo no parece un PDF válido.");
  const log = input.individual_file;
  if (assignment.artifact_expectations.individual_log.required && !log) return error(res, 400, "Adjunta el archivo individual requerido para esta actividad.");
  const logExtension = log ? path.extname(String(log.name || "")).toLowerCase() : null;
  if (log && (![".pdf", ".txt", ".md"].includes(logExtension) || !log.base64)) return error(res, 400, "La bitácora debe ser PDF, TXT o Markdown.");
  const logBytes = log ? Buffer.from(log.base64, "base64") : null;
  if (log && (!logBytes.length || logBytes.length > 12 * 1024 * 1024)) return error(res, 413, "La bitácora debe medir entre 1 byte y 12 MB.");
  if (logExtension === ".pdf" && logBytes.subarray(0, 5).toString() !== "%PDF-") return error(res, 400, "La bitácora no parece un PDF válido.");
  const submissionId = id();
  const dir = path.join(DATA, "files", submissionId);
  await fs.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `work${extension}`);
  await fs.writeFile(filePath, bytes, { mode: 0o600 });
  let extracted, logExtracted = "";
  try {
    extracted = await extractText(filePath, extension);
    if (log) {
      const logPath = path.join(dir, `individual-log${logExtension}`);
      await fs.writeFile(logPath, logBytes, { mode: 0o600 });
      logExtracted = await extractText(logPath, logExtension);
    }
  }
  catch (cause) { await fs.rm(dir, { recursive: true, force: true }); throw cause; }
  const text = safeText(extracted, 50000);
  if (text.length < 100) { await fs.rm(dir, { recursive: true, force: true }); return error(res, 422, "Se extrajo muy poco texto. Si el PDF está escaneado, agrega una versión con texto seleccionable."); }
  const logText = safeText(logExtracted, 25000);
  if (log && logText.length < 30) { await fs.rm(dir, { recursive: true, force: true }); return error(res, 422, "Se extrajo muy poco texto de la bitácora individual."); }
  const submission = { submission_id: submissionId, created_at: new Date().toISOString(),
    course_id: input.course_id, assignment_id: input.assignment_id, assignment_version: assignment.version,
    teacher_id: input.teacher_id, student_id: studentId, student_name: studentName, team, axis,
    original_filename: path.basename(input.file.name).slice(0, 200), file_sha256: hash(bytes), file_extension: extension,
    extraction_chars: text.length, extracted_text: text, extraction_warning: extracted.length > 50000 ? "Texto truncado a 50 000 caracteres." : null,
    individual_log_filename: log ? path.basename(log.name).slice(0, 200) : null,
    individual_log_chars: logText.length, individual_log_text: logText,
    individual_log_warning: logExtracted.length > 25000 ? "Bitácora truncada a 25 000 caracteres." : null };
  await writeJson(submissionPath(submissionId), submission);
  json(res, 201, { submission_id: submissionId, student_name: studentName, extraction_chars: text.length,
    warning: [submission.extraction_warning, submission.individual_log_warning].filter(Boolean).join(" ") || null,
    individual_log_chars: logText.length, next: "Inicia la defensa oral." });
}
async function lookupSubmission(req, res) {
  const input = await inputJson(req);
  configured(input.course_id, input.assignment_id, input.teacher_id);
  const matches = (await listStored(path.join(DATA, "submissions")))
    .filter((item) => item.student_id === safeText(input.student_id, 70) && item.student_name.toLocaleLowerCase("es") === safeText(input.student_name, 120).toLocaleLowerCase("es") &&
      item.course_id === input.course_id && item.assignment_id === input.assignment_id && item.teacher_id === input.teacher_id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  json(res, 200, { submissions: matches.map(({ submission_id, created_at, team, axis, original_filename }) => ({ submission_id, created_at, team, axis, original_filename })) });
}
async function startSession(req, res) {
  const input = await inputJson(req);
  const consent = recordConsent(input.consent);
  if (!isId(input.submission_id)) return error(res, 400, "Entrega inválida.");
  const submission = await readJson(submissionPath(input.submission_id));
  if (safeText(input.student_id, 70) !== submission.student_id) return error(res, 403, "La matrícula no corresponde a la entrega.");
  const { assignment } = configured(submission.course_id, submission.assignment_id, submission.teacher_id);
  const plan = await planInterview(assignment, submission);
  const sessionId = id();
  const first = plan[0];
  const session = { session_id: sessionId, submission_id: submission.submission_id, consent,
    created_at: new Date().toISOString(), status: "active", assignment_version: assignment.version,
    assignment_hash: hash(JSON.stringify(assignment)), assignment_snapshot: structuredClone(assignment), models: {
      realtime: process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2",
      planning: process.env.OPENAI_PLANNING_MODEL || "gpt-6-sol",
      evaluation: process.env.OPENAI_EVALUATION_MODEL || "gpt-6-sol",
      transcription: "gpt-live-transcribe"
    }, plan_version: "agora-interview-plan-v1", plan, base_index: 0, followups_total: 0, followups_by_criterion: {},
    current_question: first, turns: [{ speaker: "agora", question_id: first.id, criterion_id: first.criterion_id, text: first.question, at: new Date().toISOString() }],
    spoken: [], media: {}, evaluation: null, multimodal: null, survey: null, teacher_review: null };
  await writeJson(sessionPath(sessionId), session);
  json(res, 201, { session_id: sessionId, question: first, planned_topics: plan.length,
    realtime_model: process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2" });
}
async function answerQuestion(req, res, sessionId) {
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const input = await inputJson(req);
  const session = await readJson(sessionPath(sessionId));
  if (session.status !== "active") return error(res, 409, "La sesión ya terminó.");
  if (input.question_id !== session.current_question.id) return error(res, 409, "La respuesta no corresponde a la pregunta actual.");
  const text = safeText(input.text, 4000);
  if (!text) return error(res, 400, "No se recibió una respuesta transcrita.");
  const submission = await readJson(submissionPath(session.submission_id));
  const assignment = assignmentForSession(session, submission);
  const answeredQuestion = session.current_question;
  session.turns.push({ speaker: "student", question_id: answeredQuestion.id, criterion_id: answeredQuestion.criterion_id, text, at: new Date().toISOString() });
  const maxExtras = Math.max(0, assignment.interview_policy.max_questions - session.plan.length);
  const priorExtras = session.followups_by_criterion[answeredQuestion.criterion_id] || 0;
  let followup = null;
  if (session.followups_total < maxExtras && priorExtras < assignment.interview_policy.max_followups_per_topic) {
    try { followup = await considerFollowup({ assignment, question: answeredQuestion, answer: text, previousTurns: session.turns }); }
    catch { session.followup_error = true; }
  }
  if (followup) {
    session.followups_total++;
    session.followups_by_criterion[answeredQuestion.criterion_id] = priorExtras + 1;
    session.current_question = { id: `F${session.followups_total}`, criterion_id: answeredQuestion.criterion_id, artifact_quote: "", question: followup };
  } else {
    session.base_index++;
    session.current_question = session.plan[session.base_index] || null;
  }
  if (session.current_question) session.turns.push({ speaker: "agora", question_id: session.current_question.id,
    criterion_id: session.current_question.criterion_id, text: session.current_question.question, at: new Date().toISOString() });
  else { session.status = "completed"; session.completed_at = new Date().toISOString(); }
  await writeJson(sessionPath(sessionId), session);
  json(res, 200, { done: session.status === "completed", question: session.current_question, questions_asked: session.turns.filter((item) => item.speaker === "agora").length });
}
async function saveSpoken(req, res, sessionId) {
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const input = await inputJson(req);
  const session = await readJson(sessionPath(sessionId));
  const planned = session.turns.find((turn) => turn.speaker === "agora" && turn.question_id === input.question_id);
  if (!planned) return error(res, 400, "Pregunta desconocida.");
  const spoken = safeText(input.text, 1000);
  if (spoken && !session.spoken.some((item) => item.question_id === input.question_id)) {
    session.spoken.push({ question_id: input.question_id, text: spoken, at: new Date().toISOString() });
    await writeJson(sessionPath(sessionId), session);
  }
  json(res, 200, { ok: true });
}
async function abortSession(req, res, sessionId) {
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const session = await readJson(sessionPath(sessionId));
  if (session.status === "active") {
    session.status = "aborted"; session.completed_at = new Date().toISOString();
    await writeJson(sessionPath(sessionId), session);
  }
  json(res, 200, { status: session.status });
}
async function saveSurvey(req, res, sessionId) {
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const session = await readJson(sessionPath(sessionId));
  if (session.status !== "completed") return error(res, 409, "La encuesta se responde al terminar la entrevista.");
  if (session.survey) return error(res, 409, "Esta encuesta ya fue enviada.");
  const survey = validateSurvey(await inputJson(req));
  session.survey = { ...survey, submitted_at: new Date().toISOString() };
  await writeJson(sessionPath(sessionId), session);
  json(res, 201, { ok: true, submitted_at: session.survey.submitted_at });
}
async function saveTeacherReview(req, res, sessionId) {
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const session = await readJson(sessionPath(sessionId));
  if (session.status !== "completed" || !session.evaluation) return error(res, 409, "Primero genera la valoración de una entrevista completa.");
  const input = await inputJson(req);
  if (!["reviewed", "needs_followup"].includes(input?.status)) return error(res, 400, "Estado de revisión inválido.");
  const notes = safeText(input?.notes, 2000);
  if (input.status === "needs_followup" && !notes) return error(res, 400, "Explica qué necesita revisarse.");
  session.teacher_review = { status: input.status, notes, reviewed_at: new Date().toISOString(),
    evaluation_created_at: session.evaluation.created_at };
  await writeJson(sessionPath(sessionId), session);
  json(res, 200, session.teacher_review);
}
async function uploadMedia(req, res, sessionId, kind) {
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const session = await readJson(sessionPath(sessionId));
  if (session.consent?.recording !== true) return error(res, 403, "La sesión no registra aceptación de la grabación.");
  const media = await body(req, kind === "video" ? 200 * 1024 * 1024 : 60 * 1024 * 1024);
  if (!media.length) return error(res, 400, "Grabación vacía.");
  const dir = path.join(DATA, "media", sessionId);
  await fs.mkdir(dir, { recursive: true });
  const filename = kind === "video" ? "interview.webm" : "student-audio.webm";
  await fs.writeFile(path.join(dir, filename), media, { mode: 0o600 });
  session.media[kind] = { filename, bytes: media.length, sha256: hash(media), uploaded_at: new Date().toISOString() };
  await writeJson(sessionPath(sessionId), session);
  json(res, 200, { ok: true, bytes: media.length });
}
async function runAnalysis(req, res, sessionId) {
  const session = await readJson(sessionPath(sessionId));
  if (session.consent?.optional_analysis !== true) return error(res, 403, "Esta sesión no autorizó el análisis facial y vocal opcional.");
  if (!session.media.video) return error(res, 409, "Primero se necesita el video.");
  const dir = path.join(DATA, "media", sessionId);
  const webm = path.join(dir, "interview.webm");
  const mp4 = path.join(dir, "analysis.mp4");
  const result = { facial: { status: "unavailable" }, voice: { status: "unavailable" },
    note: "Señales exploratorias de la interacción; nunca forman parte de la nota de aprendizaje." };
  try {
    await exec("ffmpeg", ["-y", "-i", webm, "-c:v", "libx264", "-c:a", "aac", mp4], { timeout: 120000, maxBuffer: 1024 * 1024 });
    await exec(PYTHON, [path.join(ROOT, "..", "paciente-simulado", "scripts", "analyze_emotions.py"), mp4,
      path.join(dir, "facial.jsonl"), path.join(dir, "facial.summary.json"), "1"], { timeout: 240000, maxBuffer: 1024 * 1024 });
    result.facial = { status: "ready", summary: await readJson(path.join(dir, "facial.summary.json")) };
  } catch (cause) { result.facial = { status: "unavailable", reason: String(cause.message).slice(0, 180) }; }
  if (session.media.audio) {
    try {
      await exec(PYTHON, [path.join(ROOT, "..", "paciente-simulado", "scripts", "analyze_voice.py"),
        path.join(dir, "student-audio.webm"), path.join(dir, "voice.summary.json")], { timeout: 240000, maxBuffer: 1024 * 1024 });
      result.voice = { status: "ready", summary: await readJson(path.join(dir, "voice.summary.json")) };
    } catch (cause) { result.voice = { status: "unavailable", reason: String(cause.message).slice(0, 180) }; }
  }
  session.multimodal = { ...result, analyzed_at: new Date().toISOString() };
  await writeJson(sessionPath(sessionId), session);
  json(res, 200, session.multimodal);
}
async function evaluate(req, res, sessionId) {
  const session = await readJson(sessionPath(sessionId));
  if (session.status !== "completed") return error(res, 409, "La entrevista sigue activa.");
  const submission = await readJson(submissionPath(session.submission_id));
  const assignment = assignmentForSession(session, submission);
  const evaluation = await evaluateInterview(assignment, submission, session);
  if (session.followup_error) { evaluation.human_review_required = true; evaluation.human_review_reasons.push("Falló la generación de una repregunta."); evaluation.score = null; }
  for (const spoken of session.spoken) {
    const planned = session.turns.find((turn) => turn.speaker === "agora" && turn.question_id === spoken.question_id);
    const similarity = planned && spoken.text.toLocaleLowerCase("es").includes(planned.text.toLocaleLowerCase("es").slice(0, 30));
    if (!similarity) { evaluation.human_review_required = true; evaluation.human_review_reasons.push(`La voz pudo apartarse del guion en ${spoken.question_id}.`); evaluation.score = null; }
  }
  session.evaluation = evaluation;
  session.teacher_review = null;
  await writeJson(sessionPath(sessionId), session);
  json(res, 200, evaluation);
}
async function staticFile(req, res, pathname) {
  const allowed = { "/": "index.html", "/index.html": "index.html", "/app.js": "app.js",
    "/answer-buffer.js": "answer-buffer.js", "/style.css": "style.css",
    "/admin": "admin.html", "/admin.html": "admin.html", "/admin.js": "admin.js", "/admin.css": "admin.css" };
  const filename = allowed[pathname];
  if (!filename) return error(res, 404, "No encontrado.");
  const mime = filename.endsWith(".js") ? "text/javascript" : filename.endsWith(".css") ? "text/css" : "text/html";
  const file = await fs.readFile(path.join(ROOT, "public", filename));
  res.writeHead(200, { "Content-Type": `${mime}; charset=utf-8`, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" }); res.end(file);
}

http.createServer(async (req, res) => {
  try {
    const parts = routeParts(req), pathname = `/${parts.join("/")}`;
    if (req.method === "GET" && pathname === "/api/catalog") return json(res, 200, publicCatalog());
    if (req.method === "GET" && pathname === "/api/survey") return json(res, 200, { version: SURVEY_VERSION, items: SURVEY_ITEMS });
    if (req.method === "POST" && pathname === "/api/submissions") return await createSubmission(req, res);
    if (req.method === "POST" && pathname === "/api/submissions/lookup") return await lookupSubmission(req, res);
    if (req.method === "POST" && pathname === "/api/sessions") return await startSession(req, res);
    if (req.method === "POST" && parts[0] === "api" && parts[1] === "sessions" && parts.length === 4) {
      const sessionId = parts[2];
      if (parts[3] === "answer") return await answerQuestion(req, res, sessionId);
      if (parts[3] === "abort") return await abortSession(req, res, sessionId);
      if (parts[3] === "spoken") return await saveSpoken(req, res, sessionId);
      if (parts[3] === "video" || parts[3] === "audio") return await uploadMedia(req, res, sessionId, parts[3]);
      if (parts[3] === "evaluate") return await evaluate(req, res, sessionId);
      if (parts[3] === "analyze") return await runAnalysis(req, res, sessionId);
      if (parts[3] === "survey") return await saveSurvey(req, res, sessionId);
      if (parts[3] === "realtime-connect") {
        if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
        const session = await readJson(sessionPath(sessionId));
        if (session.consent?.recording !== true || session.status !== "active") return error(res, 403, "La sesión no está autorizada para comenzar la entrevista.");
        const sdp = (await body(req, 1024 * 1024)).toString("utf8");
        if (!sdp.includes("v=0")) return error(res, 400, "Oferta WebRTC inválida.");
        const answer = await createRealtimeCall(sdp);
        res.writeHead(201, { "Content-Type": "application/sdp", "Cache-Control": "no-store" }); return res.end(answer);
      }
    }
    if (req.method === "GET" && pathname === "/api/teacher/submissions") {
      const submissions = await listStored(path.join(DATA, "submissions"));
      const sessions = await listStored(path.join(DATA, "sessions"));
      return json(res, 200, { submissions: submissions.map(({ extracted_text, individual_log_text, ...rest }) => rest),
        sessions: sessions.map(({ plan, turns, spoken, assignment_snapshot, ...rest }) => rest) });
    }
    if (req.method === "GET" && pathname === "/api/teacher/surveys") {
      const sessions = await listStored(path.join(DATA, "sessions"));
      return json(res, 200, summarizeSurveys(sessions));
    }
    if (req.method === "POST" && parts[0] === "api" && parts[1] === "teacher" && parts[2] === "sessions" && parts[4] === "review" && parts.length === 5) {
      return await saveTeacherReview(req, res, parts[3]);
    }
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "teacher" && parts[2] === "sessions" && parts.length === 4) {
      if (!isId(parts[3])) return error(res, 400, "Sesión inválida.");
      const session = await readJson(sessionPath(parts[3]));
      const submission = await readJson(submissionPath(session.submission_id));
      return json(res, 200, { session, submission });
    }
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "teacher" && parts[2] === "video" && parts.length === 4) {
      if (!isId(parts[3])) return error(res, 400, "Sesión inválida.");
      const session = await readJson(sessionPath(parts[3]));
      if (!session.media.video) return error(res, 404, "Video no disponible.");
      const file = await fs.readFile(path.join(DATA, "media", parts[3], "interview.webm"));
      res.writeHead(200, { "Content-Type": "video/webm", "Content-Length": file.length, "Cache-Control": "no-store" }); return res.end(file);
    }
    if (req.method === "GET") return await staticFile(req, res, pathname);
    error(res, 404, "Ruta no encontrada.");
  } catch (cause) {
    if (cause.code === "ENOENT") return error(res, 404, "No encontrado.");
    const status = cause.status || 500;
    console.error("Ágora:", cause.message);
    error(res, status, status === 500 ? "Error interno. Revisa la consola del servidor." : cause.message);
  }
}).listen(PORT, HOST, () => console.log(`Ágora: http://${HOST}:${PORT} (piloto local)`));
