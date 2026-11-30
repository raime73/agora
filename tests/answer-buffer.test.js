import test from "node:test";
import assert from "node:assert/strict";
import { createAnswerBuffer } from "../public/answer-buffer.js";
import { realtimeSession } from "../lib/ai.js";

function clock() {
  let now = 0, nextId = 0;
  const pending = new Map();
  return {
    setTimer(callback, delay) { const id = ++nextId; pending.set(id, { at: now + delay, callback }); return id; },
    clearTimer(id) { pending.delete(id); },
    advance(ms) {
      const target = now + ms;
      while (true) {
        const next = [...pending].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > target) break;
        now = next[1].at;
        pending.delete(next[0]);
        next[1].callback();
      }
      now = target;
    }
  };
}

test("una pausa y un titubeo no envían una respuesta incompleta", () => {
  const time = clock(), answers = [];
  const buffer = createAnswerBuffer({ ...time, delayMs: 3500, onReady: (text) => answers.push(text) });
  buffer.reset("Q1");
  time.advance(20000);
  assert.deepEqual(answers, []);
  buffer.speechStarted();
  buffer.speechStopped();
  buffer.addTranscript("Eh, este...");
  time.advance(20000);
  assert.deepEqual(answers, []);
  assert.equal(buffer.canFinish(), true);
});

test("retomar la voz cancela el avance y une los fragmentos de la respuesta", () => {
  const time = clock(), answers = [];
  const buffer = createAnswerBuffer({ ...time, delayMs: 3500, onReady: (text) => answers.push(text) });
  buffer.reset("Q1");
  buffer.speechStarted();
  buffer.speechStopped();
  buffer.addTranscript("Primero revisamos la evidencia disponible.");
  time.advance(3000);
  buffer.speechStarted();
  time.advance(3000);
  assert.deepEqual(answers, []);
  buffer.speechStopped();
  buffer.addTranscript("Después cambiamos la hipótesis inicial.");
  time.advance(3499);
  assert.deepEqual(answers, []);
  time.advance(1);
  assert.deepEqual(answers, ["Primero revisamos la evidencia disponible. Después cambiamos la hipótesis inicial."]);
});

test("el alumno puede cerrar una respuesta breve y el cambio de pregunta cancela pendientes", () => {
  const time = clock(), answers = [];
  const buffer = createAnswerBuffer({ ...time, onReady: (text) => answers.push(text) });
  buffer.reset("Q1");
  buffer.addTranscript("No lo sé.");
  time.advance(10000);
  assert.deepEqual(answers, []);
  assert.equal(buffer.finish(), "No lo sé.");
  buffer.reset("Q2");
  buffer.addTranscript("Esta fue nuestra decisión inicial.");
  buffer.reset("Q3");
  time.advance(10000);
  assert.deepEqual(answers, []);
});

test("espera la transcripción del último segmento antes de enviar la respuesta", () => {
  const time = clock(), answers = [];
  const buffer = createAnswerBuffer({ ...time, onReady: (text) => answers.push(text) });
  buffer.reset("Q1");
  buffer.speechStarted();
  buffer.speechStopped("segmento-1");
  buffer.addTranscript("Primero revisamos la evidencia disponible.", "segmento-1");
  time.advance(2500);
  buffer.speechStarted();
  buffer.speechStopped("segmento-2");
  time.advance(10000);
  assert.deepEqual(answers, []);
  buffer.addTranscript("Después cambiamos la hipótesis inicial.", "segmento-2");
  time.advance(3500);
  assert.deepEqual(answers, ["Primero revisamos la evidencia disponible. Después cambiamos la hipótesis inicial."]);
});

test("la sesión de voz permite pausas y nunca crea una respuesta automática", () => {
  assert.deepEqual(realtimeSession().audio.input.turn_detection, {
    type: "semantic_vad", eagerness: "low", create_response: false, interrupt_response: false
  });
});
