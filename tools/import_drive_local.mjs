import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeJson } from "../lib/core.js";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const source = path.join(root, "data", "drive-export");
const target = path.join(root, "data", "drive-import");
const manifest = JSON.parse(await fs.readFile(path.join(source, "manifest.json"), "utf8"));
const files = manifest.files || {};
const idPattern = /^[a-f0-9-]{36}$/;
const counts = { submissions: 0, sessions: 0, video: 0, audio: 0, report: 0, individual: 0,
  recovered_video: 0, recovered_audio: 0, ambiguous_media: 0, pending_media: 0, pending_files: 0, skipped: 0 };
const mediaByName = new Map();
for (const [id, item] of Object.entries(files)) {
  if (item.kind !== "media") continue;
  const candidates = mediaByName.get(item.name) || [];
  candidates.push({ id, item }); mediaByName.set(item.name, candidates);
}

async function linkFile(item, destination, counter, pending) {
  if (!item) { counts[pending]++; return false; }
  const origin = path.join(source, item.relative);
  await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
  const stat = await fs.stat(origin).catch((error) => error.code === "ENOENT" ? null : Promise.reject(error));
  if (!stat || stat.size !== Number(item.size)) { counts[pending]++; return false; }
  try { await fs.link(origin, destination); counts[counter]++; }
  catch (error) {
    if (error.code === "EEXIST") {
      if ((await fs.stat(destination)).size !== Number(item.size)) throw new Error(`El archivo local ${destination} no coincide con Drive.`);
      counts.skipped++; return true;
    }
    if (error.code !== "EXDEV") throw error;
    await fs.copyFile(origin, destination, fs.constants.COPYFILE_EXCL);
    counts[counter]++;
  }
  return true;
}

async function addJson(kind, key) {
  for (const item of Object.values(files).filter((entry) => entry.kind === kind)) {
    const file = path.join(source, item.relative);
    const record = JSON.parse(await fs.readFile(file, "utf8"));
    const id = record[key];
    if (!idPattern.test(id) || path.basename(item.name) !== `${id}.json`) throw new Error(`Registro ${kind} inválido.`);
    const destination = path.join(target, kind, `${id}.json`);
    await fs.mkdir(path.dirname(destination), { recursive: true, mode: 0o700 });
    try { await fs.copyFile(file, destination, fs.constants.COPYFILE_EXCL); counts[kind]++; }
    catch (error) { if (error.code !== "EEXIST") throw error; counts.skipped++; }
  }
}

await addJson("submissions", "submission_id");
await addJson("sessions", "session_id");
const submissions = await fs.readdir(path.join(target, "submissions"));
for (const name of submissions.filter((item) => item.endsWith(".json"))) {
  const submission = JSON.parse(await fs.readFile(path.join(target, "submissions", name), "utf8"));
  if (!idPattern.test(submission.submission_id) || name !== `${submission.submission_id}.json`) throw new Error("Entrega local inválida.");
  for (const [kind, id] of [["report", submission.drive_file_id], ["individual", submission.individual_drive_file_id]]) {
    if (!id) continue;
    const item = files[id];
    await linkFile(item?.kind === "files" ? item : null,
      path.join(target, "files", submission.submission_id, kind), kind, "pending_files");
  }
}
const sessions = await fs.readdir(path.join(target, "sessions"));
for (const name of sessions.filter((item) => item.endsWith(".json"))) {
  const sessionFile = path.join(target, "sessions", name);
  const session = JSON.parse(await fs.readFile(sessionFile, "utf8"));
  if (!idPattern.test(session.session_id) || name !== `${session.session_id}.json`) throw new Error("Sesión local inválida.");
  let recovered = false;
  for (const [kind, filename] of [["video", "interview.webm"], ["audio", "student-audio.webm"]]) {
    let fileId = session.media?.[kind]?.drive_file_id;
    if (!fileId) {
      const candidates = mediaByName.get(`${session.session_id}-${kind}.webm`) || [];
      const usable = candidates.filter(({ item }) => Number(item.size) > 0);
      if (new Set(usable.map(({ item }) => item.verified_md5)).size > 1) { counts.ambiguous_media++; continue; }
      if (usable.length) fileId = usable[0].id;
    }
    if (!fileId) continue;
    const item = files[fileId];
    const linked = await linkFile(item?.kind === "media" ? item : null,
      path.join(target, "media", session.session_id, filename), kind, "pending_media");
    if (linked && !session.media?.[kind]) {
      session.media ||= {};
      session.media[kind] = { filename: item.name, bytes: Number(item.size), drive_file_id: fileId,
        uploaded_at: item.modified_at, recovered_from_drive: true };
      counts[`recovered_${kind}`]++;
      recovered = true;
    }
  }
  if (recovered) await writeJson(sessionFile, session);
}
console.log(`Importación local: ${JSON.stringify(counts)}. Carpeta: ${target}`);
console.log("Los registros existentes no se sobrescribieron; las valoraciones locales se conservaron.");
