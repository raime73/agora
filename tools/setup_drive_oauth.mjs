import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import crypto from "node:crypto";
import { google } from "googleapis";

const source = process.argv[2];
if (!source) throw new Error("Uso: node tools/setup_drive_oauth.mjs RUTA_ENV_CON_CLIENTE_OAUTH");
const raw = await fs.readFile(source, "utf8");
const clientFile = source.endsWith(".json") ? JSON.parse(raw) : null;
const env = clientFile ? {} : Object.fromEntries(raw.split(/\r?\n/).map((line) => {
  const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
  return match ? [match[1], match[2].trim().replace(/^['"]|['"]$/g, "")] : null;
}).filter(Boolean));
const clientId = clientFile?.installed?.client_id || clientFile?.web?.client_id || env.GDRIVE_OAUTH_CLIENT_ID;
const clientSecret = clientFile?.installed?.client_secret || clientFile?.web?.client_secret || env.GDRIVE_OAUTH_CLIENT_SECRET;
if (!clientId || !clientSecret) throw new Error("El archivo no tiene GDRIVE_OAUTH_CLIENT_ID y GDRIVE_OAUTH_CLIENT_SECRET.");
const port = 53682;
const callback = `http://127.0.0.1:${port}/oauth2callback`;
const state = crypto.randomBytes(24).toString("hex");
const oauth = new google.auth.OAuth2(clientId, clientSecret, callback);
const url = oauth.generateAuthUrl({ access_type: "offline", prompt: "consent", scope: ["https://www.googleapis.com/auth/drive.file"], state });

const server = http.createServer(async (req, res) => {
  try {
    const request = new URL(req.url, callback);
    if (request.pathname !== "/oauth2callback" || request.searchParams.get("state") !== state) throw new Error("Respuesta OAuth inesperada.");
    if (request.searchParams.get("error")) throw new Error(`Google rechazó el acceso: ${request.searchParams.get("error")}`);
    const { tokens } = await oauth.getToken(request.searchParams.get("code"));
    if (!tokens.refresh_token) throw new Error("Google no devolvió refresh token.");
    oauth.setCredentials(tokens);
    const drive = google.drive({ version: "v3", auth: oauth });
    const folderName = "Datos de Agora";
    const existing = await drive.files.list({ q: `name = '${folderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, fields: "files(id,name)", pageSize: 1 });
    const folderId = existing.data.files?.[0]?.id || (await drive.files.create({
      requestBody: { name: folderName, mimeType: "application/vnd.google-apps.folder" }, fields: "id"
    })).data.id;
    const outputDir = path.join(process.cwd(), "secrets");
    await fs.mkdir(outputDir, { recursive: true, mode: 0o700 });
    const output = path.join(outputDir, "drive-oauth.generated.env");
    await fs.writeFile(output, [
      "AGORA_STORAGE=drive",
      `GDRIVE_ROOT_ID=${folderId}`,
      `GDRIVE_OAUTH_CLIENT_ID=${clientId}`,
      `GDRIVE_OAUTH_CLIENT_SECRET=${clientSecret}`,
      `GDRIVE_OAUTH_REFRESH_TOKEN=${tokens.refresh_token}`,
      ""
    ].join("\n"), { mode: 0o600 });
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<h1>Google Drive conectado con Ágora</h1><p>Puedes cerrar esta pestaña.</p>");
    console.log(`Drive conectado. Variables guardadas en ${output}`);
  } catch (error) {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    res.end(`No se pudo conectar Drive: ${error.message}`);
    console.error(`No se pudo conectar Drive: ${error.message}`);
  } finally { server.close(); }
});
server.listen(port, "127.0.0.1", () => {
  console.log("Abre esta dirección para autorizar Google Drive (el token no aparecerá aquí):");
  console.log(url);
});
