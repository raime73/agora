# Cambios al JSON inicial de Urbanismo II

| Cambio | Motivo |
|---|---|
| Separé **materia** y **actividad** en dos JSON versionados. | La competencia de Urbanismo II es reutilizable; el proyecto de la Unidad 2 tiene requisitos, caso y rúbrica propios. Así puede haber otro proyecto final sin duplicar todo el programa. |
| Añadí `course_id`, `assignment_id`, `version` y referencia a fuentes. | Vinculan una entrega a la consigna exacta que estaba vigente y hacen auditable una evaluación posterior. |
| Añadí `instructors` en la materia. | Permite seleccionar docente. El nombre queda genérico hasta que se confirme, porque la consigna no lo especifica inequívocamente. |
| Separé `report_rubric` de `oral_rubric`. | El PDF asigna 100 puntos al documento colectivo; la defensa individual necesita valorar comprensión demostrada, sin copiar porcentajes de formato o cantidad de imágenes. Los pesos orales son una propuesta pendiente de calibración docente. |
| Transformé `preguntas_evaluador_ia` en `topic_seeds` con `criterion_id`, foco y pistas de localización. | Las preguntas del borrador eran útiles como ejemplos, pero un guion literal no se adapta a lo que cada equipo realmente entregó. La IA formula preguntas a partir del archivo y de cada respuesta. |
| Añadí `deliverable_requirements`. | El PDF especifica 5–10 afirmaciones iniciales, FODA con cinco elementos por cuadrante, tres problemas mínimos, matriz de seis criterios, visión de 100–150 palabras, tres estrategias, ocho evidencias, bitácora individual y análisis de tres respuestas de IA. No estaban todos en el borrador. |
| Añadí ejes, límite de preguntas y prohibiciones de conducta. | Ayudan a ubicar la evidencia de cada equipo y a impedir que el entrevistador corrija o sugiera respuestas. |
| Mantuve los seis criterios de priorización y el máximo de 30 puntos. | Están en la consigna y son centrales para defender por qué se eligió el problema. |
| Marqué una diferencia del PDF para revisión docente. | El cuerpo del encargo exige **mínimo tres** problemas; la rúbrica describe **cuatro o más** para la banda más alta. Ágora conserva el mínimo de tres como requisito y no penaliza oralmente una cantidad que podría responder a esa ambigüedad. |
| Traté los requisitos de extensión y cantidad como contexto del trabajo, no como demostración oral automática. | Un alumno puede cumplir el formato y no entender sus decisiones, o explicar bien una decisión aunque el reporte tenga una omisión formal. |
| Añadí `observable_process`, `ai_use_policy` y `teacher_anchor`. | La consigna describe un proceso de observación a propuesta, un semáforo de usos de IA y descriptores concretos de la rúbrica. Esto da contexto al planificador sin convertir el reporte en una calificación oral automática. |
| Admití la bitácora individual como archivo separado y opcional. | La consigna la pide a cada alumno, mientras que el reporte es colectivo. El sistema debe distinguir ambas fuentes para preguntar por decisiones propias y del equipo sin atribuirlas de antemano. |

El JSON original aportó la intención pedagógica, los ejes, los objetivos y las cuatro familias de preguntas. Los PDF de la actividad y del programa se usaron para precisar requisitos y separar lo que corresponde al documento de lo que la entrevista puede observar.

## Versión 2 y ficha docente

| Cambio | Motivo |
|---|---|
| Sustituí `topic_seeds` por `knowledge_topics`. | Una pista de búsqueda no explica qué comprensión considera relevante el docente. Cada tema ahora contiene comprensión esencial, propósito, archivos y evidencias a examinar, decisiones para explorar, dimensiones de reflexión, alternativas defendibles y supuestos que la IA debe evitar. |
| Vinculé cada tema a un criterio oral y comprobé que pesos y cobertura coincidan. | La entrevista pregunta una vez por tema y la valoración usa el mismo mapa; los pesos deben sumar 100. |
| Añadí `artifact_expectations`. | Distingue el reporte principal del archivo individual y permite señalar si éste es obligatorio. |
| Añadí `question_generation` con reglas fijas. | La ficha docente define qué aprender; el sistema conserva la regla de preguntar sin revelar respuestas ni corregir durante la defensa. |
| Hice opcional `report_rubric` para actividades nuevas. | La defensa oral puede configurarse aunque el docente no quiera automatizar la valoración del documento; la rúbrica documental de Urbanismo II se conserva. |
| Creé una plantilla Word y una skill de conversión. | El docente puede llenar una ficha legible y obtener JSON validado sin editar código. El convertidor no inventa conocimientos ni pesos faltantes. |

La plantilla admite varios temas; los seis espacios iniciales corresponden al ejemplo de Urbanismo II. El JSON de una actividad diferente se genera desde su propia ficha. Los términos de `core_understanding` orientan la interpretación de la IA, pero el planificador recibe la instrucción de no recitarlos ni colocarlos como pistas dentro de la pregunta.
