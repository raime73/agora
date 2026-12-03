import test from "node:test";
import assert from "node:assert/strict";
import { catalog, quoteIn, scoreOral, validateAssignment } from "../lib/core.js";
import { planningExcerpt, validatePlannedQuestion, validateQuestion, workEvidence } from "../lib/ai.js";

test("la materia y actividad son válidas y ambas rúbricas suman 100", async () => {
  const { courses, assignments } = await catalog();
  assert.equal(courses.length, 2);
  assert.equal(assignments.length, 2);
  for (const assignment of assignments) {
    assert.equal(validateAssignment(assignment, courses.find((course) => course.course_id === assignment.course_id)), true);
  }
  const urbanismo = assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039");
  const python = assignments.find((item) => item.course_id === "fundamentos-de-programacion");
  assert.equal(urbanismo.deliverable_requirements.prioritization.maximum, 30);
  assert.equal(python.artifact_expectations.report.scope, "individual");
  assert.equal(python.knowledge_topics.length, 6);
  assert.equal(python.interview_policy.target_questions, 6);
  assert.equal(python.interview_policy.max_questions, 6);
  assert.equal(python.interview_policy.max_followups_per_topic, 0);
  assert.equal(python.question_generation.abstraction_level, "conceptual");
  assert.equal(python.knowledge_topics.every((item) => validatePlannedQuestion(python, item.question_focus)), true);
  assert.equal(python.oral_rubric.reduce((sum, item) => sum + item.weight, 0), 100);
});

test("el mapa de conocimientos cubre cada criterio con el mismo peso", async () => {
  const { courses, assignments } = await catalog();
  const assignment = structuredClone(assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039"));
  const course = courses.find((item) => item.course_id === assignment.course_id);
  assignment.knowledge_topics[0].weight = 10;
  assert.throws(() => validateAssignment(assignment, course), /Tema de conocimiento inválido/);
  assignment.knowledge_topics[0].weight = 20;
  assignment.knowledge_topics.pop();
  assert.throws(() => validateAssignment(assignment, course), /exactamente un tema/);
});

test("las citas se comprueban en todo el trabajo, incluso después de 500 caracteres", () => {
  const source = `${"texto ".repeat(200)}La estrategia depende del municipio.`;
  assert.equal(quoteIn("La estrategia depende del municipio.", source), true);
  assert.equal(quoteIn("Una estrategia inexistente", source), false);
});

test("el puntaje oral se calcula desde niveles y queda pendiente si faltó evidencia", async () => {
  const { assignments } = await catalog();
  const assignment = assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039");
  const rubric = assignment.oral_rubric;
  const full = rubric.map((item) => ({ criterion_id: item.id, level: 4, not_observed: false }));
  assert.equal(scoreOral(assignment, full).score, 100);
  const partial = full.map((item) => ({ ...item, level: 2 }));
  assert.equal(scoreOral(assignment, partial).score, 50);
  partial[0].not_observed = true;
  assert.equal(scoreOral(assignment, partial).score, null);
});

test("el control básico rechaza preguntas con validación o dos preguntas", () => {
  assert.equal(validateQuestion("¿Qué evidencia respaldó su decisión?"), true);
  assert.equal(validateQuestion("Excelente. ¿Qué evidencia respaldó su decisión?"), false);
  assert.equal(validateQuestion("¿Qué hicieron? ¿Por qué?"), false);
});

test("las preguntas conceptuales evitan cifras, campos y sintaxis del caso", async () => {
  const { assignments } = await catalog();
  const python = assignments.find((item) => item.course_id === "fundamentos-de-programacion");
  const urbanismo = assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039");
  assert.equal(validatePlannedQuestion(python, "¿Por qué elegiste 0.60 como umbral para Norte?"), false);
  assert.equal(validatePlannedQuestion(python, "¿Qué harías con vehiculos_sensor_60s?"), false);
  assert.equal(validatePlannedQuestion(python, "¿Cuándo usarías un while en tu proyecto?"), false);
  assert.equal(validatePlannedQuestion(python, "¿En qué circunstancias cambiarías tu manera de organizar los datos?"), true);
  assert.equal(validatePlannedQuestion(urbanismo, "¿Por qué priorizaron la calle Norte 12?"), true);
});

test("el plan conserva un fragmento sobre IA aunque esté al final de una entrega larga", async () => {
  const { assignments } = await catalog();
  const source = `${"contexto urbano y movilidad. ".repeat(1500)} Desafía a la IA: rechazamos una cifra inventada.`;
  assert.match(planningExcerpt(assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039"), source), /rechazamos una cifra inventada/);
});

test("el plan identifica si el trabajo es individual o colectivo", async () => {
  const { assignments } = await catalog();
  const submission = { extracted_text: "Una propuesta de ejemplo con datos suficientes para revisar.", individual_log_text: "" };
  const individual = assignments.find((item) => item.course_id === "fundamentos-de-programacion");
  const team = assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039");
  assert.match(workEvidence(individual, submission), /^PROPUESTA INDIVIDUAL:/);
  assert.match(workEvidence(team, submission), /^REPORTE DEL EQUIPO:/);
});
