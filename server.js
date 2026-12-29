import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import crypto from "node:crypto";
import { DATA, ROOT, catalog, hash, id, isId, loadEnv, orientativeScoreForReview, readJson as readLocalJson, safeText, sessionPath, submissionPath, validateAssignment } from "./lib/core.js";
import { considerFollowup, createRealtimeCall, evaluateInterview, planInterview } from "./lib/ai.js";
import { proposeAssessmentEdit } from "./lib/ai.js";
import { buildAssessmentRevision, editableCriteria } from "./lib/assignment-editor.js";
import { attemptExpired, attemptStatus, hasAttemptLimit } from "./lib/attempts.js";
import { canReplaceSubmission } from "./lib/submission-management.js";
import { CONSENT_VERSION, recordConsent } from "./lib/consent.js";
import { SURVEY_ITEMS, SURVEY_VERSION, summarizeSurveys, validateSurvey } from "./lib/survey.js";
import { extractTextFromBytes } from "./lib/extract.js";
import { clearTeacherCookie, isTeacher, parseTeacherUsers, teacherCookie, teacherIdentity } from "./lib/teacher-auth.js";
import { interviewCounts } from "./public/interview-selection.js";
import { seekableVideo, sendLocalAttachment, sendLocalMedia } from "./lib/local-video.js";
import { deleteDriveFile, downloadDriveFile, initiateDriveUpload, listStoredJson, openDriveVideo, readStoredJson as readJson, uploadDriveChunk,
  storageMode, verifyDriveFile, writeStoredJson as writeJson } from "./lib/storage.js";

const exec = promisify(execFile);
await loadEnv();
const PORT = Number(process.env.AGORA_PORT || 3100);
const HOST = "127.0.0.1";
const PYTHON = process.env.AGORA_PYTHON || await fs.access(path.join(ROOT, ".venv", "bin", "python3")).then(
  () => path.join(ROOT, ".venv", "bin", "python3"), () => "python3");
const CATALOG = await catalog();
const TEACHER_USERS = parseTeacherUsers(process.env.AGORA_ADMIN_USERS_JSON);
for (const assignment of CATALOG.assignments) validateAssignment(assignment, CATALOG.courses.find((course) => course.course_id === assignment.course_id));
if (storageMode === "drive" && (!TEACHER_USERS || !process.env.AGORA_ADMIN_SESSION_SECRET)) {
  throw new Error("El despliegue público requiere las tres cuentas docentes y el secreto de sesión.");
}

function assignmentOverridePath(assignmentId) { return path.join(DATA, "assignment-overrides", `${assignmentId}.json`); }
async function refreshAssignment(assignmentId) {
  const index = CATALOG.assignments.findIndex((item) => item.assignment_id === assignmentId);
  if (index < 0) throw Object.assign(new Error("Actividad no encontrada."), { status: 404 });
  let override;
  try { override = await readJson(assignmentOverridePath(assignmentId)); }
  catch (cause) { if (cause.code !== "ENOENT") throw cause; }
  if (override) {
    const original = CATALOG.assignments[index];
    if (override.assignment_id !== original.assignment_id || override.course_id !== original.course_id)
      throw new Error("La versión guardada no corresponde a esta actividad.");
    validateAssignment(override, CATALOG.courses.find((course) => course.course_id === override.course_id));
    CATALOG.assignments[index] = override;
  }
  return CATALOG.assignments[index];
}
async function refreshAssignments() { await Promise.all(CATALOG.assignments.map((item) => refreshAssignment(item.assignment_id))); }

