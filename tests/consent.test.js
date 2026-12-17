import test from "node:test";
import assert from "node:assert/strict";
import { CONSENT_VERSION, recordConsent } from "../lib/consent.js";

test("la entrevista exige grabación y análisis vigentes", () => {
  assert.throws(() => recordConsent(), /Debes aceptar/);
  assert.throws(() => recordConsent({ version: CONSENT_VERSION, recording: false, optional_analysis: true }), /Debes aceptar/);
  assert.throws(() => recordConsent({ version: CONSENT_VERSION, recording: true, optional_analysis: false }), /Debes aceptar/);
  assert.throws(() => recordConsent({ version: "versión anterior", recording: true, optional_analysis: true }), /Debes aceptar/);
});

test("el consentimiento guarda fecha y ambas autorizaciones", () => {
  const acceptedAt = "2026-12-03T12:00:00.000Z";
  assert.deepEqual(recordConsent({ version: CONSENT_VERSION, recording: true, optional_analysis: true }, acceptedAt), {
    version: CONSENT_VERSION, recording: true, optional_analysis: true, accepted_at: acceptedAt
  });
});
