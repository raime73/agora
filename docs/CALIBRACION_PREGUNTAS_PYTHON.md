# Calibración de preguntas para Fundamentos de programación

La actividad usa seis criterios de comprensión y hace exactamente seis preguntas. El `question_focus` de cada tema orienta el razonamiento que se quiere observar; no es una pregunta lista para pronunciar. El planificador debe leer la entrega, elegir una decisión escrita por el estudiante y redactar una pregunta breve sobre su razón, circunstancia o comprobación. La voz no enseña ni corrige.

## Por qué se ajustó

La versión 1.1.0 pedía preguntas «conceptuales» y prohibía mencionar cifras, columnas y estructuras como `while`. El validador descartaba preguntas situadas en el proyecto y, si una pregunta no pasaba, la reemplazaba por una formulación genérica. La versión 1.2.0 permite nombrar esos elementos para situar una decisión, sin exigir memorizarlos. Cada pregunta necesita una cita verificable del trabajo y un vínculo léxico con ella. Si el plan falla, se regenera una vez; nunca se sustituye por una pregunta genérica.

## Prueba con la entrega sintética del semáforo

El planificador produjo estas seis preguntas a partir del PDF de prueba; las citas se verificaron contra el texto de la entrega:

1. ¿Por qué limitaste el simulador a no conectarse a semáforos reales ni hacer cambios en la vía?
2. ¿Por qué comprobarías columnas, unidades, rangos y fecha antes de agrupar los registros de la hoja?
3. ¿Por qué propusiste una lista para la sucesión de eventos y un diccionario para los datos de cada sentido?
4. ¿En qué circunstancia terminaría el `while` de la simulación antes de agotar los instantes del lote?
5. ¿Cómo decidirías si usar los conteos de la API de cámara al revisar su concordancia con el sensor?
6. ¿Qué observarías en la prueba donde la cámara estima 40 vehículos y el sensor registra 12 para comprobar que se trató la discrepancia como propusiste?

Como control, se probó una propuesta distinta, de préstamos de biblioteca. Preguntó por pagos y multas excluidos, la lectura de un CSV, listas y diccionarios de libros, un `for` para el reporte diario, la decisión de no usar API por la conexión y un préstamo con código inexistente. El contenido de las preguntas cambió con el trabajo.

Las preguntas son una muestra de generación, no un guion fijo. Cada entrevista nueva genera su propio plan desde la versión de la actividad y la entrega seleccionada.
