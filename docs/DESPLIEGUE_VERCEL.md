# Publicación de Ágora en Vercel

## Diseño de esta versión

Vercel ejecuta el servidor de Node y sirve las pantallas. Google Drive guarda las entregas, los registros JSON, el video y el audio en una carpeta privada `Agora`. El navegador envía archivos y grabaciones al servidor de Ágora en fragmentos de 3 MB; el servidor los transfiere a Drive con una autorización temporal firmada. Así se evita que el navegador dependa de la respuesta CORS de Drive. La clave de Google y la clave de OpenAI permanecen en el servidor. `/admin` y todas las API docentes requieren una de las tres cuentas docentes. El piloto local conserva su comportamiento sin inicio de sesión.

## Preparación

1. Instalar dependencias con `npm install` y ejecutar `npm test`.
2. Generar las cuentas Raime, Isa y Liz, sus hashes y el secreto de cookie con `node tools/generate_admin_credentials.mjs`. Se guardan sólo en `secrets/admin.generated.env`, que está excluido de Git. Cada contraseña en texto se entrega a su destinatario por un canal privado.
3. Usar el cliente OAuth del proyecto de Google Cloud de Ágora con redirección `http://127.0.0.1:53682/oauth2callback` y el alcance limitado `drive.file`. Pasar el archivo JSON local a `node tools/setup_drive_oauth.mjs secrets/agora-oauth-client.json`. Autorizar Google con `alexraime02@gmail.com`. El script crea una carpeta privada `Datos de Agora`, accesible por la aplicación. Después se puede colocar esa carpeta dentro de `Agora` mediante la interfaz de Drive. El script guarda las variables en `secrets/drive-oauth.generated.env`. Ninguno de estos archivos se sube a GitHub. El OAuth de Google debe pasar del estado «Testing» a producción antes de depender de él a largo plazo: [Google indica](https://developers.google.com/identity/protocols/oauth2) que en «Testing» el refresh token de una app externa con acceso a Drive vence a los siete días.
4. En Vercel, usar el proyecto `agora` del equipo `raime73s-projects`. El proyecto está conectado a `raime73/agora` para desplegar automáticamente los nuevos commits de `main`. La configuración `vercel.json` envía las rutas a la función `api/index.js` e incluye los JSON de `config/`, los archivos de `public/` y el worker del lector de PDF.
5. Configurar las variables de entorno de producción antes de habilitar el servicio:

   - `OPENAI_API_KEY`: la clave de la cuenta de paciente virtual.
   - `AGORA_STORAGE=drive`.
   - `GDRIVE_ROOT_ID`, `GDRIVE_OAUTH_CLIENT_ID`, `GDRIVE_OAUTH_CLIENT_SECRET`, `GDRIVE_OAUTH_REFRESH_TOKEN`: valores del archivo local generado para Drive.
   - `AGORA_ADMIN_USERS_JSON` y `AGORA_ADMIN_SESSION_SECRET`: valores del archivo local de credenciales docentes. **No** subir las variables `AGORA_ADMIN_PASSWORD_*` a Vercel.
   - `NODEJS_HELPERS=0`: permite al servidor recibir la oferta WebRTC como SDP sin transformación automática del cuerpo.
   - `OPENAI_REALTIME_MODEL`, `OPENAI_PLANNING_MODEL` y `OPENAI_EVALUATION_MODEL` son opcionales y tienen valores predeterminados en el código.

## Verificación antes de invitar alumnos

1. Abrir `/api/storage-mode` y comprobar `{"mode":"drive"}`.
2. Abrir `/admin`: debe pedir contraseña. Sin sesión, `/api/teacher/submissions` debe responder 401.
3. Entrar como docente y comprobar que la lista de expedientes carga.
4. Subir una entrega ficticia en PDF, confirmar extracción de texto y hacer una entrevista de prueba con cámara y micrófono.
5. Confirmar que video y audio aparecen en la carpeta de Drive y que el docente puede reproducir el video desde `/admin`.
6. Confirmar que la encuesta queda separada de la valoración.

Si falla la carga de video o audio, la pantalla permite reintentar sin abandonar la página. La encuesta y la valoración docente quedan bloqueadas hasta que ambos archivos se confirmen en Drive.

## Límites conocidos

- El alumno no tiene cuenta institucional. Su navegador conserva una clave por entrega; si pierde ese almacenamiento, debe cargar el trabajo otra vez. Nombre y matrícula no verifican identidad.
- No hay borrado automático ni recuperación de entrevistas interrumpidas después de cerrar el navegador. La carpeta Drive y sus permisos deben administrarse por el responsable del proyecto.
- La publicación permite que quien conozca el sitio inicie entregas y entrevistas, con consumo de la API de OpenAI. Antes de una convocatoria amplia conviene agregar admisión por curso o integración institucional y límites de uso.
- Vercel guarda video y audio en Drive, pero no ejecuta la cadena local de análisis facial y vocal basada en Python y `ffmpeg`. La casilla de consentimiento para ese análisis se oculta en el despliegue público. Dicho análisis no influye en la valoración del aprendizaje.
- Las pruebas de contenido con trabajos reales y la calibración docente siguen pendientes antes de usar la valoración como calificación oficial.
