import test from "node:test";
import assert from "node:assert/strict";
import { catalog, orientativeScoreForReview, quoteIn, scoreOral, validateAssignment } from "../lib/core.js";
import { isAnchoredQuestion, planInterview, planningExcerpt, validatePlannedQuestion, validateQuestion, workEvidence } from "../lib/ai.js";

test("la materia y actividad son válidas y ambas rúbricas suman 100", async () => {
  const { courses, assignments } = await catalog();
  assert.equal(courses.length, 5);
  assert.equal(assignments.length, 6);
  for (const assignment of assignments) {
    assert.equal(validateAssignment(assignment, courses.find((course) => course.course_id === assignment.course_id)), true);
  }
  const urbanismo = assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039");
  const python = assignments.find((item) => item.assignment_id === "fundamentos-programacion-propuesta-python-v1");
  assert.equal(urbanismo.deliverable_requirements.prioritization.maximum, 30);
  assert.equal(python.artifact_expectations.report.scope, "individual");
  assert.equal(python.knowledge_topics.length, 6);
  assert.equal(python.interview_policy.target_questions, 6);
  assert.equal(python.interview_policy.max_questions, 6);
  assert.equal(python.interview_policy.max_followups_per_topic, 0);
  assert.equal(python.question_generation.abstraction_level, "specific");
  assert.equal(python.question_generation.requires_artifact_anchor, true);
  assert.equal(python.oral_rubric.reduce((sum, item) => sum + item.weight, 0), 100);
  const calculo = assignments.find((item) => item.course_id === "calculo-diferencial-integral-ma1054");
  assert.deepEqual(calculo.axes, ["Phoenix, Arizona", "Chihuahua, Chihuahua"]);
  assert.equal(calculo.interview_policy.target_questions, 6);
  assert.equal(calculo.interview_policy.max_questions, 6);
  assert.equal(calculo.interview_policy.max_followups_per_topic, 0);
  assert.equal(calculo.question_generation.requires_artifact_anchor, true);
  assert.match(calculo.scenario_options["Phoenix, Arizona"].source_measure, /millones de galones/);
  assert.match(calculo.scenario_options["Chihuahua, Chihuahua"].source_measure, /m³/);
  assert.match(calculo.deliverable_requirements.platform_upload, /Excel/);
  const estancia = assignments.find((item) => item.course_id === "estancia-investigacion-ma3014");
  const materiaEstancia = courses.find((item) => item.course_id === estancia.course_id);
  assert.equal(materiaEstancia.code, "MA3014");
  assert.equal(materiaEstancia.instructors[0].name, "Saúl Cuen-Rochin");
  assert.equal(estancia.title, "Artículo o reporte de investigación");
  assert.equal(estancia.interview_policy.target_questions, 5);
  assert.equal(estancia.assessment_revision, undefined);
  const laboral = assignments.find((item) => item.course_id === "estancia-laboral-tc3076");
  const materiaLaboral = courses.find((item) => item.course_id === laboral.course_id);
  assert.equal(materiaLaboral.code, "TC3076");
  assert.equal(materiaLaboral.instructors[0].name, "Alberto Aguilar González");
  assert.equal(laboral.artifact_expectations.report.scope, "individual");
  assert.equal(laboral.interview_policy.target_questions, 5);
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

test("un desvío de voz permite mostrar score orientativo sin alterar la valoración guardada", async () => {
  const { assignments } = await catalog();
  const assignment = assignments.find((item) => item.course_id === "calculo-diferencial-integral-ma1054");
  const observations = assignment.oral_rubric.map((item) => ({ criterion_id: item.id, level: 2, not_observed: false }));
  const session = { assignment_snapshot: assignment, evaluation: { score: null, human_review_required: true,
    human_review_reasons: ["La voz pudo apartarse del guion en Q3."], observations } };
  assert.equal(orientativeScoreForReview(session), 50);
  assert.equal(session.evaluation.score, null);
  assert.equal(orientativeScoreForReview({ ...session, evaluation: { ...session.evaluation,
    human_review_reasons: ["Cita oral no verificable: data."] } }), null);
  assert.equal(orientativeScoreForReview({ ...session, evaluation: { ...session.evaluation,
    observations: [{ ...observations[0], not_observed: true }, ...observations.slice(1)] } }), null);
});

test("el control básico rechaza preguntas con validación o dos preguntas", () => {
  assert.equal(validateQuestion("¿Qué evidencia respaldó su decisión?"), true);
  assert.equal(validateQuestion("Excelente. ¿Qué evidencia respaldó su decisión?"), false);
  assert.equal(validateQuestion("¿Qué hicieron? ¿Por qué?"), false);
});

test("Fundamentos permite mencionar decisiones y recursos de Python sin pedir sintaxis", async () => {
  const { assignments } = await catalog();
  const python = assignments.find((item) => item.assignment_id === "fundamentos-programacion-propuesta-python-v1");
  const urbanismo = assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039");
  assert.equal(validatePlannedQuestion(python, "En tu simulador propones usar un while para recorrer eventos, ¿por qué elegirías ese recurso?"), true);
  assert.equal(validatePlannedQuestion(python, "Excelente, tu elección de while es correcta. ¿Por qué?"), false);
  assert.equal(validatePlannedQuestion(urbanismo, "¿Por qué priorizaron la calle Norte 12?"), true);
});

test("el anclaje rechaza preguntas genéricas y citas inventadas", async () => {
  const { assignments } = await catalog();
  const python = assignments.find((item) => item.assignment_id === "fundamentos-programacion-propuesta-python-v1");
  const source = "Elegí reglas explicables para decidir la prioridad simulada. No se conectaría a semáforos reales.";
  assert.equal(isAnchoredQuestion(python, { artifact_quote: "Elegí reglas explicables", question: "En tu simulador elegiste reglas explicables para decidir la prioridad, ¿por qué?" }, source), true);
  assert.equal(isAnchoredQuestion(python, { artifact_quote: "Elegí reglas explicables", question: "¿Por qué tomaste esa decisión en tu proyecto?" }, source), false);
  assert.equal(isAnchoredQuestion(python, { artifact_quote: "Usé una red neuronal", question: "En tu red neuronal, ¿por qué usaste esa técnica?" }, source), false);
  assert.equal(isAnchoredQuestion(python, { artifact_quote: "", question: "¿Por qué elegiste reglas explicables?" }, source), false);
});

test("el plan conserva un fragmento sobre IA aunque esté al final de una entrega larga", async () => {
  const { assignments } = await catalog();
  const source = `${"contexto urbano y movilidad. ".repeat(1500)} Desafía a la IA: rechazamos una cifra inventada.`;
  assert.match(planningExcerpt(assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039"), source), /rechazamos una cifra inventada/);
});

test("el plan identifica si el trabajo es individual o colectivo", async () => {
  const { assignments } = await catalog();
  const submission = { extracted_text: "Una propuesta de ejemplo con datos suficientes para revisar.", individual_log_text: "" };
  const individual = assignments.find((item) => item.assignment_id === "fundamentos-programacion-propuesta-python-v1");
  const team = assignments.find((item) => item.course_id === "urbanismo-ii-arc-1039");
  assert.match(workEvidence(individual, submission), /^PROPUESTA INDIVIDUAL:/);
  assert.match(workEvidence(team, submission), /^REPORTE DEL EQUIPO:/);
});

test("el examen oral cubre cinco conceptos sin archivo ni llamada al planificador", async () => {
  const { assignments } = await catalog();
  const exam = assignments.find((item) => item.assignment_id === "fundamentos-programacion-examen-conceptos-v1");
  assert.equal(exam.assessment_mode, "concept_exam");
  assert.equal(exam.artifact_expectations.report.required, false);
  const plan = await planInterview(exam, { extracted_text: "", individual_log_text: "" });
  assert.deepEqual(plan.map((item) => item.criterion_id), ["for", "while", "if", "match", "functions"]);
  assert.equal(plan.length, 5);
  assert.equal(exam.interview_policy.max_questions, 10);
  assert.ok(plan.every((item) => item.artifact_quote === "" && validateQuestion(item.question)));
  assert.equal(workEvidence(exam, { extracted_text: "", individual_log_text: "" }), "");
});
