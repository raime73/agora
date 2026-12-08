export const CONSENT_VERSION = "agora-pilot-2026-12-04";

export function recordConsent(input, acceptedAt = new Date().toISOString()) {
  if (input?.recording !== true || input?.version !== CONSENT_VERSION) {
    throw Object.assign(new Error("Debes aceptar la información de grabación antes de iniciar la entrevista."), { status: 400 });
  }
  return {
    version: CONSENT_VERSION,
    recording: true,
    optional_analysis: input.optional_analysis === true,
    accepted_at: acceptedAt
  };
}
