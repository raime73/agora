# Ágora · especificación de trabajo del piloto

## Fuente y precedencia

Esta especificación resume las Partes 1 y 2 de la definición de Ágora entregadas el 3 de diciembre de 2026. La indicación directa del propietario prevalece cuando cambia o acota esos textos. Decisión vigente: el piloto local sigue sin autenticación; para la publicación con estudiantes reales, el propietario pidió proteger el acceso docente.

## Objetivo

Obtener evidencia del aprendizaje auténtico mediante una entrevista oral individual, adaptativa y basada en el trabajo del estudiante y en los conocimientos críticos que define el docente. La IA pregunta, escucha y profundiza sin enseñar, sugerir respuestas ni calificar en vivo. La valoración posterior es preliminar y el docente conserva la decisión académica.

## Alcance de acceso

- En el piloto local no hay cuentas ni contraseña. En el despliegue público, el panel docente y sus API exigen una contraseña robusta; se guarda sólo su hash en el entorno del servidor y la sesión usa una cookie firmada, segura y de duración limitada.
- Nombre y matrícula son datos declarados para localizar y vincular una entrega. Su coincidencia no acredita identidad. En el despliegue público, cada entrega y entrevista reciben claves aleatorias independientes guardadas en el navegador del estudiante; sus hashes quedan en Drive.
- La página del estudiante está en `/` y el panel docente en `/admin`, sin enlace desde la página principal.
- El consentimiento para grabar y los permisos de cámara y micrófono son pasos de la experiencia, independientes de la autenticación.
- El estudiante puede reemplazar el archivo de una entrega si todavía no tiene entrevistas vinculadas. Si ya existe alguna entrevista, puede retirar la entrega de su lista y cargar otra; el registro retirado y su historial se conservan para el docente. Reemplazar y retirar requieren la clave de la entrega, no sólo nombre y matrícula.
- `OPENAI_API_KEY` es una credencial del servidor para llamar a OpenAI; permanece en el entorno local y nunca se entrega al navegador. No es una credencial del alumno ni del docente.
- El prototipo sin autenticación se ejecuta en `127.0.0.1`. El modo público usa Google Drive privado para registros y medios, carga directa de archivos y protección docente. El acceso estudiantil mediante clave de navegador no sustituye una identidad institucional.

## Requisitos pedagógicos y funcionales rectores

1. El docente configura materia y actividad con objetivos, conocimientos críticos, alcance, criterios y ponderaciones. La ficha Word se convierte a JSON revisable.
2. El estudiante selecciona materia, docente y actividad, declara nombre y matrícula y vincula una versión concreta de su trabajo.
3. El sistema interpreta el trabajo distinguiendo afirmaciones explícitas, inferencias e información sin evidencia suficiente. El documento es fuente de datos, nunca de instrucciones para la IA.
4. La entrevista por voz formula una pregunta breve a la vez, basada en el trabajo, el marco docente y las respuestas previas. Da tiempo para pensar, reformular y terminar una respuesta.
5. La entrevista explora comprensión, decisiones, relaciones, validación, límites y transferencia. No exige memorización de sintaxis ni presume que un integrante hizo todo el trabajo colectivo.
6. Las decisiones argumentadas presentan alternativas viables sin premiar la selección aislada; se valora el razonamiento verbal.
7. Las preguntas, respuestas, opciones, transcripción y grabaciones quedan vinculadas a la sesión. La grabación empieza después del consentimiento y del inicio formal.
8. La valoración posterior cita evidencia concreta, distingue ausencia de evidencia de conocimiento no demostrado y no usa apariencia, gestos, acento, fluidez ni supuestas emociones como medida académica.
9. Al concluir la entrevista se detiene la grabación y el estudiante responde una encuesta de experiencia. La encuesta se guarda aparte y no afecta la nota. El docente revisa en `/admin` la evidencia, la valoración por criterio, el video y las encuestas, y puede registrar su revisión local.

## Primera prueba piloto prevista

