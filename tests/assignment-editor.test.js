import test from "node:test";
import assert from "node:assert/strict";
import { catalog } from "../lib/core.js";
import { buildAssessmentRevision, editableCriteria, nextAssignmentVersion } from "../lib/assignment-editor.js";

test("el enfoque docente genera una versión nueva sin alterar la actividad original", async () => {
  const data = await catalog();
  const original = data.assignments.find((item) => item.assignment_id.includes("calculo"));
  const course = data.courses.find((item) => item.course_id === original.course_id);
  const criteria = editableCriteria(original);
  criteria[0].weight += 5;
  criteria[1].weight -= 5;
  criteria[0].anchor = "Explica con sus palabras el origen de los datos y los límites de las conclusiones posibles.";
  const updated = buildAssessmentRevision(original, course, criteria,
    "Quiero valorar cómo justifican los datos y reconocen sus límites.", "2026-12-16T12:00:00Z");
  assert.equal(updated.version, nextAssignmentVersion(original.version));
  assert.equal(updated.oral_rubric[0].weight, original.oral_rubric[0].weight + 5);
  assert.equal(updated.knowledge_topics[0].weight, updated.oral_rubric[0].weight);
  assert.equal(original.oral_rubric[0].weight, 15);
  assert.equal(updated.assessment_revision.previous_version, original.version);
});

test("la revisión rechaza pesos incompletos y criterios inventados", async () => {
  const data = await catalog();
  const original = data.assignments[0];
  const course = data.courses.find((item) => item.course_id === original.course_id);
  const criteria = editableCriteria(original);
  assert.throws(() => buildAssessmentRevision(original, course,
    criteria.map((item, index) => index === 0 ? { ...item, weight: item.weight + 1 } : item),
    "Quiero revisar las decisiones y sus razones en la entrevista."), /suman 101/);
  assert.throws(() => buildAssessmentRevision(original, course,
    criteria.map((item, index) => index === 0 ? { ...item, criterion_id: "inventado" } : item),
    "Quiero revisar las decisiones y sus razones en la entrevista."), /desconocidos/);
});
