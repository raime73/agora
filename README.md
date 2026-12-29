# Ágora: piloto de defensa oral de aprendizaje

Ágora permite entregar un trabajo, reconocer la materia, actividad y docente, y sostener una entrevista de voz sobre decisiones reales de la entrega. La voz pregunta sin enseñar ni calificar en vivo. Después, el docente puede solicitar una valoración de comprensión con evidencia y revisar la grabación.

Diagramas en imagen: [docente](docs/imagenes/agora-docente.png), [estudiante](docs/imagenes/agora-estudiante.png) y [arquitectura](docs/imagenes/agora-arquitectura.png). Las versiones explicadas están en [operación docente](docs/DIAGRAMA_DOCENTE.md), [recorrido del alumno](docs/DIAGRAMA_ESTUDIANTE.md) y [mapa de componentes](docs/ARQUITECTURA_OPERATIVA.md). El docente puede llenar la [ficha Word](docs/PLANTILLA_DOCENTE_AGORA.docx); la skill local [word-a-json-agora](skills/word-a-json-agora/SKILL.md) la convierte en los JSON de materia y actividad.

El [contrato de contenido](docs/CONTRATO_JSON_DOCENTE.md) explica cómo cada tema del JSON guía la interpretación del trabajo y la formulación de preguntas sin revelar respuestas.

La [especificación vigente](SPEC.md) distingue el piloto local del despliegue público. En el público, `/admin` exige una cuenta docente (Raime, Isa o Liz). El estudiante usa una clave aleatoria guardada en su navegador para volver a su entrega; nombre y matrícula no verifican identidad.

Desde la lista de entregas, el estudiante puede reemplazar el archivo mientras no exista ninguna entrevista vinculada. Si ya hay una entrevista, puede retirar la entrega de su lista y cargar una nueva; el expediente retirado y sus entrevistas permanecen disponibles para el docente. Estas acciones requieren la clave aleatoria de esa entrega.

## Arranque local

1. Copiar `.env.example` a `.env` y sustituir el marcador por una clave propia de OpenAI. En este equipo el `.env` local ya está configurado; nunca debe subirse a GitHub.
2. En esta carpeta, ejecutar `npm install` y `npm start` con Node.js 20 o posterior.
3. Abrir `http://127.0.0.1:3100` en Chrome o Edge recientes.
4. El estudiante elige materia, docente y actividad, escribe matrícula y nombre, selecciona su eje y adjunta su trabajo en PDF con texto seleccionable, TXT o Markdown. Indica equipo sólo cuando la actividad es colectiva. Si hay un archivo individual o bitácora separado, lo adjunta en el segundo campo.
5. Después avanza por pantallas separadas: información y consentimiento, prueba de cámara y micrófono sin grabación, e instrucciones. El botón **Siguiente: iniciar entrevista y grabación** es el inicio formal. Antes de ese clic no se graba nada.
6. Al terminar la entrevista, se detiene y guarda la grabación. El estudiante responde una encuesta final de siete afirmaciones (escala 1–5) y un comentario opcional. La encuesta no afecta la valoración de aprendizaje.
7. El docente abre `http://127.0.0.1:3100/admin` directamente. En el piloto local no se pide contraseña; en el despliegue público sí. Allí puede consultar expedientes, video, valoración por criterio y encuesta, generar la valoración y registrar su revisión. En **Editar criterios de una materia**, puede desplegar **Ver especificaciones activas** para volver a consultar el texto docente, los criterios y sus porcentajes y descripciones tras guardar una versión. La clave de OpenAI permanece en el servidor.

La [guía de despliegue](docs/DESPLIEGUE_VERCEL.md) describe las credenciales, el almacenamiento privado en Google Drive y los límites operativos de la versión pública.

## Consultar y valorar los expedientes de Drive en esta computadora

La copia privada de Drive se guarda en `data/drive-export/` y la carpeta de trabajo para el panel en `data/drive-import/`. Ambas están excluidas de Git. Desde esta carpeta:

```bash
npm run drive:download
npm run drive:import
npm run start:drive-local
```

Abrir `http://127.0.0.1:3101/admin`. La descarga directa no pasa por Vercel y se puede repetir: verifica tamaño y MD5 de cada archivo y omite los ya copiados. La importación conserva los expedientes que ya tengan valoraciones locales; los videos se enlazan a la copia sin duplicarlos cuando el sistema de archivos lo permite. Drive no se modifica. Cierra el servidor local cuando termines de revisar datos personales.

