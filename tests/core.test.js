import test from "node:test";
import assert from "node:assert/strict";
import { catalog, quoteIn, scoreOral, validateAssignment } from "../lib/core.js";
import { planningExcerpt, validateQuestion } from "../lib/ai.js";

test("la materia y actividad son válidas y ambas rúbricas suman 100", async () => {
  const { courses, assignments } = await catalog();
  assert.equal(courses.length, 1);
  assert.equal(assignments.length, 1);
  assert.equal(validateAssignment(assignments[0], courses[0]), true);
  assert.equal(assignments[0].deliverable_requirements.prioritization.maximum, 30);
});

test("el mapa de conocimientos cubre cada criterio con el mismo peso", async () => {
  const { courses, assignments } = await catalog();
  const assignment = structuredClone(assignments[0]);
  assignment.knowledge_topics[0].weight = 10;
  assert.throws(() => validateAssignment(assignment, courses[0]), /Tema de conocimiento inválido/);
  assignment.knowledge_topics[0].weight = 20;
  assignment.knowledge_topics.pop();
  assert.throws(() => validateAssignment(assignment, courses[0]), /exactamente un tema/);
});

test("las citas se comprueban en todo el trabajo, incluso después de 500 caracteres", () => {
  const source = `${"texto ".repeat(200)}La estrategia depende del municipio.`;
  assert.equal(quoteIn("La estrategia depende del municipio.", source), true);
  assert.equal(quoteIn("Una estrategia inexistente", source), false);
});

test("el puntaje oral se calcula desde niveles y queda pendiente si faltó evidencia", async () => {
  const { assignments } = await catalog();
  const rubric = assignments[0].oral_rubric;
  const full = rubric.map((item) => ({ criterion_id: item.id, level: 4, not_observed: false }));
  assert.equal(scoreOral(assignments[0], full).score, 100);
  const partial = full.map((item) => ({ ...item, level: 2 }));
  assert.equal(scoreOral(assignments[0], partial).score, 50);
  partial[0].not_observed = true;
  assert.equal(scoreOral(assignments[0], partial).score, null);
});

test("el control básico rechaza preguntas con validación o dos preguntas", () => {
  assert.equal(validateQuestion("¿Qué evidencia respaldó su decisión?"), true);
  assert.equal(validateQuestion("Excelente. ¿Qué evidencia respaldó su decisión?"), false);
  assert.equal(validateQuestion("¿Qué hicieron? ¿Por qué?"), false);
});

test("el plan conserva un fragmento sobre IA aunque esté al final de una entrega larga", async () => {
  const { assignments } = await catalog();
  const source = `${"contexto urbano y movilidad. ".repeat(1500)} Desafía a la IA: rechazamos una cifra inventada.`;
  assert.match(planningExcerpt(assignments[0], source), /rechazamos una cifra inventada/);
});
