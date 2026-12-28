import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { Readable } from "node:stream";
import { DATA, loadEnv, readJson as readLocalJson, writeJson as writeLocalJson } from "./core.js";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const DRIVE_UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true";
const kinds = new Set(["submissions", "sessions", "files", "media", "assignment-overrides"]);
const UPLOAD_CHUNK_BYTES = 3 * 1024 * 1024;
function uploadedOffset(range, total) {
  if (!range) return 0;
  const match = /^bytes=0-(\d+)$/.exec(range);
  const offset = match ? Number(match[1]) + 1 : NaN;
  if (!Number.isSafeInteger(offset) || offset < 1 || offset >= total) throw Object.assign(
    new Error("Google Drive devolvió un rango de carga inválido."), { status: 502 });
  return offset;
}
await loadEnv();
export const storageMode = process.env.AGORA_STORAGE || (process.env.VERCEL ? "drive" : "local");

function recordParts(file) {
  const relative = path.relative(DATA, file);
  const [kind, name] = relative.split(path.sep);
  if (!kinds.has(kind) || !name || relative.split(path.sep).length !== 2) throw new Error("Ruta de registro inválida.");
  return { kind, name };
}

class DriveStorage {
  constructor() { this.ready = null; this.folderIds = new Map(); }

  async init() {
    if (!this.ready) this.ready = this.connect().catch((error) => { this.ready = null; throw error; });
    return this.ready;
  }

  async connect() {
    const { GDRIVE_ROOT_ID, GDRIVE_OAUTH_CLIENT_ID, GDRIVE_OAUTH_CLIENT_SECRET, GDRIVE_OAUTH_REFRESH_TOKEN } = process.env;
    if (![GDRIVE_ROOT_ID, GDRIVE_OAUTH_CLIENT_ID, GDRIVE_OAUTH_CLIENT_SECRET, GDRIVE_OAUTH_REFRESH_TOKEN].every(Boolean)) {
      throw new Error("Faltan las credenciales OAuth o la carpeta de Google Drive para Ágora.");
    }
    const { google } = await import("googleapis");
    const auth = new google.auth.OAuth2(GDRIVE_OAUTH_CLIENT_ID, GDRIVE_OAUTH_CLIENT_SECRET);
    auth.setCredentials({ refresh_token: GDRIVE_OAUTH_REFRESH_TOKEN });
    this.auth = auth;
    this.drive = google.drive({ version: "v3", auth });
    const root = await this.drive.files.get({ fileId: GDRIVE_ROOT_ID, fields: "id,mimeType", supportsAllDrives: true });
    if (root.data.mimeType !== FOLDER_MIME) throw new Error("GDRIVE_ROOT_ID debe señalar una carpeta.");
    this.rootId = root.data.id;
  }

  async folder(kind) {
    await this.init();
    if (!kinds.has(kind)) throw new Error("Tipo de almacenamiento inválido.");
    if (this.folderIds.has(kind)) return this.folderIds.get(kind);
    const files = await this.listFiles(this.rootId, { name: kind, mimeType: FOLDER_MIME });
    let id = files[0]?.id;
    if (!id) {
      const created = await this.drive.files.create({ requestBody: { name: kind, mimeType: FOLDER_MIME, parents: [this.rootId] }, fields: "id", supportsAllDrives: true });
      id = created.data.id;
    }
    this.folderIds.set(kind, id);
    return id;
  }

