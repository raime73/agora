export const SURVEY_VERSION = "agora-experience-v1";

export const SURVEY_ITEMS = Object.freeze([
  { id: "q1", label: "La entrevista me permitió explicar lo que comprendo sobre mi trabajo." },
  { id: "q2", label: "Las preguntas se relacionaron con las decisiones de mi entrega." },
  { id: "q3", label: "La conversación con Ágora se sintió natural." },
  { id: "q4", label: "Tuve tiempo suficiente para pensar y completar mis respuestas." },
  { id: "q5", label: "Las preguntas me ayudaron a reflexionar sin sugerirme respuestas." },
  { id: "q6", label: "Me sentí cómodo conversando con el sistema de voz." },
  { id: "q7", label: "Me sentí nervioso durante la entrevista." }
]);

export function validateSurvey(input) {
  const answers = input?.answers;
  if (!answers || typeof answers !== "object" || Array.isArray(answers)) throw Object.assign(new Error("Responde las siete afirmaciones."), { status: 400 });
  const normalized = {};
  for (const { id } of SURVEY_ITEMS) {
    const value = Number(answers[id]);
    if (!Number.isInteger(value) || value < 1 || value > 5) throw Object.assign(new Error("Responde las siete afirmaciones con un valor de 1 a 5."), { status: 400 });
    normalized[id] = value;
  }
  const comment = typeof input.comment === "string" ? input.comment.trim() : "";
  if (comment.length > 2000) throw Object.assign(new Error("El comentario debe tener como máximo 2000 caracteres."), { status: 400 });
  return { version: SURVEY_VERSION, answers: normalized, comment };
}

export function summarizeSurveys(sessions) {
  const surveys = sessions.map((session) => session.survey).filter((survey) => survey?.version === SURVEY_VERSION &&
    SURVEY_ITEMS.every(({ id }) => Number.isInteger(survey.answers?.[id])));
  return {
    responses: surveys.length,
    scale: { 1: "Muy en desacuerdo", 3: "Neutral", 5: "Muy de acuerdo" },
    items: SURVEY_ITEMS.map(({ id, label }) => {
      const values = surveys.map((survey) => survey.answers[id]);
      const counts = [1, 2, 3, 4, 5].map((value) => values.filter((answer) => answer === value).length);
      return { id, label, count: values.length,
        mean: values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length * 100) / 100 : null,
        counts };
    })
  };
}
