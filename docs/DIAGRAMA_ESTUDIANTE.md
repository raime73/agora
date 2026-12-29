# Ágora · Operación para el estudiante

En Ágora defiendes tu trabajo explicando cómo llegaste a tus decisiones. La entrevista se basa en tu entrega y en lo que respondes durante la conversación.

![Diagrama de operación para el alumno](imagenes/agora-estudiante.png)

```mermaid
flowchart TD
    P[El docente configura la actividad<br/>con una ficha Word que Ágora convierte en JSON] --> A[Abre Ágora]
    A --> B[Selecciona materia,<br/>docente y actividad]
    B --> C[Escribe matrícula, nombre,<br/>equipo y eje de trabajo]
    C --> D{¿Tu entrega ya está<br/>registrada en Ágora?}
    D -- No --> E[Adjunta el reporte del equipo<br/>y, si va aparte, tu bitácora individual]
    D -- Sí --> F[Busca tu entrega con<br/>nombre y matrícula]
    E --> H[Lee y acepta la información<br/>de grabación y datos]
    F --> G[Elige una entrega de la lista]
    G --> H
    H --> H2[Prueba cámara y micrófono<br/>en vista previa sin grabación]
    H2 --> H3[Lee las instrucciones<br/>en una pantalla aparte]
    H3 --> H4[Pulsa Siguiente: iniciar<br/>entrevista y grabación]
    H4 --> I[Ágora lee la entrega y prepara<br/>preguntas sobre decisiones concretas]
    I --> J[Escucha una pregunta]
    J --> K[Explica tu razonamiento<br/>en voz alta]
    K --> L[La respuesta se transcribe<br/>y queda registrada]
    L --> M{¿Ágora necesita aclarar<br/>algo de esa respuesta?}
    M -- Sí --> N[Hace una repregunta breve<br/>sobre lo que acabas de decir]
    N --> K
    M -- No --> O{¿Falta otro tema<br/>de la defensa?}
    O -- Sí --> J
    O -- No --> S[Se guardan la entrevista,<br/>el video y el audio]
    S --> Q[Responde la encuesta final<br/>sin efecto en la nota]
    Q --> R[Termina el proceso<br/>el docente revisa después]
```

Ágora pregunta por evidencia, fundamentos, alternativas, límites, uso de IA y contribución personal. No te dice durante la entrevista si una respuesta es correcta, no te da pistas y no muestra una calificación al terminar. Si falla la transcripción, puedes escribir la respuesta en el campo de respaldo. Si interrumpes la sesión, queda sin valoración.

En tu lista puedes reemplazar el archivo si todavía no tiene entrevistas. Si ya hay alguna, puedes retirar la entrega de tu lista y subir otra. El docente conserva la entrega retirada y las entrevistas asociadas; para reemplazar o retirar necesitas el acceso guardado en el navegador donde registraste la entrega.

La grabación empieza sólo después de pulsar el botón final de inicio. La casilla de análisis facial y vocal posterior es opcional y no influye en la valoración académica.

La grabación se detiene al terminar la defensa. Entonces aparece una encuesta de siete afirmaciones sobre la experiencia y un comentario opcional. Sus respuestas no afectan la nota.

Puedes pensar antes de hablar y hacer pausas durante la respuesta. Ágora espera unos segundos tras un fragmento transcrito y reúne lo que digas si continúas. Cuando termines, también puedes pulsar **Terminar respuesta**. Una respuesta muy breve espera ese botón para evitar que un titubeo avance la entrevista.

**Alcance actual:** la plataforma sólo encuentra entregas registradas en Ágora. Nombre y matrícula sirven para buscarlas, pero este piloto todavía no está conectado al sistema de identidad de la escuela.
