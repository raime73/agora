import fs from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const preparing = new Map();

// MediaRecorder WebM files often have no duration or seek index. Remux a local
// playback copy without re-encoding; keep the original recording untouched.
export async function seekableVideo(original, cacheFile) {
  const source = await fs.stat(original);
  if (!source.size) return original;
  try {
    const cached = await fs.stat(cacheFile);
    if (cached.size && cached.mtimeMs >= source.mtimeMs) return cacheFile;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (preparing.has(cacheFile)) return preparing.get(cacheFile);
  const task = (async () => {
    await fs.mkdir(path.dirname(cacheFile), { recursive: true });
    const temporary = `${cacheFile}.${crypto.randomUUID()}.partial`;
    try {
      await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", original,
        "-map", "0", "-c", "copy", "-f", "webm", temporary], { timeout: 120000, maxBuffer: 1024 * 1024 });
      await fs.rename(temporary, cacheFile);
      return cacheFile;
    } catch (error) {
      await fs.rm(temporary, { force: true });
      console.warn("No se pudo preparar el video para reproducción:", error.message);
      return original;
    }
  })();
  preparing.set(cacheFile, task);
  try { return await task; } finally { preparing.delete(cacheFile); }
}

export function videoRange(header, size) {
  if (!header) return { start: 0, end: size - 1, status: 200 };
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || size < 1) return null;
  let start, end;
  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix < 1) return null;
    start = Math.max(0, size - suffix); end = size - 1;
  } else {
    start = Number(match[1]); end = match[2] ? Number(match[2]) : size - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) return null;
  return { start, end: Math.min(end, size - 1), status: 206 };
}

export async function sendLocalMedia(req, res, filename, contentType) {
  const { size } = await fs.stat(filename);
  const range = videoRange(req.headers.range, size);
  if (!range) {
    res.writeHead(416, { "Content-Range": `bytes */${size}`, "Accept-Ranges": "bytes", "Cache-Control": "no-store" });
    return res.end();
  }
  const headers = { "Content-Type": contentType, "Content-Length": range.end - range.start + 1,
    "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
  if (range.status === 206) headers["Content-Range"] = `bytes ${range.start}-${range.end}/${size}`;
  res.writeHead(range.status, headers);
  createReadStream(filename, { start: range.start, end: range.end }).on("error", (error) => res.destroy(error)).pipe(res);
}

export async function sendLocalAttachment(res, filename, originalName) {
  const { size } = await fs.stat(filename);
  res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": size,
    "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(originalName || "archivo")}`,
    "Cache-Control": "no-store" });
  createReadStream(filename).on("error", (error) => res.destroy(error)).pipe(res);
}