Si Drive contiene una grabación cuyo nombre identifica inequívocamente el folio de sesión, pero la sesión no registra la confirmación de carga, la importación la enlaza en la copia local y la marca como recuperada. No cambia el estado de la entrevista ni el registro original de Drive.
Cuando sólo existe la pista de audio, el expediente ofrece un reproductor de audio e indica que falta el video.

En el expediente, **Valorar respuestas con IA** examina solo las preguntas y respuestas de la entrevista, con la rúbrica oral de esa actividad. No envía a OpenAI el trabajo, el video ni la voz en esta valoración. **Analizar video y voz** es una acción independiente y nunca cambia la nota. Se habilita únicamente si la sesión registra autorización específica `optional_analysis=true`. Las entrevistas ya recogidas en el sitio público registran `false`, por lo que pueden verse y valorarse académicamente, pero no deben procesarse facial ni vocalmente con este botón.

En `/admin`, **Valorar todas las pendientes** procesa una por una las entrevistas terminadas y aún sin valoración que coincidan con los filtros actuales. Muestra el número antes de empezar, confirma el gasto potencial de OpenAI, permite detenerse después de la valoración en curso y conserva lo ya guardado para reanudar luego. El **score de IA** aparece en la tarjeta de cada intento y junto al estudiante; **Ordenar → Mayor score de IA** pone primero las entrevistas terminadas con mayor puntuación. La valoración es preliminar y el docente debe revisarla antes de usarla académicamente.

Si el único motivo para anular un score fue que la voz registrada pudo apartarse del guion y todos los niveles de la rúbrica quedaron completos, el panel muestra un **score IA orientativo** calculado desde esos niveles. La valoración guardada permanece sin score y exige revisión docente; no se realiza otra llamada a OpenAI. Si hay otras alertas o falta evidencia, no se muestra un número.

La clave `OPENAI_API_KEY` del paciente simulado se copió a `Agora/.env` sólo para este entorno local, tal como solicitó el propietario. `.env` tiene permisos `0600` y está excluido del control de versiones. Cambiar la clave en el proyecto de paciente **no** actualiza automáticamente esta copia.

## Configurar otra actividad

El docente llena `docs/PLANTILLA_DOCENTE_AGORA.docx` y puede pedir a Codex: «Usa `$word-a-json-agora` con esta ficha para generar la materia y la actividad». La skill entrega ambos JSON para revisión y señala los campos o pesos faltantes. También se puede ejecutar el conversor directamente con `python3 skills/word-a-json-agora/scripts/convert.py FICHA.docx --output-dir SALIDA`. Una vez revisados, se colocan los archivos en `config/courses/` y `config/assignments/` y se reinicia Ágora. No se sobrescribe una actividad que ya tenga entrevistas: se crea otra versión.

## Modelos

| Función | Paciente simulado | Evaluador Hackathon | Ágora |
|---|---|---|---|
| Voz | `gpt-realtime` | `gpt-realtime-2` por defecto en código | `gpt-realtime-2` |
| Transcripción de entrada | `gpt-4o-mini-transcribe` | Configurable | `gpt-live-transcribe` |
| Interpretación y valoración | Documento de diseño: `gpt-5.4-mini` | `gpt-4o-2024-11-20` para evaluación integral; S2 configurable | `gpt-6-sol` |

Ágora usa la misma **API Realtime por WebRTC** y la misma cuenta de OpenAI que paciente simulado, pero usa un modelo de voz y otro de texto para planear y valorar. Los tres modelos son configurables en `.env`. `gpt-realtime-2` no produce la nota: sólo pronuncia preguntas; `gpt-6-sol` prepara preguntas y clasifica evidencia. La aritmética de la rúbrica se hace en el servidor.

Para controlar consumo, las llamadas de texto usan razonamiento bajo, límites de salida por tarea y fragmentos acotados del reporte y la bitácora. El servidor registra únicamente los conteos de tokens de entrada y salida de cada llamada, sin imprimir los trabajos ni la clave. Los límites pueden requerir ajuste tras probar entregas reales largas.

## Contratos de contenido

