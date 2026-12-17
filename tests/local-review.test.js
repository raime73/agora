import test from "node:test";
import assert from "node:assert/strict";
import { evaluateInterview } from "../lib/ai.js";
import { videoRange } from "../lib/local-video.js";

test("la valoración local no envía la entrega ni señales de video o voz a OpenAI", async () => {
  const previousFetch = globalThis.fetch;
  const previousKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "prueba-local";
  globalThis.fetch = async (_url, options) => {
    const request = JSON.parse(options.body);
    const payload = request.input.find((entry) => entry.role === "user").content;
    assert.doesNotMatch(payload, /SECRETO_DEL_TRABAJO|SECRETO_DEL_VIDEO|student_work/);
    assert.match(payload, /Elegí una función para reutilizar el cálculo/);
    return { ok: true, json: async () => ({ output: [{ content: [{ type: "output_text", text: JSON.stringify({
      observations: [{ criterion_id: "funciones", level: 3, not_observed: false,
        student_quote: "Elegí una función para reutilizar el cálculo", artifact_quote: "", reason: "Explicó su decisión." }],
      summary: "Comprensión sólida.", human_review_reasons: []
    }) }] }] }) };
  };
  try {
    const assignment = { title: "Conceptos", oral_rubric: [{ id: "funciones", weight: 100 }],
      knowledge_topics: [{ criterion_id: "funciones", core_understanding: "Reutilizar", why_relevant: "Organiza", acceptable_variations: [] }] };
    const submission = { axis: "A", extracted_text: "SECRETO_DEL_TRABAJO", individual_log_text: "" };
    const session = { turns: [{ speaker: "agora", text: "¿Para qué usarías una función?" },
      { speaker: "student", text: "Elegí una función para reutilizar el cálculo" }], media: { video: "SECRETO_DEL_VIDEO" } };
    const evaluation = await evaluateInterview(assignment, submission, session, { responsesOnly: true });
    assert.equal(evaluation.basis, "oral_responses_only");
    assert.equal(evaluation.score, 75);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = previousKey;
  }
});

test("el video local admite rangos para reproducir archivos grandes", () => {
  assert.deepEqual(videoRange("bytes=10-19", 100), { start: 10, end: 19, status: 206 });
  assert.deepEqual(videoRange("bytes=-10", 100), { start: 90, end: 99, status: 206 });
  assert.deepEqual(videoRange(null, 100), { start: 0, end: 99, status: 200 });
  assert.equal(videoRange("bytes=100-", 100), null);
});