  async listFiles(parentId, { name = null, mimeType = null } = {}) {
    const escape = (value) => String(value).replace(/\\/g, "\\\\").replace(/'/g, "\\'");
    const query = [`'${escape(parentId)}' in parents`, "trashed = false"];
    if (name !== null) query.push(`name = '${escape(name)}'`);
    if (mimeType !== null) query.push(`mimeType = '${escape(mimeType)}'`);
    const files = []; let pageToken;
    do {
      const response = await this.drive.files.list({ q: query.join(" and "), fields: "nextPageToken,files(id,name,size,mimeType,parents,appProperties)", pageSize: 1000,
        pageToken, supportsAllDrives: true, includeItemsFromAllDrives: true });
      files.push(...(response.data.files || [])); pageToken = response.data.nextPageToken;
    } while (pageToken);
    return files;
  }

  async fileByName(kind, name) {
    return (await this.listFiles(await this.folder(kind), { name }))[0] || null;
  }

  async readJson(file) {
    const { kind, name } = recordParts(file);
    const found = await this.fileByName(kind, name);
    if (!found) throw Object.assign(new Error("No encontrado."), { code: "ENOENT" });
    const response = await this.drive.files.get({ fileId: found.id, alt: "media", supportsAllDrives: true }, { responseType: "text" });
    return typeof response.data === "string" ? JSON.parse(response.data) : response.data;
  }

  async writeJson(file, value) {
    const { kind, name } = recordParts(file);
    const parent = await this.folder(kind);
    const existing = await this.fileByName(kind, name);
    const media = { mimeType: "application/json", body: Readable.from([JSON.stringify(value)]) };
    if (existing) await this.drive.files.update({ fileId: existing.id, media, supportsAllDrives: true });
    else await this.drive.files.create({ requestBody: { name, parents: [parent] }, media, supportsAllDrives: true });
  }

  async listJson(kind) {
    const files = (await this.listFiles(await this.folder(kind))).filter((file) => file.name.endsWith(".json"));
    return Promise.all(files.map(async (file) => {
      const response = await this.drive.files.get({ fileId: file.id, alt: "media", supportsAllDrives: true }, { responseType: "text" });
      return typeof response.data === "string" ? JSON.parse(response.data) : response.data;
    }));
  }

  async initiateUpload({ kind, name, size, mimeType, ownerId = "" }) {
    if (!["files", "media"].includes(kind) || !Number.isSafeInteger(size) || size < 1 || size > (kind === "media" ? 500 : 12) * 1024 * 1024) {
      throw Object.assign(new Error("Carga inválida o demasiado grande."), { status: 400 });
    }
    const parent = await this.folder(kind);
    const metadata = { name: path.basename(name).slice(0, 180), parents: [parent], mimeType,
      appProperties: { agora_kind: kind, owner_id: ownerId } };
    const created = await this.drive.files.create({ requestBody: metadata, fields: "id", supportsAllDrives: true });
    const updateUrl = DRIVE_UPLOAD_URL.replace("/files?", `/files/${encodeURIComponent(created.data.id)}?`);
    const response = await this.auth.request({ url: updateUrl, method: "PATCH",
      headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": mimeType,
        "X-Upload-Content-Length": String(size) }, data: { name: metadata.name, appProperties: metadata.appProperties } });
    const uploadUrl = response.headers?.location || response.headers?.get?.("location");
    if (!uploadUrl) throw new Error("Google Drive no devolvió una dirección de carga.");
    const payload = Buffer.from(JSON.stringify({ upload_url: uploadUrl, file_id: created.data.id,
      size, mime_type: mimeType, kind, expires_at: Date.now() + 60 * 60 * 1000 })).toString("base64url");
    const signature = crypto.createHmac("sha256", process.env.AGORA_ADMIN_SESSION_SECRET).update(payload).digest("base64url");
    return { mode: "drive", file_id: created.data.id, upload_token: `${payload}.${signature}` };
  }

  async uploadChunk(token, contentRange, bytes) {
    const [payload, signature, extra] = String(token || "").split(".");
    const invalid = () => Object.assign(new Error("La autorización de carga no es válida. Vuelve a seleccionar el archivo."), { status: 403 });
    if (!payload || !signature || extra || payload.length > 3000) throw invalid();
    const expected = crypto.createHmac("sha256", process.env.AGORA_ADMIN_SESSION_SECRET).update(payload).digest();
    const received = Buffer.from(signature, "base64url");
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) throw invalid();
    let data;
    try { data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { throw invalid(); }
    const url = new URL(data.upload_url);
    if (Date.now() > data.expires_at || url.protocol !== "https:" || url.hostname !== "www.googleapis.com" ||
      url.pathname !== `/upload/drive/v3/files/${data.file_id}` || url.searchParams.get("uploadType") !== "resumable" ||
      !url.searchParams.has("upload_id") || !["files", "media"].includes(data.kind)) throw invalid();
    const statusQuery = String(contentRange || "") === `bytes */${data.size}`;
    const match = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(String(contentRange || ""));
    if (statusQuery && bytes.length) throw Object.assign(new Error("Consulta de carga inválida."), { status: 400 });
    if (statusQuery) {
      const response = await fetch(url, { method: "PUT", redirect: "manual", headers: {
        "Content-Range": `bytes */${data.size}` } });
      if (response.status === 200 || response.status === 201) return { complete: true, next_offset: data.size };
      if (response.status !== 308) throw Object.assign(new Error(`No se pudo consultar la carga en Google Drive (${response.status}).`), { status: 502 });
      return { complete: false, next_offset: uploadedOffset(response.headers?.get?.("range"), data.size) };
    }
    if (!match) throw Object.assign(new Error("Fragmento de carga inválido."), { status: 400 });
    const [, startText, endText, totalText] = match;
    const start = Number(startText), end = Number(endText), total = Number(totalText);
    if (total !== data.size || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start < 0 || end < start || end >= total ||
      bytes.length !== end - start + 1 || bytes.length > UPLOAD_CHUNK_BYTES) {
      throw Object.assign(new Error("Fragmento de carga inválido."), { status: 400 });
    }
    const response = await fetch(url, { method: "PUT", redirect: "manual", headers: { "Content-Type": data.mime_type,
      "Content-Range": `bytes ${start}-${end}/${total}` }, body: bytes });
    if (![200, 201, 308].includes(response.status)) throw Object.assign(
      new Error(`Google Drive rechazó la carga (${response.status}).`), { status: 502 });
    if (response.status === 200 || response.status === 201) return { complete: true, next_offset: total };
    return { complete: false, next_offset: uploadedOffset(response.headers?.get?.("range"), total) };
  }

