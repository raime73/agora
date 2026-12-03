# Ágora · Operación para el docente

Ágora entrevista a cada estudiante sobre el trabajo que entregó. El docente conserva la revisión final de la evidencia y de la valoración oral.

![Diagrama de operación para el docente](imagenes/agora-docente.png)

```mermaid
flowchart TD
    A[Llenar la ficha docente<br/>en Word] --> A2[La skill convierte la ficha<br/>en JSON de materia y actividad]
    A2 --> A3{¿Campos, temas y pesos<br/>son válidos?}
    A3 -- No --> A
    A3 -- Sí --> B[Revisar los JSON e iniciar Ágora<br/>para cargar el catálogo]
    B --> C[Los estudiantes registran su entrega<br/>y realizan la defensa oral]
    C --> D[Entrar a Revisión docente]
    D --> E[Elegir una sesión terminada]
    E --> F[Revisar reporte, bitácora individual,<br/>preguntas, respuestas y video]
    F --> G[Solicitar valoración oral]
    G --> H[La IA valora las respuestas<br/>con contexto de la entrega y criterios del JSON]
    H --> I{¿Hay evidencia suficiente<br/>y se superan los controles?}
    I -- Sí --> J[Puntaje propuesto<br/>con citas y razones]
    I -- No --> K[Sin puntaje automático<br/>señal de revisión humana]
    J --> L[El docente revisa la valoración<br/>y toma la decisión académica]
    K --> L
    F -. Si el alumno lo autorizó .-> M[Señales de rostro y voz]
    M -. No forman parte de la nota .-> L
```

## Qué prepara el docente

- **Ficha Word:** materia, tarea, archivos esperados y un bloque por conocimiento que desea observar. Los pesos de los temas deben sumar 100.
- **Skill de conversión:** transforma la ficha en JSON de materia y actividad; marca campos vacíos o contradicciones para que el docente los corrija.
- **Actividad JSON:** guarda la intención docente, evidencias a buscar, decisiones a explorar, criterios orales y reglas de pregunta. Un proyecto final distinto tendría su propio JSON.
- **Entrega:** el estudiante carga el reporte colectivo y puede añadir la bitácora individual si está separada.

## Qué recibe al revisar

El panel muestra la entrega extraída, la bitácora, los turnos de la entrevista y el video. Al pulsar **Generar valoración**, Ágora devuelve observaciones por criterio con citas de las respuestas y un puntaje propuesto sólo cuando la evidencia es suficiente. El docente puede solicitar aparte el análisis facial y vocal sólo si el estudiante marcó la autorización opcional; es exploratorio y no cambia la nota.

**Alcance actual:** la ficha Word se convierte con una skill; todavía no hay un editor dentro de la web. Es un piloto local sin autenticación docente ni institucional y sin publicación automática de resultados al alumno. La rúbrica oral propuesta necesita calibración docente antes de emplearse como calificación oficial.