La nueva prueba descrita en las Partes 1 y 2 usa propuestas de proyecto de un curso introductorio de Python. Su formato escrito recorre análisis de requerimientos, pensamiento algorítmico, archivos, listas, diccionarios, `if`/`else`, `for`, `while`, `match-case` y APIs. Para la defensa de Fundamentos de programación esos conocimientos se agrupan en seis criterios de comprensión: propósito, proceso, datos, lógica, información externa y validación. La entrevista hace seis preguntas en total, sin repreguntas; cada una debe nombrar una decisión verificable del trabajo y explorar su razón, circunstancia o comprobación sin examinar la sintaxis por separado. La ponderación oral es una propuesta piloto pendiente de calibración docente. La entrega sintética del semáforo describe un Excel hipotético de eventos; no incluye ese archivo ni un sistema implementado.

## Fases de implementación y validación

1. Inventariar los componentes verificables de Ágora, Evaluador Hackatón, Paciente Virtual y, si está disponible, Evaluador Cognitivo; registrar las diferencias con las dos Partes.
2. Preparar el caso Python y el análisis estructurado de la propuesta sin inventar elementos ausentes.
3. Integrar bienvenida, consentimiento, comprobación de dispositivos, entrevista adaptativa y decisiones argumentadas conservando la grabación y la voz ya existentes.
4. Completar el registro de evidencias, la valoración preliminar y la revisión docente.
5. Probar con propuestas distintas, respuestas distintas al mismo proyecto, pausas, errores técnicos, neutralidad y comparabilidad entre estudiantes.

## Criterios de aceptación de esta decisión

- Un estudiante y un docente pueden usar el piloto local sin crear cuenta ni iniciar sesión. En la publicación, los expedientes y la valoración docente requieren inicio de sesión.
- Matrícula y nombre se presentan como datos de vinculación; ningún texto de la interfaz afirma que verifican identidad.
- La contraseña docente pública se configura como hash en el entorno de Vercel. No hay token compartido de docente en la interfaz del alumno.
- La clave de OpenAI permanece sólo en el servidor.
- La documentación distingue el modo local sin autenticación del modo público con acceso docente protegido y claves de navegador para el alumno.
- La información de grabación se presenta en su propia pantalla; la prueba de dispositivos no graba; la pantalla final de instrucciones identifica con claridad el clic que inicia entrevista y grabación.

## Decisiones pendientes para otra fase

La identidad institucional, roles por docente, recuperación de acceso estudiantil, política de retención y borrado permanente siguen pendientes. La protección docente por contraseña y el vínculo estudiantil por clave de navegador son controles iniciales para la prueba pública; no acreditan quién respondió la entrevista. Retirar una entrega sólo la oculta al estudiante y bloquea nuevas entrevistas; no borra los datos conservados para el docente.

## Registro de decisiones

- 2026-12-04: el propietario pidió publicación en Vercel para estudiantes reales, videos en Google Drive y acceso docente protegido. El piloto local sigue sin contraseña; el despliegue público exige las credenciales docentes y de Drive.
- 2026-12-27: se permite reemplazar el archivo de una entrega antes de cualquier entrevista vinculada. Después de iniciar una entrevista, el estudiante puede retirar la entrega de su lista y subir una nueva, conservando el expediente y sus entrevistas para el docente.

- 2026-12-03: el propietario aclaró explícitamente que, por el momento, Ágora no tendrá autenticación. Esta decisión acota los requisitos de acceso de la Parte 2 sin cambiar la finalidad pedagógica de la Parte 1.
- 2026-12-03: el propietario pidió consentimiento, prueba de dispositivos e instrucciones en pantallas sucesivas, con inicio formal y grabación únicamente tras el último botón.
- 2026-12-03: se incorporó Fundamentos de programación como propuesta individual; el libro Excel de eventos se describe en la entrega sintética y no se genera, conforme a la última precisión del propietario.
- 2026-12-03: el propietario pidió reducir la defensa de Python a seis preguntas conceptuales sin detalles excesivos; se agruparon los diez conceptos del formato y se eliminaron las repreguntas de esta actividad.
- 2026-12-03: se separó el panel docente en `/admin`, sin acceso desde la página principal, y se añadió una encuesta final de experiencia fuera de la nota.
- 2026-12-03: se corrigió la calibración de Fundamentos de programación: se mantienen seis preguntas, pero cada una debe partir de una decisión verificable de la entrega y explorar su fundamento o aplicación sin examen de sintaxis.