  async verifyFile(fileId, { kind, ownerId = null, maxBytes = 200 * 1024 * 1024 } = {}) {
    if (!/^[A-Za-z0-9_-]{10,}$/.test(String(fileId))) throw Object.assign(new Error("Archivo inválido."), { status: 400 });
    const parent = await this.folder(kind);
    const response = await this.drive.files.get({ fileId, fields: "id,name,size,mimeType,parents,appProperties", supportsAllDrives: true });
    const file = response.data;
    if (!file.parents?.includes(parent) || file.appProperties?.agora_kind !== kind ||
      (ownerId !== null && file.appProperties?.owner_id !== ownerId) ||
      Number(file.size) < 1 || Number(file.size) > maxBytes) {
      throw Object.assign(new Error("El archivo no corresponde a esta entrega o sesión."), { status: 403 });
    }
    return file;
  }

  async downloadFile(fileId) {
    const response = await this.drive.files.get({ fileId, alt: "media", supportsAllDrives: true }, { responseType: "arraybuffer" });
    return Buffer.from(response.data);
  }

  async deleteFile(fileId, kind) {
    if (!/^[A-Za-z0-9_-]{10,}$/.test(String(fileId)) || !["files", "media"].includes(kind))
      throw Object.assign(new Error("Archivo inválido."), { status: 400 });
    const parent = await this.folder(kind);
    const response = await this.drive.files.get({ fileId, fields: "id,parents,appProperties", supportsAllDrives: true });
    const file = response.data;
    if (!file.parents?.includes(parent) || file.appProperties?.agora_kind !== kind)
      throw Object.assign(new Error("El archivo no corresponde a esta entrega."), { status: 403 });
    await this.drive.files.delete({ fileId, supportsAllDrives: true });
  }

  async openVideo(fileId, range = null) {
    const response = await this.drive.files.get({ fileId, alt: "media", supportsAllDrives: true },
      { responseType: "stream", ...(range ? { headers: { Range: range } } : {}) });
    return response;
  }
}

const drive = new DriveStorage();
export const readStoredJson = (file) => storageMode === "drive" ? drive.readJson(file) : readLocalJson(file);
export const writeStoredJson = (file, value) => storageMode === "drive" ? drive.writeJson(file, value) : writeLocalJson(file, value);
export async function listStoredJson(dir) {
  if (storageMode === "drive") return drive.listJson(path.basename(dir));
  try { return await Promise.all((await fs.readdir(dir)).filter((name) => name.endsWith(".json")).map((name) => readLocalJson(path.join(dir, name)))); }
  catch (cause) { if (cause.code === "ENOENT") return []; throw cause; }
}
export const initiateDriveUpload = (options) => drive.initiateUpload(options);
export const uploadDriveChunk = (token, contentRange, bytes) => drive.uploadChunk(token, contentRange, bytes);
export const verifyDriveFile = (id, options) => drive.verifyFile(id, options);
export const downloadDriveFile = (id) => drive.downloadFile(id);
export const deleteDriveFile = (id, kind) => drive.deleteFile(id, kind);
export const openDriveVideo = (id, range) => drive.openVideo(id, range);
