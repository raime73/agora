import test from "node:test";
import assert from "node:assert/strict";
import { CONSENT_VERSION, recordConsent } from "../lib/consent.js";

test("la entrevista no puede iniciar sin aceptar la grabación vigente", () => {
  assert.throws(() => recordConsent(), /Debes aceptar/);
  assert.throws(() => recordConsent({ version: CONSENT_VERSION, recording: false }), /Debes aceptar/);
  assert.throws(() => recordConsent({ version: "versión anterior", recording: true }), /Debes aceptar/);
});

test("el consentimiento guarda fecha y deja el análisis adicional como decisión opcional", () => {
  const acceptedAt = "2026-12-03T12:00:00.000Z";
  assert.deepEqual(recordConsent({ version: CONSENT_VERSION, recording: true }, acceptedAt), {
    version: CONSENT_VERSION, recording: true, optional_analysis: false, accepted_at: acceptedAt
  });
  assert.equal(recordConsent({ version: CONSENT_VERSION, recording: true, optional_analysis: true }, acceptedAt).optional_analysis, true);
});
