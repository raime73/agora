# Ágora · Arquitectura de operación del piloto

Los dos diagramas para compartir describen lo que hace cada persona. Este mapa muestra qué componente realiza cada paso.

![Diagrama de arquitectura de operación del piloto](imagenes/agora-arquitectura.png)

```mermaid
flowchart LR
    subgraph Navegador[Plataforma web en el navegador]
        Alumno[Vista estudiante /<br/>entrega, cámara, voz y encuesta]
        Docente[Panel docente /admin<br/>revisión]
    end
    subgraph Servidor[Servidor local Node.js]
        API[API de entregas<br/>y sesiones]
        Control[Control de entrevista<br/>y comprobación de citas]
    end
    subgraph Datos[Archivos locales]
        Word[Ficha docente Word]
        Skill[Skill de conversión<br/>y validación]
        JSON[JSON de materia<br/>y actividad]
        Registro[Entregas, turnos, video,<br/>valoración y encuesta]
    end
    subgraph Modelos[Servicios de OpenAI]
        Texto[GPT-6 Sol<br/>plan, repregunta, valoración]
        Voz[GPT-Realtime-2<br/>pronuncia preguntas]
        Transcripcion[gpt-live-transcribe<br/>transcribe respuestas]
    end
    Analisis[Scripts de paciente simulado<br/>análisis posterior opcional]

    Word --> Skill --> JSON --> API
    Alumno -->|Entrega y respuestas| API
    API <--> Registro
    API <--> Control
    Control <--> Texto
    Alumno <-->|Audio WebRTC| Voz
    Voz --> Transcripcion
    Transcripcion -->|Evento de transcripción| Alumno
    API -->|Intercambio inicial SDP| Voz
    Docente -->|Revisión| API
    API -->|Video y audio grabados| Analisis
    Analisis -->|Señales exploratorias| Registro
```

## Responsabilidades

| Componente | Hace |
|---|---|
| Ficha Word y skill | El docente expresa los conocimientos relevantes en una ficha editable. La skill comprueba campos y pesos, y crea los JSON sin inventar decisiones pedagógicas. |
| JSON de materia y actividad | Define el contenido que el docente considera relevante, la rúbrica oral y las reglas de pregunta. Se cargan al arrancar el servidor. |
| Servidor Node.js | Vincula persona y entrega, extrae texto, guarda sesiones, limita repreguntas, valida citas y calcula la puntuación desde los niveles de la rúbrica. |
| GPT-6 Sol | Propone preguntas desde el trabajo, decide si una repregunta aporta evidencia y valora las respuestas al final. |
| GPT-Realtime-2 y gpt-live-transcribe | El primero pronuncia la pregunta indicada; el segundo transcribe el audio de entrada en la misma sesión. La conexión WebRTC se establece desde el navegador tras el intercambio SDP con el servidor. |
| Navegador | Presenta pantallas sucesivas de entrega, consentimiento, prueba de dispositivos, instrucciones, entrevista y encuesta final. Obtiene permisos técnicos sin grabar en la vista previa; al inicio formal graba y al terminar sube video y audio. El panel docente es una página separada en `/admin`. |
| Scripts de paciente simulado | Procesan rostro y voz después de la sesión, sólo si el docente lo solicita y están instaladas sus dependencias. |

La IA no publica un resultado al alumno. El docente pide y revisa la valoración. La encuesta de experiencia y el análisis de rostro y voz quedan fuera del cálculo del aprendizaje. El análisis multimodal sólo puede solicitarse si la sesión registra la aceptación opcional. En este piloto todo el servidor y los archivos están en la máquina local; no hay base de datos, LMS ni acceso remoto institucional. La ruta `/admin` no está autenticada.
