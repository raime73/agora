export const CONSENT_VERSION = "agora-pilot-2026-12-14";

export function recordConsent(input, acceptedAt = new Date().toISOString()) {
  if (input?.recording !== true || input?.optional_analysis !== true || input?.version !== CONSENT_VERSION) {
    throw Object.assign(new Error("Debes aceptar la grabación y el análisis facial y vocal antes de iniciar la entrevista."), { status: 400 });
  }
  return {
    version: CONSENT_VERSION,
    recording: true,
    optional_analysis: true,
    accepted_at: acceptedAt
  };
}