function json(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(value));
}
function error(res, status, message) { json(res, status, { error: message }); }
function routeParts(req) {
  const request = new URL(req.url, `http://${HOST}:${PORT}`);
  if (process.env.VERCEL && request.pathname === "/") return [];
  const pathname = process.env.VERCEL
    ? request.searchParams.get("agoraPath") || (request.pathname === "/api/index" ? "/" : request.pathname)
    : request.pathname;
  return new URL(pathname, `http://${HOST}:${PORT}`).pathname.split("/").filter(Boolean);
}
function authorizeTeacher(req, res) {
  if (storageMode === "local" || isTeacher(req, TEACHER_USERS, process.env.AGORA_ADMIN_SESSION_SECRET)) return true;
  error(res, 401, "Inicia sesión como docente para abrir este expediente."); return false;
}
async function authorizeStudent(req, res, sessionId) {
  if (storageMode === "local") return true;
  if (!isId(sessionId)) { error(res, 400, "Sesión inválida."); return false; }
  const session = await readJson(sessionPath(sessionId));
  const given = hash(String(req.headers["x-agora-session-key"] || ""));
  const expected = String(session.session_key_hash || "");
  if (expected.length !== given.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(given))) {
    error(res, 403, "Esta sesión no pertenece a este navegador."); return false;
  }
  return true;
}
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
  return listStoredJson(dir);
}
async function attemptsFor(student) {
  if (!hasAttemptLimit(student.course_id)) return null;
  const [submissions, sessions] = await Promise.all([
    listStored(path.join(DATA, "submissions")), listStored(path.join(DATA, "sessions"))
  ]);
  return attemptStatus(submissions, sessions, student);
}
function publicCatalog() {
  return { consent_version: CONSENT_VERSION, courses: CATALOG.courses.map(({ course_id, title, code, instructors }) => ({ course_id, title, code, instructors })),
    assignments: CATALOG.assignments.map(({ assignment_id, course_id, title, case_study, axes, version, modality, assessment_mode, artifact_expectations, deliverable_requirements }) =>
      ({ assignment_id, course_id, title, case_study, axes, version, modality, assessment_mode, artifact_expectations,
        upload_note: deliverable_requirements?.platform_upload || null })) };
}
function teacherAssignments() {
  return { courses: CATALOG.courses.map(({ course_id, title, code, instructors }) => ({ course_id, title, code, instructors })),
    assignments: CATALOG.assignments.map((assignment) => ({ assignment_id: assignment.assignment_id,
      course_id: assignment.course_id, title: assignment.title, version: assignment.version,
      criteria: editableCriteria(assignment), assessment_revision: assignment.assessment_revision || null })) };
}
async function proposeTeacherAssessment(req, res, assignmentId) {
  const input = await inputJson(req, 32 * 1024);
  const teacherText = input.teacher_text;
  if (typeof teacherText !== "string" || teacherText.trim().length < 20 || teacherText.length > 10000)
    return error(res, 400, "Describe el enfoque docente en al menos 20 y máximo 10 000 caracteres.");
  const assignment = await refreshAssignment(assignmentId);
  const course = CATALOG.courses.find((item) => item.course_id === assignment.course_id);
  let proposal, draft, correction = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    proposal = await proposeAssessmentEdit(assignment, teacherText.trim(), correction);
    try { draft = buildAssessmentRevision(assignment, course, proposal.criteria, teacherText.trim()); break; }
    catch (cause) { if (attempt === 1) throw cause; correction = cause.message; }
  }
  json(res, 200, { summary: safeText(proposal.summary, 1200), criteria: editableCriteria(draft),
    current_version: assignment.version, next_version: draft.version, base_hash: hash(JSON.stringify(assignment)) });
}
async function publishTeacherAssessment(req, res, assignmentId) {
  const input = await inputJson(req, 64 * 1024);
  const current = await refreshAssignment(assignmentId);
  if (input.base_hash !== hash(JSON.stringify(current)))
    return error(res, 409, "Los criterios cambiaron desde la vista previa. Genera una propuesta nueva antes de guardar.");
  const course = CATALOG.courses.find((item) => item.course_id === current.course_id);
  const next = buildAssessmentRevision(current, course, input.criteria, input.teacher_text);
  await writeJson(assignmentOverridePath(assignmentId), next);
  CATALOG.assignments[CATALOG.assignments.findIndex((item) => item.assignment_id === assignmentId)] = next;
  json(res, 200, { assignment_id: assignmentId, version: next.version, updated_at: next.assessment_revision.updated_at });
}
async function createSubmission(req, res) {
  const input = await inputJson(req, storageMode === "drive" ? 1024 * 1024 : 36 * 1024 * 1024);
  await refreshAssignment(input.assignment_id);
  const { assignment } = configured(input.course_id, input.assignment_id, input.teacher_id);
  const studentId = safeText(input.student_id, 70);
  const studentName = safeText(input.student_name, 120);
  const team = assignment.assessment_mode === "concept_exam" ? studentName :
    safeText(input.team, 120) || (assignment.artifact_expectations.report.scope === "team" ? "Sin equipo especificado" : studentName);
  const axis = safeText(input.axis, 150);
  if (!studentId || !studentName || !assignment.axes.includes(axis)) return error(res, 400, "Completa matrícula, nombre y eje asignado.");
  const attempts = await attemptsFor({ ...input, student_id: studentId });
  if (attempts?.remaining === 0) return error(res, 409, "Ya utilizaste los tres intentos de esta actividad. Consulta a tu docente.");
  if (assignment.assessment_mode === "concept_exam") {
    if (input.file || input.individual_file) return error(res, 400, "Este examen no requiere archivos.");
    const submissionId = id();
    const submissionKey = crypto.randomBytes(32).toString("base64url");
    await writeJson(submissionPath(submissionId), { submission_id: submissionId, submission_key_hash: hash(submissionKey), created_at: new Date().toISOString(),
      course_id: input.course_id, assignment_id: input.assignment_id, assignment_version: assignment.version,
      teacher_id: input.teacher_id, student_id: studentId, student_name: studentName, team, axis,
      original_filename: null, file_sha256: null, file_extension: null, drive_file_id: null,
      extraction_chars: 0, extracted_text: "", extraction_warning: null,
      individual_log_filename: null, individual_drive_file_id: null, individual_log_chars: 0,
      individual_log_text: "", individual_log_warning: null });
    return json(res, 201, { submission_id: submissionId, submission_key: submissionKey, student_name: studentName,
      extraction_chars: 0, warning: null, individual_log_chars: 0, attempts,
      next: "Continúa al consentimiento para el examen oral." });
  }
  if (!input.file?.name || !(storageMode === "drive" ? input.file.file_id : input.file.base64)) return error(res, 400, "Adjunta el trabajo en PDF, TXT o Markdown.");
  const extension = path.extname(String(input.file.name)).toLowerCase();
  if (![".pdf", ".txt", ".md"].includes(extension)) return error(res, 400, "Formato admitido: PDF, TXT o Markdown.");
  const bytes = storageMode === "drive"
    ? await downloadDriveFile((await verifyDriveFile(input.file.file_id, { kind: "files", maxBytes: 12 * 1024 * 1024 })).id)
    : Buffer.from(input.file.base64, "base64");
  if (!bytes.length || bytes.length > 12 * 1024 * 1024) return error(res, 413, "El archivo debe medir entre 1 byte y 12 MB.");
  if (extension === ".pdf" && bytes.subarray(0, 5).toString() !== "%PDF-") return error(res, 400, "El archivo no parece un PDF válido.");
  const log = input.individual_file;
  if (assignment.artifact_expectations.individual_log.required && !log) return error(res, 400, "Adjunta el archivo individual requerido para esta actividad.");
  const logExtension = log ? path.extname(String(log.name || "")).toLowerCase() : null;
  if (log && (![".pdf", ".txt", ".md"].includes(logExtension) || !(storageMode === "drive" ? log.file_id : log.base64))) return error(res, 400, "La bitácora debe ser PDF, TXT o Markdown.");
  const logBytes = log ? (storageMode === "drive"
    ? await downloadDriveFile((await verifyDriveFile(log.file_id, { kind: "files", maxBytes: 12 * 1024 * 1024 })).id)
    : Buffer.from(log.base64, "base64")) : null;
  if (log && (!logBytes.length || logBytes.length > 12 * 1024 * 1024)) return error(res, 413, "La bitácora debe medir entre 1 byte y 12 MB.");
  if (logExtension === ".pdf" && logBytes.subarray(0, 5).toString() !== "%PDF-") return error(res, 400, "La bitácora no parece un PDF válido.");
  const submissionId = id();
  const submissionKey = crypto.randomBytes(32).toString("base64url");
  const dir = path.join(DATA, "files", submissionId);
  const filePath = path.join(dir, `work${extension}`);
  if (storageMode === "local") { await fs.mkdir(dir, { recursive: true }); await fs.writeFile(filePath, bytes, { mode: 0o600 }); }
  let extracted, logExtracted = "";
  try {
    extracted = await extractTextFromBytes(bytes, extension);
    if (log) {
      const logPath = path.join(dir, `individual-log${logExtension}`);
      if (storageMode === "local") await fs.writeFile(logPath, logBytes, { mode: 0o600 });
      logExtracted = await extractTextFromBytes(logBytes, logExtension);
    }
  }
  catch (cause) { if (storageMode === "local") await fs.rm(dir, { recursive: true, force: true }); throw cause; }
  const text = safeText(extracted, 50000);
  if (text.length < 100) { if (storageMode === "local") await fs.rm(dir, { recursive: true, force: true }); return error(res, 422, "Se extrajo muy poco texto. Si el PDF está escaneado, agrega una versión con texto seleccionable."); }
  const logText = safeText(logExtracted, 25000);
  if (log && logText.length < 30) { if (storageMode === "local") await fs.rm(dir, { recursive: true, force: true }); return error(res, 422, "Se extrajo muy poco texto de la bitácora individual."); }
  const submission = { submission_id: submissionId, submission_key_hash: hash(submissionKey), created_at: new Date().toISOString(),
    course_id: input.course_id, assignment_id: input.assignment_id, assignment_version: assignment.version,
    teacher_id: input.teacher_id, student_id: studentId, student_name: studentName, team, axis,
    original_filename: path.basename(input.file.name).slice(0, 200), file_sha256: hash(bytes), file_extension: extension,
    drive_file_id: storageMode === "drive" ? input.file.file_id : null,
    extraction_chars: text.length, extracted_text: text, extraction_warning: extracted.length > 50000 ? "Texto truncado a 50 000 caracteres." : null,
    individual_log_filename: log ? path.basename(log.name).slice(0, 200) : null,
    individual_drive_file_id: storageMode === "drive" && log ? log.file_id : null,
    individual_log_chars: logText.length, individual_log_text: logText,
    individual_log_warning: logExtracted.length > 25000 ? "Bitácora truncada a 25 000 caracteres." : null };
  await writeJson(submissionPath(submissionId), submission);
  json(res, 201, { submission_id: submissionId, submission_key: submissionKey, student_name: studentName, extraction_chars: text.length,
    warning: [submission.extraction_warning, submission.individual_log_warning].filter(Boolean).join(" ") || null, attempts,
    individual_log_chars: logText.length, next: "Inicia la defensa oral." });
}
function submissionKeyMatches(submission, key) {
  const expected = String(submission.submission_key_hash || "");
  const received = hash(String(key || ""));
  return expected.length === received.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}
