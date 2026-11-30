---
name: word-a-json-agora
description: Convierte una ficha docente de Ágora en Word en JSON de materia y actividad para entrevistas orales basadas en la entrega. Úsala cuando el usuario entregue la plantilla docente completada o pida actualizar esos JSON desde ella.
---

# Word a JSON de Ágora

Usa la ficha Word completada como declaración del docente sobre la materia, la tarea y los saberes que deben observarse en la defensa. La entrega del estudiante es evidencia posterior, no una fuente para rellenar campos que el docente omitió.

Este skill pertenece al proyecto que contiene este `SKILL.md`. La raíz del proyecto está dos directorios arriba de esta carpeta; la plantilla está en `docs/PLANTILLA_DOCENTE_AGORA.docx` y el contrato en `config/schemas/assignment-v2.schema.json` dentro de esa raíz.

## Conversión

1. Lee la ficha y comprueba que los campos de materia, actividad y al menos un tema estén completos. Los códigos entre corchetes en la primera columna vinculan cada respuesta al JSON.
2. Ejecuta `scripts/convert.py RUTA.docx --output-dir DIRECTORIO_TEMPORAL`. El script produce un JSON de materia y otro de actividad, valida identificadores, temas, pesos y políticas de entrevista, y no sobrescribe archivos existentes sin `--force`.
3. Revisa los JSON generados frente al Word. En especial, verifica `core_understanding`, `why_relevant`, `artifact_sources`, `evidence_to_find`, `decisions_to_probe` y `avoid_assuming` de cada tema. No conviertas ejemplos de preguntas en un cuestionario fijo ni añadas respuestas correctas no declaradas.
4. Para incorporarlos a Ágora, coloca los JSON validados en `config/courses/` y `config/assignments/`. Comprueba que `validateAssignment` los acepta y reinicia el servidor para cargar el nuevo catálogo.

Si la ficha tiene contradicciones, campos obligatorios vacíos o pesos que no suman 100, entrega el diagnóstico y deja el JSON pendiente de publicación. No completes juicios pedagógicos por conjetura. Si sólo faltan identificadores, el script puede derivarlos del nombre; confirma que no colisionan con una actividad existente.

La skill no publica notas, no envía mensajes y no cambia una actividad ya usada por alumnos sin una versión nueva. El JSON de actividad sigue el contrato `config/schemas/assignment-v2.schema.json` del proyecto. La política fija de pregunta prohíbe revelar respuestas, corregir y calificar durante la entrevista.
