import fs from "node:fs/promises";
import { createWriteStream } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { google } from "googleapis";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const destination = path.join(root, "data", "drive-export");
const manifestPath = path.join(destination, "manifest.json");
const kinds = ["submissions", "sessions", "files", "media"];
const download = process.argv.includes("--download");

const raw = await fs.readFile(path.join(root, "secrets", "drive-oauth.generated.env"), "utf8");
const env = Object.fromEntries(raw.split(/\r?\n/).map((line) => {
  const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
  return match ? [match[1], match[2].replace(/^['"]|['"]$/g, "")] : null;
}).filter(Boolean));
for (const name of ["GDRIVE_ROOT_ID", "GDRIVE_OAUTH_CLIENT_ID", "GDRIVE_OAUTH_CLIENT_SECRET", "GDRIVE_OAUTH_REFRESH_TOKEN"]) {
  if (!env[name]) throw new Error(`Falta ${name} en secrets/drive-oauth.generated.env.`);
}

const auth = new google.auth.OAuth2(env.GDRIVE_OAUTH_CLIENT_ID, env.GDRIVE_OAUTH_CLIENT_SECRET);
auth.setCredentials({ refresh_token: env.GDRIVE_OAUTH_REFRESH_TOKEN });
const drive = google.drive({ version: "v3", auth });

async function list(parent) {
  const files = [];
  let pageToken;
  do {
    const response = await drive.files.list({
      q: `'${parent}' in parents and trashed = false`,
      fields: "nextPageToken,files(id,name,size,mimeType,md5Checksum,modifiedTime,appProperties)",
      pageSize: 1000, pageToken, supportsAllDrives: true, includeItemsFromAllDrives: true
    });
    files.push(...(response.data.files || []));
    pageToken = response.data.nextPageToken;
  } while (pageToken);
  return files;
}

function localName(file) {
  if (!/^[A-Za-z0-9_-]+$/.test(file.id)) throw new Error("Drive devolvió un identificador inválido.");
  const extension = path.extname(file.name || "").toLowerCase();
  return `${file.id}${/^\.[a-z0-9]{1,10}$/.test(extension) ? extension : ""}`;
}

async function saveManifest(manifest) {
  const temporary = `${manifestPath}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(manifest, null, 2), { mode: 0o600 });
  await fs.rename(temporary, manifestPath);
}

async function fetchFile(file, relative) {
  const target = path.join(destination, relative);
  const temporary = `${target}.part`;
  await fs.mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  const digest = crypto.createHash("md5");
  let bytes = 0;
  try {
    const response = await drive.files.get({ fileId: file.id, alt: "media", supportsAllDrives: true }, { responseType: "stream" });
    await pipeline(response.data, new Transform({ transform(chunk, _encoding, next) {
      bytes += chunk.length;
      digest.update(chunk);
      next(null, chunk);
    } }), createWriteStream(temporary, { mode: 0o600 }));
    const md5 = digest.digest("hex");
    if (bytes !== Number(file.size) || (file.md5Checksum && md5 !== file.md5Checksum)) {
      throw new Error(`Verificación fallida para ${file.id}.`);
    }
    await fs.rename(temporary, target);
    return md5;
  } catch (error) {
    await fs.rm(temporary, { force: true });
    throw error;
  }
}

const folders = await list(env.GDRIVE_ROOT_ID);
const inventory = [];
for (const kind of kinds) {
  const folder = folders.find((item) => item.name === kind && item.mimeType === "application/vnd.google-apps.folder");
  if (!folder) throw new Error(`Falta la carpeta ${kind} en Drive.`);
  for (const file of await list(folder.id)) {
    if (file.mimeType === "application/vnd.google-apps.folder") continue;
    inventory.push({ ...file, kind, relative: path.join(kind, localName(file)) });
  }
}
const totalBytes = inventory.reduce((total, file) => total + Number(file.size || 0), 0);
console.log(`Drive: ${inventory.length} archivos, ${(totalBytes / 1e9).toFixed(2)} GB. Destino: ${destination}`);
if (!download) {
  console.log("Sólo inventario. Para copiar directamente desde Drive: node tools/export_drive_local.mjs --download");
  process.exit(0);
}

await fs.mkdir(destination, { recursive: true, mode: 0o700 });
const manifest = await fs.readFile(manifestPath, "utf8").then(JSON.parse).catch((error) => {
  if (error.code === "ENOENT") return { schema_version: "agora-drive-export-v1", files: {} };
  throw error;
});
let copied = 0, skipped = 0, copiedBytes = 0;
for (const [index, file] of inventory.entries()) {
  const previous = manifest.files[file.id];
  const target = path.join(destination, file.relative);
  const stat = await fs.stat(target).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  if (previous?.verified_md5 && previous.verified_md5 === file.md5Checksum &&
    previous.relative === file.relative && stat?.size === Number(file.size)) {
    skipped++;
    continue;
  }
  const md5 = await fetchFile(file, file.relative);
  manifest.files[file.id] = {
    kind: file.kind, name: file.name, relative: file.relative, size: Number(file.size),
    mime_type: file.mimeType, modified_at: file.modifiedTime, app_properties: file.appProperties || {},
    verified_md5: md5, downloaded_at: new Date().toISOString()
  };
  await saveManifest(manifest);
  copied++;
  copiedBytes += Number(file.size);
  if (copied % 25 === 0 || index === inventory.length - 1) {
    console.log(`Verificados ${copied + skipped}/${inventory.length}; copiados ${(copiedBytes / 1e9).toFixed(2)} GB`);
  }
}
console.log(`Copia completa: ${copied} archivos nuevos, ${skipped} ya verificados. Drive permanece intacto.`);