- `config/courses/urbanismo-ii.json`: datos duraderos de Urbanismo II y competencia de la unidad.
- `config/assignments/urbanismo-ii-u2-proyecto1.json`: encargo versionado con mapa de conocimientos, evidencias a buscar, decisiones a explorar, rúbrica del documento y defensa oral.
- `config/courses/fundamentos-programacion.json` y `config/assignments/fundamentos-programacion-propuesta-python.json`: piloto de propuestas individuales de Python. Los diez conceptos del formato Word se agrupan en seis criterios amplios de comprensión; la entrevista hace exactamente seis preguntas, sin repreguntas. Cada pregunta se ancla en una decisión comprobable de la entrega y explora por qué se tomó, cuándo sirve o cómo se verificaría. Puede nombrar recursos de Python usados en la propuesta sin pedir sintaxis. El docente debe revisar las ponderaciones propuestas antes de usarlas como calificación oficial.
- `config/courses/calculo-diferencial-integral.json` y `config/assignments/calculo-crisis-hidrica-emprendimiento.json`: actividad de Raime Bustos con dos situaciones alternativas, Phoenix o Chihuahua. La defensa individual del trabajo colectivo plantea seis preguntas sobre datos, modelo, derivada, integral, solución e impacto. Cada pregunta debe citar una decisión real del reporte. El libro de Excel se entrega al docente por el canal habitual; el PDF que se carga en Ágora debe incluir los resultados necesarios para interpretarlo. El encabezado del PDF de la consigna dice `MA1054`, aunque su nombre de archivo dice `MA10154`; confirmar el código de materia antes de usarlo administrativamente.

La [calibración de preguntas de Python](docs/CALIBRACION_PREGUNTAS_PYTHON.md) registra ejemplos generados con la entrega sintética del semáforo y con un proyecto distinto para comprobar que las preguntas cambian con el trabajo.
- `demo/fundamentos-programacion-semaforo-sintetico.docx` y su PDF: ejemplo ficticio de propuesta individual para probar la entrevista. El Excel de eventos se describe en el documento, pero no se creó ni se adjunta. Para cargarlo en Ágora se usa el PDF.
- `config/schemas/assignment-v2.schema.json`: contrato de estructura para actividades nuevas.
- `data/submissions/*.json`: entregas vinculadas a materia, actividad, docente, matrícula y equipo en modo local. El reporte del equipo y la bitácora individual opcional quedan en `data/files/`.
- `data/sessions/*.json`: plan, turnos, copia de la versión del encargo, hash, grabaciones, valoraciones, revisión docente y encuesta final en modo local. La copia impide que un cambio posterior al JSON altere la valoración de una entrevista ya hecha. El video y audio separado quedan en `data/media/`. En modo público, Google Drive privado guarda estos registros y archivos.

Fundamentos de programación muestra a Raime Bustos como docente y ofrece dos actividades: una propuesta individual de proyecto y un examen oral de conceptos. El examen no pide archivo: tras identificar al estudiante y aceptar la grabación, pregunta por `for`, `while`, `if`, `match` y funciones. Tiene cinco preguntas iniciales fijas y hasta una repregunta de aplicación por concepto, sólo si el alumno todavía no explicó cuándo lo usaría. Su rúbrica oral piloto asigna 20 puntos a cada concepto. Urbanismo II conserva un nombre genérico porque sus fuentes no identifican inequívocamente al docente; editar `instructors` en su JSON antes de usarlo con un grupo real.

Cuando una materia tiene más de una actividad, la pantalla inicial las muestra como tarjetas seleccionables. Al completar la entrevista, confirmar video y audio y enviar la encuesta, Ágora muestra un comprobante para captura con nombre, matrícula, materia, actividad, fecha y folio de sesión. El docente puede buscar el folio en `/admin`. Las sesiones interrumpidas o con grabación incompleta no muestran ese comprobante.

En Fundamentos de programación y Cálculo diferencial e integral, cada estudiante dispone de **tres entrevistas completas por actividad**. El límite se calcula por matrícula, materia, docente y actividad, incluso si vuelve a cargar el archivo. Una entrevista interrumpida no consume un intento; una activa reserva un cupo durante una hora y luego expira. El servidor bloquea el cuarto inicio y la pantalla muestra los intentos disponibles. Como la matrícula aún no se autentica institucionalmente, este límite depende del identificador que declara el alumno y no sustituye una política de identidad formal.

## Conducta del entrevistador