async function replaceSubmission(req, res, submissionId) {
  if (!isId(submissionId)) return error(res, 400, "Entrega inválida.");
  const input = await inputJson(req, storageMode === "drive" ? 1024 * 1024 : 36 * 1024 * 1024);
  const submission = await readJson(submissionPath(submissionId));
  if (!submissionKeyMatches(submission, input.submission_key)) return error(res, 403, "La clave no autoriza cambios en esta entrega.");
  const sessions = await listStored(path.join(DATA, "sessions"));
  if (submission.withdrawn_at) return error(res, 409, "Esta entrega ya fue retirada.");
  if (!submission.file_extension) return error(res, 409, "Esta actividad no tiene un archivo que se pueda reemplazar.");
  if (!canReplaceSubmission(submission, sessions)) return error(res, 409, "Ya existe una entrevista vinculada. Retira esta entrega y carga la versión corregida como una nueva.");
  if (!input.file?.name || !(storageMode === "drive" ? input.file.file_id : input.file.base64))
    return error(res, 400, "Adjunta la versión corregida en PDF, TXT o Markdown.");
  const extension = path.extname(String(input.file.name)).toLowerCase();
  if (![".pdf", ".txt", ".md"].includes(extension)) return error(res, 400, "Formato admitido: PDF, TXT o Markdown.");
  const bytes = storageMode === "drive"
    ? await downloadDriveFile((await verifyDriveFile(input.file.file_id, { kind: "files", maxBytes: 12 * 1024 * 1024 })).id)
    : Buffer.from(input.file.base64, "base64");
  if (!bytes.length || bytes.length > 12 * 1024 * 1024) return error(res, 413, "El archivo debe medir entre 1 byte y 12 MB.");
  if (extension === ".pdf" && bytes.subarray(0, 5).toString() !== "%PDF-") return error(res, 400, "El archivo no parece un PDF válido.");
  if (hash(bytes) === submission.file_sha256) return error(res, 409, "El archivo es idéntico al que ya está guardado.");
  const extracted = await extractTextFromBytes(bytes, extension);
  const text = safeText(extracted, 50000);
  if (text.length < 100) return error(res, 422, "Se extrajo muy poco texto. Si el PDF está escaneado, agrega una versión con texto seleccionable.");
  const localFileName = storageMode === "local" ? `work-${id()}${extension}` : null;
  if (localFileName) {
    const dir = path.join(DATA, "files", submissionId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, localFileName), bytes, { mode: 0o600 });
  }
  const previous = { localFileName: submission.local_file_name || `work${submission.file_extension || ""}`,
    driveFileId: submission.drive_file_id };
  const updated = { ...submission, original_filename: path.basename(input.file.name).slice(0, 200),
    file_sha256: hash(bytes), file_extension: extension, drive_file_id: storageMode === "drive" ? input.file.file_id : null,
    local_file_name: localFileName, extraction_chars: text.length, extracted_text: text,
    extraction_warning: extracted.length > 50000 ? "Texto truncado a 50 000 caracteres." : null,
    updated_at: new Date().toISOString(), replacement_count: (submission.replacement_count || 0) + 1 };
  try { await writeJson(submissionPath(submissionId), updated); }
  catch (cause) {
    if (localFileName) await fs.rm(path.join(DATA, "files", submissionId, localFileName), { force: true });
    throw cause;
  }
  let cleanupWarning = null;
  try {
    if (storageMode === "drive" && previous.driveFileId) await deleteDriveFile(previous.driveFileId, "files");
    if (storageMode === "local") await fs.rm(path.join(DATA, "files", submissionId, previous.localFileName), { force: true });
  } catch (cause) {
    console.error("No se pudo retirar el archivo anterior de la entrega:", cause.message);
    cleanupWarning = " La versión anterior quedó almacenada; avisa al docente para que pueda revisarlo.";
  }
  json(res, 200, { submission_id: submissionId, original_filename: updated.original_filename,
    extraction_chars: text.length, warning: [updated.extraction_warning, cleanupWarning].filter(Boolean).join(" ") || null });
}
async function withdrawSubmission(req, res, submissionId) {
  if (!isId(submissionId)) return error(res, 400, "Entrega inválida.");
  const input = await inputJson(req);
  const submission = await readJson(submissionPath(submissionId));
  if (!submissionKeyMatches(submission, input.submission_key)) return error(res, 403, "La clave no autoriza cambios en esta entrega.");
  if (!submission.withdrawn_at) {
    submission.withdrawn_at = new Date().toISOString();
    submission.updated_at = submission.withdrawn_at;
    await writeJson(submissionPath(submissionId), submission);
  }
  json(res, 200, { submission_id: submissionId, withdrawn_at: submission.withdrawn_at });
}
async function lookupSubmission(req, res) {
  const input = await inputJson(req);
  configured(input.course_id, input.assignment_id, input.teacher_id);
  const submissions = await listStored(path.join(DATA, "submissions"));
  const sessions = await listStored(path.join(DATA, "sessions"));
  const matches = submissions
    .filter((item) => item.student_id === safeText(input.student_id, 70) && item.student_name.toLocaleLowerCase("es") === safeText(input.student_name, 120).toLocaleLowerCase("es") &&
      item.course_id === input.course_id && item.assignment_id === input.assignment_id && item.teacher_id === input.teacher_id &&
      !item.withdrawn_at &&
      (storageMode === "local" || (item.submission_key_hash && hash(String(input.access_keys?.[item.submission_id] || "")) === item.submission_key_hash)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const attempts = hasAttemptLimit(input.course_id)
    ? attemptStatus(submissions, sessions, input) : null;
  json(res, 200, { submissions: matches.map(({ submission_id, created_at, team, axis, original_filename, file_extension, assignment_id }) =>
    ({ submission_id, assignment_id, created_at, team, axis, original_filename, file_extension,
      can_replace: Boolean(file_extension) && canReplaceSubmission({ submission_id }, sessions), attempts })) });
}
async function startSession(req, res) {
  const input = await inputJson(req);
  const consent = { ...recordConsent(input.consent), storage_mode: storageMode };
  if (!isId(input.submission_id)) return error(res, 400, "Entrega inválida.");
  const submission = await readJson(submissionPath(input.submission_id));
  if (submission.withdrawn_at) return error(res, 409, "Esta entrega fue retirada. Busca otra entrega o carga una nueva versión.");
  await refreshAssignment(submission.assignment_id);
  if (safeText(input.student_id, 70) !== submission.student_id) return error(res, 403, "La matrícula no corresponde a la entrega.");
  if (storageMode === "drive" && hash(String(input.submission_key || "")) !== submission.submission_key_hash) return error(res, 403, "Esta entrega no pertenece a este navegador.");
  const { assignment } = configured(submission.course_id, submission.assignment_id, submission.teacher_id);
  const attempts = await attemptsFor(submission);
  if (attempts?.remaining === 0) return error(res, 409, "Ya utilizaste los tres intentos de esta actividad. Consulta a tu docente.");
  const plan = await planInterview(assignment, submission);
  const sessionId = id();
  const sessionKey = crypto.randomBytes(32).toString("base64url");
  const first = plan[0];
  const session = { session_id: sessionId, session_key_hash: hash(sessionKey), submission_id: submission.submission_id, consent,
    created_at: new Date().toISOString(), status: "active", assignment_version: assignment.version,
    attempt_number: attempts ? attempts.limit - attempts.remaining + 1 : null, attempt_limit: attempts?.limit || null,
    assignment_hash: hash(JSON.stringify(assignment)), assignment_snapshot: structuredClone(assignment), models: {
      realtime: process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2",
      planning: process.env.OPENAI_PLANNING_MODEL || "gpt-6-sol",
      evaluation: process.env.OPENAI_EVALUATION_MODEL || "gpt-6-sol",
      transcription: "gpt-live-transcribe"
    }, plan_version: "agora-interview-plan-v1", plan, base_index: 0, followups_total: 0, followups_by_criterion: {},
    current_question: first, turns: [{ speaker: "agora", question_id: first.id, criterion_id: first.criterion_id, text: first.question, at: new Date().toISOString() }],
    spoken: [], media: {}, evaluation: null, multimodal: null, survey: null, teacher_review: null };
  await writeJson(sessionPath(sessionId), session);
  json(res, 201, { session_id: sessionId, session_key: sessionKey, question: first, planned_topics: plan.length,
    attempt_number: attempts ? attempts.limit - attempts.remaining + 1 : null, attempt_limit: attempts?.limit || null,
    realtime_model: process.env.OPENAI_REALTIME_MODEL || "gpt-realtime-2" });
}
async function answerQuestion(req, res, sessionId) {
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const input = await inputJson(req);
  const session = await readJson(sessionPath(sessionId));
  if (session.status !== "active") return error(res, 409, "La sesión ya terminó.");
  if (hasAttemptLimit((await readJson(submissionPath(session.submission_id))).course_id) && attemptExpired(session)) {
    session.status = "aborted"; session.completed_at = new Date().toISOString();
    await writeJson(sessionPath(sessionId), session);
    return error(res, 409, "Esta entrevista expiró tras una hora. Inicia otro intento.");
  }
  if (input.question_id !== session.current_question.id) return error(res, 409, "La respuesta no corresponde a la pregunta actual.");
  const text = safeText(input.text, 4000);
  if (!text) return error(res, 400, "No se recibió una respuesta transcrita.");
  const submission = await readJson(submissionPath(session.submission_id));
  const assignment = assignmentForSession(session, submission);
  const answeredQuestion = session.current_question;
  const questionTurn = [...session.turns].reverse().find((turn) =>
    turn.speaker === "agora" && turn.question_id === answeredQuestion.id);
  if (questionTurn && typeof input.video_offset_seconds === "number" &&
      Number.isFinite(input.video_offset_seconds) && input.video_offset_seconds >= 0 && input.video_offset_seconds <= 3600) {
    questionTurn.video_offset_seconds = Math.round(input.video_offset_seconds * 1000) / 1000;
  }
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
async function completionReceipt(session) {
  const submission = await readJson(submissionPath(session.submission_id));
  const course = CATALOG.courses.find((item) => item.course_id === submission.course_id);
  const assignment = assignmentForSession(session, submission);
  return { session_id: session.session_id, student_name: submission.student_name, student_id: submission.student_id,
    course_title: course ? `${course.title}${course.code ? ` · ${course.code}` : ""}` : submission.course_id, assignment_title: assignment.title,
    registered_at: session.survey.submitted_at, attempt_number: session.attempt_number, attempt_limit: session.attempt_limit };
}
async function saveSurvey(req, res, sessionId) {
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const session = await readJson(sessionPath(sessionId));
  if (session.status !== "completed") return error(res, 409, "La encuesta se responde al terminar la entrevista.");
  if (!session.media.video || !session.media.audio) return error(res, 409, "Primero confirma el guardado del video y audio.");
  if (storageMode === "drive" && (!session.media.video?.drive_file_id || !session.media.audio?.drive_file_id)) return error(res, 409, "Primero confirma el guardado del video y audio en Drive.");
  if (session.survey) return json(res, 200, { ok: true, submitted_at: session.survey.submitted_at,
    receipt: await completionReceipt(session) });
  const survey = validateSurvey(await inputJson(req));
  session.survey = { ...survey, submitted_at: new Date().toISOString() };
  await writeJson(sessionPath(sessionId), session);
  json(res, 201, { ok: true, submitted_at: session.survey.submitted_at, receipt: await completionReceipt(session) });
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
  if (storageMode === "drive") return error(res, 409, "Usa la carga directa a Google Drive.");
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const session = await readJson(sessionPath(sessionId));
  if (session.consent?.recording !== true) return error(res, 403, "La sesión no registra aceptación de la grabación.");
  const limit = (kind === "video" ? 500 : 60) * 1024 * 1024;
  const dir = path.join(DATA, "media", sessionId);
  await fs.mkdir(dir, { recursive: true });
  const filename = kind === "video" ? "interview.webm" : "student-audio.webm";
  const temporary = path.join(dir, `${filename}.${crypto.randomUUID()}.partial`);
  const file = await fs.open(temporary, "wx", 0o600);
  const digest = crypto.createHash("sha256");
  let bytes = 0;
  try {
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > limit) throw Object.assign(new Error("Grabación demasiado grande."), { status: 413 });
      digest.update(chunk);
      await file.writeFile(chunk);
    }
    if (!bytes) throw Object.assign(new Error("Grabación vacía."), { status: 400 });
  } catch (cause) {
    await file.close();
    await fs.rm(temporary, { force: true });
    throw cause;
  }
  await file.close();
  await fs.rename(temporary, path.join(dir, filename));
  session.media[kind] = { filename, bytes, sha256: digest.digest("hex"), uploaded_at: new Date().toISOString() };
  await writeJson(sessionPath(sessionId), session);
  json(res, 200, { ok: true, bytes });
}
async function initSourceUpload(req, res) {
  if (storageMode !== "drive") return error(res, 409, "La carga directa solo aplica al despliegue en Drive.");
  const input = await inputJson(req);
  const extension = path.extname(String(input.name || "")).toLowerCase();
  if (![".pdf", ".txt", ".md"].includes(extension) || !Number.isSafeInteger(input.size) || input.size < 1 || input.size > 12 * 1024 * 1024) {
    return error(res, 400, "Archivo inválido o superior a 12 MB.");
  }
  const mimeType = extension === ".pdf" ? "application/pdf" : "text/plain";
  json(res, 200, await initiateDriveUpload({ kind: "files", name: `${id()}${extension}`, size: input.size, mimeType }));
}
async function proxyUploadChunk(req, res) {
  if (storageMode !== "drive") return error(res, 409, "La carga directa solo aplica al despliegue en Drive.");
  const bytes = await body(req, 3 * 1024 * 1024);
  return json(res, 200, await uploadDriveChunk(req.headers["x-agora-upload-token"], req.headers["content-range"], bytes));
}
async function initMediaUpload(req, res, sessionId) {
  if (storageMode !== "drive") return error(res, 409, "La carga directa solo aplica al despliegue en Drive.");
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const session = await readJson(sessionPath(sessionId));
  if (session.consent?.recording !== true) return error(res, 403, "La grabación no fue autorizada.");
  const input = await inputJson(req);
  if (!["video", "audio"].includes(input.kind) || session.media[input.kind] ||
    !Number.isSafeInteger(input.size) || input.size < 1 || input.size > (input.kind === "video" ? 500 : 60) * 1024 * 1024) {
    return error(res, 400, "Grabación inválida, demasiado grande o ya guardada.");
  }
  const mimeType = input.kind === "video" ? "video/webm" : "audio/webm";
  json(res, 200, await initiateDriveUpload({ kind: "media", name: `${sessionId}-${input.kind}.webm`, size: input.size, mimeType, ownerId: sessionId }));
}
async function confirmMediaUpload(req, res, sessionId) {
  if (storageMode !== "drive") return error(res, 409, "La confirmación solo aplica a Drive.");
  if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
  const session = await readJson(sessionPath(sessionId));
  const input = await inputJson(req);
  if (!["video", "audio"].includes(input.kind)) return error(res, 400, "Tipo de grabación inválido.");
  if (session.media[input.kind]?.drive_file_id === input.file_id) return json(res, 200, { ok: true, bytes: session.media[input.kind].bytes });
  if (session.media[input.kind]) return error(res, 409, "Ya se guardó otra grabación para esta sesión.");
  const file = await verifyDriveFile(input.file_id, { kind: "media", ownerId: sessionId,
    maxBytes: (input.kind === "video" ? 500 : 60) * 1024 * 1024 });
  if (file.mimeType !== `${input.kind}/webm`) return error(res, 400, "Tipo de archivo incorrecto.");
  session.media[input.kind] = { filename: file.name, bytes: Number(file.size), drive_file_id: file.id, uploaded_at: new Date().toISOString() };
  await writeJson(sessionPath(sessionId), session);
  json(res, 200, { ok: true, bytes: session.media[input.kind].bytes });
}
async function runAnalysis(req, res, sessionId) {
  if (storageMode === "drive") return error(res, 501, "El análisis facial y vocal local no está disponible en Vercel.");
  const session = await readJson(sessionPath(sessionId));
  if (session.consent?.optional_analysis !== true) return error(res, 403, "Esta sesión no autorizó el análisis facial y vocal.");
  if (!session.media.video) return error(res, 409, "Primero se necesita el video.");
  const dir = path.join(DATA, "media", sessionId);
  const webm = path.join(dir, "interview.webm");
  const mp4 = path.join(dir, "analysis.mp4");
  const result = { facial: { status: "unavailable" }, voice: { status: "unavailable" },
    note: "Señales exploratorias de la interacción; nunca forman parte de la nota de aprendizaje." };
  try {
    await exec("ffmpeg", ["-y", "-i", webm, "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", mp4], { timeout: 600000, maxBuffer: 1024 * 1024 });
    await exec(PYTHON, [path.join(ROOT, "..", "paciente-simulado", "scripts", "analyze_emotions.py"), mp4,
      path.join(dir, "facial.jsonl"), path.join(dir, "facial.summary.json"), "1"], { timeout: 900000, maxBuffer: 1024 * 1024 });
    result.facial = { status: "ready", summary: await readLocalJson(path.join(dir, "facial.summary.json")) };
  } catch (cause) { result.facial = { status: "unavailable", reason: String(cause.message).slice(0, 180) }; }
  if (session.media.audio) {
    try {
      await exec(PYTHON, [path.join(ROOT, "..", "paciente-simulado", "scripts", "analyze_voice.py"),
        path.join(dir, "student-audio.webm"), path.join(dir, "voice.summary.json")], { timeout: 1800000, maxBuffer: 1024 * 1024 });
      result.voice = { status: "ready", summary: await readLocalJson(path.join(dir, "voice.summary.json")) };
    } catch (cause) { result.voice = { status: "unavailable", reason: String(cause.message).slice(0, 180) }; }
  }
  session.multimodal = { ...result, analyzed_at: new Date().toISOString() };
  await writeJson(sessionPath(sessionId), session);
  json(res, 200, session.multimodal);
}
async function evaluate(req, res, sessionId) {
  const session = await readJson(sessionPath(sessionId));
  if (session.status !== "completed") return error(res, 409, "La entrevista sigue activa.");
  if (storageMode === "drive" && (!session.media.video?.drive_file_id || !session.media.audio?.drive_file_id)) return error(res, 409, "La grabación aún no está completa en Drive.");
  const submission = await readJson(submissionPath(session.submission_id));
  const assignment = assignmentForSession(session, submission);
  const evaluation = await evaluateInterview(assignment, submission, session, { responsesOnly: storageMode === "local" });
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
    "/answer-buffer.js": "answer-buffer.js", "/style.css": "style.css", "/brand.css": "brand.css",
    "/admin": "admin.html", "/admin.html": "admin.html", "/admin.js": "admin.js",
    "/interview-selection.js": "interview-selection.js", "/admin.css": "admin.css" };
  const filename = allowed[pathname];
  if (!filename) return error(res, 404, "No encontrado.");
  const mime = filename.endsWith(".js") ? "text/javascript" : filename.endsWith(".css") ? "text/css" : "text/html";
  const file = await fs.readFile(path.join(ROOT, "public", filename));
  res.writeHead(200, { "Content-Type": `${mime}; charset=utf-8`, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" }); res.end(file);
}

export async function handler(req, res) {
  try {
    const parts = routeParts(req), pathname = `/${parts.join("/")}`;
    if (storageMode === "drive" && req.method === "POST" && req.headers.origin &&
      new URL(req.headers.origin).host !== req.headers.host) return error(res, 403, "Origen no permitido.");
    if (req.method === "POST" && pathname === "/api/teacher/login") {
      const input = await inputJson(req, 4096);
      const cookie = teacherCookie(input.username, input.password, TEACHER_USERS, process.env.AGORA_ADMIN_SESSION_SECRET);
      if (!cookie) return error(res, 401, "Usuario o contraseña docente incorrectos.");
      res.setHeader("Set-Cookie", cookie); return json(res, 200, { ok: true, username: String(input.username).trim().toLocaleLowerCase("es") });
    }
    if (req.method === "POST" && pathname === "/api/teacher/logout") {
      res.setHeader("Set-Cookie", clearTeacherCookie()); return json(res, 200, { ok: true });
    }
    if (req.method === "GET" && pathname === "/api/teacher/me") {
      if (!authorizeTeacher(req, res)) return;
      return json(res, 200, { ok: true, username: storageMode === "local" ? "local" : teacherIdentity(req, TEACHER_USERS, process.env.AGORA_ADMIN_SESSION_SECRET) });
    }
    if (req.method === "GET" && pathname === "/api/catalog") {
      await refreshAssignments(); return json(res, 200, publicCatalog());
    }
    if (req.method === "GET" && pathname === "/api/teacher/assignments") {
      if (!authorizeTeacher(req, res)) return;
      await refreshAssignments(); return json(res, 200, teacherAssignments());
    }
    if (req.method === "POST" && parts[0] === "api" && parts[1] === "teacher" &&
        parts[2] === "assignments" && parts.length === 5) {
      if (!authorizeTeacher(req, res)) return;
      if (parts[4] === "propose") return await proposeTeacherAssessment(req, res, parts[3]);
      if (parts[4] === "publish") return await publishTeacherAssessment(req, res, parts[3]);
    }
    if (req.method === "GET" && pathname === "/api/survey") return json(res, 200, { version: SURVEY_VERSION, items: SURVEY_ITEMS });
    if (req.method === "GET" && pathname === "/api/storage-mode") return json(res, 200, { mode: storageMode });
    if (req.method === "POST" && pathname === "/api/uploads/init") return await initSourceUpload(req, res);
    if (req.method === "POST" && pathname === "/api/uploads/chunk") return await proxyUploadChunk(req, res);
    if (req.method === "POST" && pathname === "/api/submissions") return await createSubmission(req, res);
    if (req.method === "POST" && pathname === "/api/submissions/lookup") return await lookupSubmission(req, res);
    if (req.method === "POST" && parts[0] === "api" && parts[1] === "submissions" && parts.length === 4) {
      if (parts[3] === "replace") return await replaceSubmission(req, res, parts[2]);
      if (parts[3] === "withdraw") return await withdrawSubmission(req, res, parts[2]);
    }
    if (req.method === "POST" && pathname === "/api/sessions") return await startSession(req, res);
    if (req.method === "POST" && parts[0] === "api" && parts[1] === "sessions" && parts.length === 4) {
      const sessionId = parts[2];
      if (["evaluate", "analyze"].includes(parts[3])) { if (!authorizeTeacher(req, res)) return; }
      else if (!await authorizeStudent(req, res, sessionId)) return;
      if (parts[3] === "answer") return await answerQuestion(req, res, sessionId);
      if (parts[3] === "abort") return await abortSession(req, res, sessionId);
      if (parts[3] === "spoken") return await saveSpoken(req, res, sessionId);
      if (parts[3] === "video" || parts[3] === "audio") return await uploadMedia(req, res, sessionId, parts[3]);
      if (parts[3] === "evaluate") return await evaluate(req, res, sessionId);
      if (parts[3] === "analyze") return await runAnalysis(req, res, sessionId);
      if (parts[3] === "survey") return await saveSurvey(req, res, sessionId);
      if (parts[3] === "media-upload") return await initMediaUpload(req, res, sessionId);
      if (parts[3] === "media-complete") return await confirmMediaUpload(req, res, sessionId);
      if (parts[3] === "realtime-connect") {
        if (!isId(sessionId)) return error(res, 400, "Sesión inválida.");
        const session = await readJson(sessionPath(sessionId));
        if (session.consent?.recording !== true || session.status !== "active") return error(res, 403, "La sesión no está autorizada para comenzar la entrevista.");
        if (hasAttemptLimit((await readJson(submissionPath(session.submission_id))).course_id) && attemptExpired(session))
          return error(res, 409, "Esta entrevista expiró tras una hora. Inicia otro intento.");
        const sdp = (await body(req, 1024 * 1024)).toString("utf8");
        if (!sdp.includes("v=0")) return error(res, 400, "Oferta WebRTC inválida.");
        const answer = await createRealtimeCall(sdp);
        res.writeHead(201, { "Content-Type": "application/sdp", "Cache-Control": "no-store" }); return res.end(answer);
      }
    }
    if (req.method === "GET" && pathname === "/api/teacher/submissions") {
      if (!authorizeTeacher(req, res)) return;
      const submissions = await listStored(path.join(DATA, "submissions"));
      const sessions = await listStored(path.join(DATA, "sessions"));
      return json(res, 200, { submissions: submissions.map(({ extracted_text, individual_log_text, submission_key_hash, ...rest }) => rest),
        sessions: sessions.map(({ plan, turns, spoken, assignment_snapshot, session_key_hash, ...rest }) =>
          ({ ...rest, ...interviewCounts(turns), score_ia_orientativo: orientativeScoreForReview({ ...rest, assignment_snapshot }) })) });
    }
    if (req.method === "GET" && pathname === "/api/teacher/surveys") {
      if (!authorizeTeacher(req, res)) return;
      const sessions = await listStored(path.join(DATA, "sessions"));
      return json(res, 200, summarizeSurveys(sessions));
    }
    if (req.method === "POST" && parts[0] === "api" && parts[1] === "teacher" && parts[2] === "sessions" && parts[4] === "review" && parts.length === 5) {
      if (!authorizeTeacher(req, res)) return;
      return await saveTeacherReview(req, res, parts[3]);
    }
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "teacher" && parts[2] === "sessions" && parts.length === 4) {
      if (!authorizeTeacher(req, res)) return;
      if (!isId(parts[3])) return error(res, 400, "Sesión inválida.");
      const session = await readJson(sessionPath(parts[3]));
      const submission = await readJson(submissionPath(session.submission_id));
      const { session_key_hash, ...visibleSession } = session;
      const { submission_key_hash, ...visibleSubmission } = submission;
      return json(res, 200, { session: { ...visibleSession, score_ia_orientativo: orientativeScoreForReview(session) }, submission: visibleSubmission });
    }
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "teacher" && parts[2] === "video" && parts.length === 4) {
      if (!authorizeTeacher(req, res)) return;
      if (!isId(parts[3])) return error(res, 400, "Sesión inválida.");
      const session = await readJson(sessionPath(parts[3]));
      if (!session.media.video) return error(res, 404, "Video no disponible.");
      if (storageMode === "drive") {
        const driveResponse = await openDriveVideo(session.media.video.drive_file_id, req.headers.range || null);
        const headers = { "Content-Type": "video/webm", "Cache-Control": "no-store", "Accept-Ranges": "bytes" };
        if (driveResponse.headers["content-length"]) headers["Content-Length"] = driveResponse.headers["content-length"];
        if (driveResponse.headers["content-range"]) headers["Content-Range"] = driveResponse.headers["content-range"];
        res.writeHead(driveResponse.status || 200, headers);
        return driveResponse.data.pipe(res);
      }
      const original = path.join(DATA, "media", parts[3], "interview.webm");
      const playback = await seekableVideo(original, path.join(DATA, "playback", parts[3], "interview.webm"));
      return await sendLocalMedia(req, res, playback, "video/webm");
    }
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "teacher" && parts[2] === "audio" && parts.length === 4) {
      if (!authorizeTeacher(req, res)) return;
      if (storageMode !== "local" || !isId(parts[3])) return error(res, 404, "Audio no disponible.");
      const session = await readJson(sessionPath(parts[3]));
      if (!session.media?.audio) return error(res, 404, "Audio no disponible.");
      return await sendLocalMedia(req, res, path.join(DATA, "media", parts[3], "student-audio.webm"), "audio/webm");
    }
    if (req.method === "GET" && parts[0] === "api" && parts[1] === "teacher" && parts[2] === "file" && parts.length === 5) {
      if (!authorizeTeacher(req, res)) return;
      if (storageMode !== "local" || !isId(parts[3]) || !["report", "individual"].includes(parts[4])) return error(res, 404, "Archivo no disponible.");
      const submission = await readJson(submissionPath(parts[3]));
      const originalName = parts[4] === "report" ? submission.original_filename : submission.individual_log_filename;
      const fileId = parts[4] === "report" ? submission.drive_file_id : submission.individual_drive_file_id;
      if (!fileId) return error(res, 404, "Archivo no disponible.");
      const localFileName = parts[4] === "report"
        ? submission.local_file_name || `work${submission.file_extension || ""}`
        : submission.individual_local_file_name || `individual-log${path.extname(originalName || "")}`;
      return await sendLocalAttachment(res, path.join(DATA, "files", parts[3], localFileName), originalName);
    }
    if (req.method === "GET") return await staticFile(req, res, pathname);
    error(res, 404, "Ruta no encontrada.");
  } catch (cause) {
    if (cause.code === "ENOENT") return error(res, 404, "No encontrado.");
    const status = cause.status || 500;
    console.error("Ágora:", cause.message);
    error(res, status, status === 500 ? "Error interno. Revisa la consola del servidor." : cause.message);
  }
}

if (!process.env.VERCEL) http.createServer(handler).listen(PORT, HOST, () => console.log(`Ágora: http://${HOST}:${PORT} (piloto local)`));
export default handler;
