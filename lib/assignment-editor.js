import { validateAssignment } from "./core.js";

const editableFields = ["label", "weight", "anchor", "core_understanding", "why_relevant", "question_focus"];

export function editableCriteria(assignment) {
  const topics = new Map(assignment.knowledge_topics.map((topic) => [topic.criterion_id, topic]));
  return assignment.oral_rubric.map((item) => {
    const topic = topics.get(item.id);
    return { criterion_id: item.id, label: item.label, weight: item.weight, anchor: item.anchor,
      core_understanding: topic.core_understanding, why_relevant: topic.why_relevant,
      question_focus: topic.question_focus };
  });
}

export function nextAssignmentVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  if (!match) throw Object.assign(new Error("La versión actual de la actividad no es válida."), { status: 409 });
  return `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
}

export function buildAssessmentRevision(current, course, criteria, teacherText, now = new Date().toISOString()) {
  if (typeof teacherText !== "string" || teacherText.trim().length < 20 || teacherText.length > 10000)
    throw Object.assign(new Error("Describe el enfoque docente en al menos 20 y máximo 10 000 caracteres."), { status: 400 });
  if (!Array.isArray(criteria) || criteria.length !== current.oral_rubric.length)
    throw Object.assign(new Error("La propuesta debe conservar un criterio por cada tema existente."), { status: 400 });
  const expected = new Set(current.oral_rubric.map((item) => item.id));
  const seen = new Set();
  let total = 0;
  const normalized = criteria.map((item) => {
    if (!item || !expected.has(item.criterion_id) || seen.has(item.criterion_id))
      throw Object.assign(new Error("La propuesta contiene criterios desconocidos o repetidos."), { status: 400 });
    seen.add(item.criterion_id);
    const result = { criterion_id: item.criterion_id };
    for (const field of editableFields) {
      if (field === "weight") {
        if (!Number.isInteger(item.weight) || item.weight < 1 || item.weight > 100)
          throw Object.assign(new Error("Cada peso debe ser un número entero entre 1 y 100."), { status: 400 });
        result.weight = item.weight; total += item.weight;
      } else {
        const value = typeof item[field] === "string" ? item[field].trim() : "";
        const minimum = field === "label" ? 3 : field === "why_relevant" || field === "question_focus" ? 10 : 20;
        if (value.length < minimum || value.length > 700)
          throw Object.assign(new Error(`Revisa el texto de «${field}» en ${item.criterion_id}.`), { status: 400 });
        result[field] = value;
      }
    }
    return result;
  });
  if (total !== 100) throw Object.assign(new Error(`Los pesos suman ${total} %; deben sumar 100 %.`), { status: 400 });
  const byId = new Map(normalized.map((item) => [item.criterion_id, item]));
  const next = structuredClone(current);
  next.version = nextAssignmentVersion(current.version);
  next.oral_rubric = next.oral_rubric.map((item) => {
    const update = byId.get(item.id);
    return { ...item, label: update.label, weight: update.weight, anchor: update.anchor };
  });
  next.knowledge_topics = next.knowledge_topics.map((topic) => {
    const update = byId.get(topic.criterion_id);
    return { ...topic, title: update.label, weight: update.weight,
      core_understanding: update.core_understanding, why_relevant: update.why_relevant,
      question_focus: update.question_focus };
  });
  next.assessment_revision = { previous_version: current.version, updated_at: now,
    teacher_text: teacherText.trim() };
  validateAssignment(next, course);
  return next;
}
