# Contrato de contenido para actividades Ágora

La ficha Word registra lo que el docente considera importante aprender. La skill `word-a-json-agora` la transforma en dos archivos: un JSON de materia y un JSON de actividad. El alumno no ve los campos de interpretación; ve preguntas construidas desde su entrega.

## Qué expresa cada capa

| Capa | Campos principales | Función |
|---|---|---|
| Materia | `course_id`, competencias, unidad y docente | Identifica el marco académico que se reutiliza entre actividades. |
| Actividad | `assignment_id`, versión, contexto, objetivos y ejes | Define el encargo concreto que el alumno selecciona. |
| Archivos esperados | `artifact_expectations` | Distingue el trabajo principal del archivo individual y señala qué contenido buscar. |
| Mapa de conocimientos | `knowledge_topics` | Relaciona cada conocimiento con evidencia del archivo, decisiones que el alumno puede explicar y dimensiones de reflexión. |
| Valoración oral | `oral_rubric` | Define pesos y evidencia oral suficiente. El conversor la deriva de los temas; el docente sólo llena los temas una vez. |
| Límites de entrevista | `interview_policy`, `question_generation` | Define cantidad máxima, repreguntas y nivel de detalle (`abstraction_level`), además de prohibir respuestas o correcciones. |

## Forma de un tema

```json
{
  "criterion_id": "decisions",
  "title": "Fundamentar decisiones",
  "weight": 20,
  "core_understanding": "Priorizar requiere comparar problemas con criterios y evidencia explícitos.",
  "why_relevant": "Permite defender y revisar la elección del problema urbano.",
  "question_focus": "Por qué se eligió un problema frente a otra alternativa",
  "artifact_sources": ["report"],
  "artifact_cues": ["priorización", "urgencia"],
  "evidence_to_find": ["matriz de criterios", "justificación de puntajes"],
  "decisions_to_probe": ["elegir un problema", "descartar una alternativa"],
  "reflection_lenses": ["fundamento", "alternativa", "límite"],
  "acceptable_variations": ["otra prioridad si los criterios y evidencias la sostienen"],
  "avoid_assuming": ["que el puntaje por sí solo justifica la elección"]
}
```

El modelo usa `core_understanding` y `why_relevant` para saber **qué observar**, y `artifact_sources`, `artifact_cues` y `evidence_to_find` para ubicar **dónde mirar**. `decisions_to_probe` y `reflection_lenses` orientan preguntas abiertas sobre el razonamiento del alumno. `acceptable_variations` evita imponer una solución única; `avoid_assuming` impide atribuir al alumno hechos o aportes que el archivo no demuestra. El código verifica que haya un tema por criterio oral y que los pesos coincidan y sumen 100.

## Separación entre pregunta y valoración

En la entrevista, el planificador recibe el mapa y fragmentos del trabajo. Con `abstraction_level: "specific"` formula una pregunta breve sobre una decisión o evidencia concreta. Si `requires_artifact_anchor: true`, cada pregunta debe apoyarse en una cita verificable de la entrega y compartir con ella al menos dos términos significativos; si falla, el sistema regenera el plan una vez y después informa el error, sin sustituirlo por preguntas genéricas. Con `abstraction_level: "conceptual"` puede preguntar por el propósito general. La especificidad del caso no implica pedir sintaxis o memorizar cifras. En ambos casos evita sugerir la respuesta. La voz sólo pronuncia la pregunta. Las repreguntas parten de lo que dijo el estudiante y se limitan por el JSON; `max_questions` igual a `target_questions` y `max_followups_per_topic: 0` las desactivan.

Un formato escrito puede recorrer más conceptos que los que se entrevistan por separado. La actividad de Fundamentos de programación agrupa diez conceptos del Word en seis criterios orales amplios y hace exactamente seis preguntas, cada una situada en el proyecto entregado.

Después de terminar, la valoración usa la rúbrica, el mapa y la transcripción. El reporte proporciona contexto, pero el nivel se sustenta en una cita literal de la explicación oral. Si falta evidencia o una cita no se comprueba, el puntaje queda pendiente de revisión humana. El análisis de rostro y voz no participa en esta valoración.

La estructura formal está en `config/schemas/assignment-v2.schema.json`. El ejemplo completo de Urbanismo II está en `config/assignments/urbanismo-ii-u2-proyecto1.json`. La ficha Word se encuentra en `docs/PLANTILLA_DOCENTE_AGORA.docx`.
