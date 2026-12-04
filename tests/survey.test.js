import test from "node:test";
import assert from "node:assert/strict";
import { SURVEY_ITEMS, SURVEY_VERSION, summarizeSurveys, validateSurvey } from "../lib/survey.js";

const answers = Object.fromEntries(SURVEY_ITEMS.map(({ id }, index) => [id, index === 6 ? 2 : 4]));

test("la encuesta exige siete respuestas válidas y limita el comentario", () => {
  assert.deepEqual(validateSurvey({ answers, comment: "  Me dio tiempo para pensar.  " }),
    { version: SURVEY_VERSION, answers, comment: "Me dio tiempo para pensar." });
  assert.throws(() => validateSurvey({ answers: { ...answers, q3: 6 } }), /valor de 1 a 5/);
  assert.throws(() => validateSurvey({ answers: { ...answers, q3: undefined } }), /valor de 1 a 5/);
  assert.throws(() => validateSurvey({ answers, comment: "x".repeat(2001) }), /2000/);
});

test("el resumen de encuestas queda separado de la nota de aprendizaje", () => {
  const summary = summarizeSurveys([{ survey: { version: SURVEY_VERSION, answers } }, { survey: null }]);
  assert.equal(summary.responses, 1);
  assert.equal(summary.items[0].mean, 4);
  assert.deepEqual(summary.items[6].counts, [0, 1, 0, 0, 0]);
  assert.equal("score" in summary, false);
});