Ágora genera una pregunta inicial por cada criterio de defensa. La propuesta de proyecto en Python tiene seis criterios y no permite repreguntas; el examen de conceptos usa sus cinco preguntas del JSON y permite una repregunta condicional por tema; Urbanismo II conserva hasta tres adicionales. La entrevista pregunta por fundamento, evidencia, alternativas, límites y contribución individual según la actividad. El planificador distingue las entregas colectivas de las individuales y no presume que una propuesta ya se implementó. En la propuesta de Python pregunta por circunstancias y razones del diseño; en el examen pregunta para qué sirven los recursos y, sólo si falta, en qué situación se usarían. No corrige, felicita, revela respuestas ni sugiere pasos durante la conversación. El modelo de voz pronuncia las preguntas; el servidor conserva el texto esperado y la transcripción de lo pronunciado cuando está disponible. La detección semántica de voz espera más cuando una frase queda en suspenso; la interfaz reúne fragmentos transcritos y concede 3.5 segundos adicionales antes de enviar una respuesta sustantiva. El alumno puede pulsar **Terminar respuesta** para cerrar antes o para enviar una respuesta breve. Una pausa inicial no avanza la entrevista.

La valoración posterior conserva citas por criterio y calcula el total con los pesos del JSON. En la versión local importada de Drive utiliza solo las respuestas y preguntas; en el sitio público también recibe la entrega como contexto. Si faltan criterios, citas verificables o hubo una falla de seguimiento, deja la nota pendiente de revisión humana. La rúbrica del reporte original se conserva como referencia docente y **no** se confunde con la rúbrica oral propuesta.

El panel `/admin` muestra cada criterio, sus citas y razones en formato legible. El docente puede dejar una revisión local como «revisión concluida» o «necesita seguimiento»; esto no publica una calificación. La encuesta posterior tiene un resumen separado de siete afirmaciones y nunca entra al cálculo de la nota.

## Video y señales multimodales

Se graba el video del estudiante y la conversación completa. El micrófono del estudiante se guarda también en una pista separada. Desde el panel docente se puede ejecutar la cadena facial y vocal existente del proyecto de paciente simulado (`scripts/analyze_emotions.py` y `scripts/analyze_voice.py`). Requiere `ffmpeg`, Python y los paquetes y pesos usados allí. Para habilitarlo, crear un entorno en esta carpeta con `python3 -m venv .venv` e instalar `../paciente-simulado/scripts/requirements.txt` en ese entorno; el servidor lo detecta al iniciar. El modelo vocal descarga pesos grandes en su primera ejecución. Si faltan dependencias, se muestra `unavailable`. Los resultados son exploratorios; no se interpretan como sentimientos internos ni afectan la nota de aprendizaje.

El alumno acepta explícitamente la grabación antes de probar los dispositivos. El servidor guarda la versión y fecha de esa aceptación con la sesión y rechaza iniciar sin ella. El análisis facial y vocal tiene una casilla **opcional** separada; si no se acepta, el servidor no lo ejecuta. Los archivos quedan en el equipo local y esta versión no aplica todavía un borrado automático.

## Estado y límites del piloto

Esta versión se vincula a una entrega cargada en Ágora. La búsqueda usa matrícula y nombre, sin comprobar identidad institucional. El modo público protege el panel docente con contraseña y requiere la clave aleatoria de la entrega para retomarla o administrarla desde el navegador donde se cargó. Si se borran los datos del navegador, el estudiante necesita volver a subir el trabajo. El estudiante puede reemplazar un archivo antes de cualquier entrevista o retirar una entrega de su lista; retirar no borra el expediente ni las entrevistas del docente. Todavía faltan inicio de sesión institucional, recuperación de sesiones, política de retención y borrado permanente, pruebas de accesibilidad y pruebas con alumnos reales. El ejemplo recibido es una consigna, no una entrega estudiantil; aún no se ha comprobado la personalización de preguntas con un trabajo auténtico.

En Vercel se graban video y voz y se guardan en Drive; el análisis facial y vocal que depende de Python y `ffmpeg` permanece disponible sólo en local. No participa en la valoración del aprendizaje.

El análisis facial y vocal es opcional y posterior. Su ausencia no invalida una entrevista correctamente registrada. Las notas orales requieren calibración con docentes antes de usarse como calificación oficial.
