import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const DATA = process.env.AGORA_DATA_DIR ? path.resolve(process.env.AGORA_DATA_DIR) : path.join(ROOT, "data");
export const id = () => crypto.randomUUID();
export const hash = (value) => crypto.createHash("sha256").update(value).digest("hex");
export const isId = (value) => typeof value === "string" && /^[a-f0-9-]{36}$/.test(value);

export async function loadEnv() {
  try {
    const raw = await fs.readFile(path.join(ROOT, ".env"), "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, "");
    }
  } catch (error) { if (error.code !== "ENOENT") throw error; }
}

export async function readJson(file) { return JSON.parse(await fs.readFile(file, "utf8")); }
export async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${id()}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  await fs.rename(tmp, file);
}
export const submissionPath = (submissionId) => path.join(DATA, "submissions", `${submissionId}.json`);
export const sessionPath = (sessionId) => path.join(DATA, "sessions", `${sessionId}.json`);

export async function catalog() {
  const coursesDir = path.join(ROOT, "config", "courses");
  const assignmentsDir = path.join(ROOT, "config", "assignments");
  const files = async (dir) => (await fs.readdir(dir)).filter((name) => name.endsWith(".json"));
  const courses = await Promise.all((await files(coursesDir)).map((name) => readJson(path.join(coursesDir, name))));
  const assignments = await Promise.all((await files(assignmentsDir)).map((name) => readJson(path.join(assignmentsDir, name))));
  return { courses, assignments };
}

export function validateAssignment(assignment, course) {
  if (assignment.schema_version !== "agora-assignment-v2") throw new Error("Versión del JSON de actividad no admitida.");
  if (!course || assignment.course_id !== course.course_id) throw new Error("La actividad no pertenece a la materia.");
  const oral = assignment.oral_rubric || [];
  const report = assignment.report_rubric || [];
  if (!oral.length || oral.reduce((sum, item) => sum + item.weight, 0) !== 100) throw new Error("La rúbrica oral debe sumar 100.");
  if (report.length && report.reduce((sum, item) => sum + item.weight, 0) !== 100) throw new Error("La rúbrica del reporte debe sumar 100 si se incluye.");
  const ids = new Set(oral.map((item) => item.id));
  const topics = assignment.knowledge_topics || [];
  const conceptExam = assignment.assessment_mode === "concept_exam";
  if (assignment.assessment_mode && !conceptExam) throw new Error("Modo de actividad inválido.");
  if (!Array.isArray(assignment.axes) || !assignment.axes.length || !Array.isArray(assignment.learning_goals) || !assignment.learning_goals.length) throw new Error("Faltan ejes u objetivos de aprendizaje.");
  if (assignment.artifact_expectations?.report?.required !== !conceptExam || !["team", "individual"].includes(assignment.artifact_expectations.report.scope) ||
    assignment.artifact_expectations?.individual_log?.scope !== "individual" ||
    !Array.isArray(assignment.artifact_expectations.report.look_for) || !Array.isArray(assignment.artifact_expectations.individual_log.look_for)) throw new Error("Falta el modelo de archivos de la entrega.");
  if (!assignment.question_generation?.one_question_at_a_time || !assignment.question_generation?.no_expected_answer_in_question ||
    !assignment.question_generation?.no_correction_during_interview) throw new Error("Faltan las reglas de preguntas neutrales.");
  if (assignment.question_generation.abstraction_level && !["conceptual", "specific"].includes(assignment.question_generation.abstraction_level)) throw new Error("Nivel de abstracción de preguntas inválido.");
  if (assignment.question_generation.requires_artifact_anchor !== undefined && typeof assignment.question_generation.requires_artifact_anchor !== "boolean") throw new Error("Regla de anclaje a la entrega inválida.");
  if (ids.size !== oral.length || topics.length !== oral.length || new Set(topics.map((item) => item.criterion_id)).size !== topics.length) throw new Error("Cada criterio oral requiere exactamente un tema de conocimiento.");
  for (const topic of topics) {
    const criterion = oral.find((item) => item.id === topic.criterion_id);
    if (!criterion || criterion.weight !== topic.weight || typeof topic.core_understanding !== "string" || topic.core_understanding.trim().length < 20 ||
      typeof topic.why_relevant !== "string" || topic.why_relevant.trim().length < 10 ||
      typeof topic.question_focus !== "string" || topic.question_focus.trim().length < 10 ||
      !Array.isArray(topic.artifact_sources) || (conceptExam ? topic.artifact_sources.length !== 0 : !topic.artifact_sources.length) || topic.artifact_sources.some((item) => !["report", "individual_log"].includes(item)) ||
      !Array.isArray(topic.artifact_cues) || !Array.isArray(topic.evidence_to_find) || !topic.evidence_to_find.length ||
      !Array.isArray(topic.decisions_to_probe) || !topic.decisions_to_probe.length ||
      !Array.isArray(topic.reflection_lenses) || !topic.reflection_lenses.length || !Array.isArray(topic.acceptable_variations) || !Array.isArray(topic.avoid_assuming)) {
      throw new Error(`Tema de conocimiento inválido: ${topic.criterion_id || "sin identificador"}.`);
    }
    if (conceptExam && (!topic.initial_question || !topic.application_followup)) throw new Error(`Faltan preguntas del examen: ${topic.criterion_id}.`);
  }
  if (assignment.interview_policy.target_questions !== topics.length || assignment.interview_policy.max_questions < topics.length) throw new Error("La cobertura de preguntas no coincide con los temas.");
  if (conceptExam && (assignment.artifact_expectations.report.scope !== "individual" || assignment.interview_policy.max_followups_per_topic !== 1 ||
    assignment.interview_policy.max_questions !== topics.length * 2 || assignment.question_generation.requires_artifact_anchor !== false)) throw new Error("Configuración del examen de conceptos inválida.");
  return true;
}

export function safeText(value, max = 2000) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
export function normalize(value) { return (typeof value === "string" ? value : "").trim().toLocaleLowerCase("es").replace(/\s+/g, " "); }
export function quoteIn(quote, source) { return !quote || normalize(source).includes(normalize(quote)); }

export function scoreOral(assignment, observations) {
  const byId = new Map(observations.map((entry) => [entry.criterion_id, entry]));
  const errors = [];
  let total = 0;
  for (const criterion of assignment.oral_rubric) {
    const item = byId.get(criterion.id);
    if (!item) errors.push(`Falta ${criterion.id}`);
    else if (!Number.isInteger(item.level) || item.level < 0 || item.level > 4) errors.push(`Nivel inválido: ${criterion.id}`);
    else if (!item.not_observed) total += criterion.weight * item.level / 4;
  }
  if (byId.size !== assignment.oral_rubric.length) errors.push("Hay criterios duplicados o desconocidos.");
  const insufficient = observations.some((item) => item.not_observed);
  return { score: errors.length || insufficient ? null : Math.round(total * 10) / 10, errors, insufficient_evidence: insufficient };
}

export function orientativeScoreForReview(session) {
  const evaluation = session?.evaluation;
  if (!evaluation || evaluation.score != null || !evaluation.human_review_required) return null;
  const reasons = evaluation.human_review_reasons;
  if (!Array.isArray(reasons) || !reasons.length ||
    !reasons.every((reason) => /^La voz pudo apartarse del guion en Q\d+\.$/.test(reason))) return null;
  const rubric = session.assignment_snapshot?.oral_rubric;
  if (!Array.isArray(rubric) || !rubric.length || !Array.isArray(evaluation.observations)) return null;
  return scoreOral({ oral_rubric: rubric }, evaluation.observations).score;
}
