# Diseño pedagógico y técnico de Ágora

## Propósito

Ágora reúne evidencia de comprensión individual mediante una defensa oral de una tarea ya entregada. La entrevista examina decisiones, fundamentos, uso de evidencia, alternativas, límites, transferencia y aporte personal. Las preguntas pueden provocar reflexión, pero su función principal es observar lo que el alumno entiende. La IA no enseña, corrige ni adelanta la respuesta durante la defensa.

## Qué se tomó de los proyectos anteriores

| Origen | Elemento aprovechado | Adaptación en Ágora |
|---|---|---|
| Paciente simulado | Perfil JSON, voz en tiempo real por WebRTC, video y análisis facial/vocal posterior | Dos JSON de contenido (materia y actividad), misma cuenta/API, grabación y análisis opcional. La voz funciona como interfaz de la entrevista. |
| Evaluador Hackathon | Separación entre entrevista y valoración, preguntas sobre lo realmente dicho, prohibición de enseñar o calificar en vivo | El servidor planifica preguntas desde la entrega, decide repreguntas desde respuestas y ejecuta la valoración sólo después. La voz tiene permiso únicamente para pronunciar el texto asignado. |

En paciente simulado, el modelo representa a una persona y puede reaccionar dentro de un personaje. En Ágora el interlocutor es un entrevistador académico: el contenido de sus preguntas proviene de un planificador controlado por la consigna y la evidencia. Del evaluador Hackathon se retiene la curiosidad neutral de la fase de entrevista y el aislamiento de la fase de valoración. La defensa no usa la modalidad rígida sin repreguntas porque el objetivo es explorar la comprensión.

## Flujo

1. El docente llena una ficha Word con materia, actividad, entregables y mapa de conocimientos. La skill `word-a-json-agora` la convierte en JSON de materia y actividad versionada; detiene la publicación si faltan campos o los pesos no suman 100.
2. El alumno selecciona materia, actividad y docente, se identifica y sube el reporte. Puede adjuntar su bitácora individual por separado.
3. El servidor extrae texto, guarda los originales y liga la entrega a la consigna y al alumno.
4. El planificador usa el mapa de conocimientos del JSON para interpretar fragmentos concretos de la entrega y genera una pregunta por criterio. Verifica que las citas realmente estén en los archivos y no revela las explicaciones esperadas por el docente.
5. La voz formula una pregunta a la vez. Las respuestas se transcriben y registran; hasta tres repreguntas adicionales pueden explorar una decisión, su evidencia, una alternativa o un límite.
6. Terminada la entrevista, el docente solicita la valoración. El modelo registra un nivel y una razón por criterio con citas de la respuesta. El servidor comprueba citas y calcula la puntuación. La revisión humana queda marcada si falta evidencia.
7. El video y el audio del estudiante se pueden revisar. Su análisis facial/vocal es exploratorio y queda fuera de la nota.

## Calibración de las preguntas

- La primera pregunta debe anclarse a una frase, decisión o evidencia de la entrega cuando exista. Si el contenido falta, pregunta por el proceso sin atribuir hechos inexistentes.
- El reporte es del equipo; la bitácora es personal. La pregunta no supone que el alumno hizo una parte concreta hasta que él lo explique.
- Una sola pregunta, abierta y breve. Se excluyen elogios, correcciones, juicios, respuestas sugeridas y preguntas dobles.
- Una repregunta sólo se justifica si puede aportar evidencia nueva sobre la respuesta previa. No se usa para insistir en una respuesta «correcta».
- La evaluación oral valora el razonamiento demostrado, no la extensión del reporte, la seguridad al hablar ni la apariencia.

## Aplicación a Urbanismo II

La consigna real exige pasar de la observación del entorno a una estrategia urbana sustentada. El proyecto usa el caso de la colonia FOVISSSTE Las Fuentes y propone seis ejes de defensa: manejo de evidencia, proceso estratégico, decisiones, transferencia, uso crítico de IA y autoría/comprensión del equipo. La rúbrica documental de ocho apartados se conserva en el JSON como referencia; la rúbrica oral de seis apartados es una propuesta para calibrar con el docente. La bitácora «Yo + IA» se acepta aparte porque el documento colectivo no basta para observar su uso individual de IA.

El cuerpo del encargo pide tres problemas candidatos como mínimo y su banda superior de rúbrica habla de cuatro o más. El JSON conserva esta diferencia explícitamente y la defensa no penaliza por ella de forma automática. Los requisitos de páginas, palabras y cantidad de evidencias sirven de contexto; no sustituyen una explicación oral.

## Límites del piloto

La coincidencia de nombre y matrícula sólo encuentra entregas guardadas en Ágora; no consulta un LMS ni comprueba identidad institucional. La revisión docente está abierta en el piloto local. No se asigna una nota oficial sin calibración con entrevistas reales y docentes. El análisis facial y vocal sólo describe patrones computacionales de la grabación; no demuestra emociones internas, honestidad ni aprendizaje. El despliegue escolar necesitará autenticación, roles, política de conservación y borrado de grabaciones, accesibilidad y revisión de sesgos.
