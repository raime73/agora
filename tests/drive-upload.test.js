import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { uploadDriveChunk } from "../lib/storage.js";

test("el proxy acepta fragmentos autorizados y rechaza cambios al token o al rango", async () => {
  const previousSecret = process.env.AGORA_ADMIN_SESSION_SECRET;
  const previousFetch = globalThis.fetch;
  process.env.AGORA_ADMIN_SESSION_SECRET = "secreto-solo-para-pruebas";
  const fileId = "1234567890abcdefghij";
  const payload = Buffer.from(JSON.stringify({ upload_url:
    `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=resumable&upload_id=prueba`,
    file_id: fileId, size: 4, mime_type: "application/pdf", kind: "files",
    expires_at: Date.now() + 60_000 })).toString("base64url");
  const signature = crypto.createHmac("sha256", process.env.AGORA_ADMIN_SESSION_SECRET).update(payload).digest("base64url");
  const token = `${payload}.${signature}`;
  try {
    let called = false;
    globalThis.fetch = async (url, options) => {
      called = true;
      assert.equal(url.hostname, "www.googleapis.com");
      assert.equal(options.headers["Content-Range"], "bytes 0-3/4");
      assert.equal(options.redirect, "manual");
      return { status: 200 };
    };
    assert.deepEqual(await uploadDriveChunk(token, "bytes 0-3/4", Buffer.from("%PDF")), { complete: true, next_offset: 4 });
    assert.equal(called, true);
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers["Content-Range"], "bytes 0-1/4");
      return { status: 308, headers: { get: () => "bytes=0-0" } };
    };
    assert.deepEqual(await uploadDriveChunk(token, "bytes 0-1/4", Buffer.from("%P")), { complete: false, next_offset: 1 });
    globalThis.fetch = async (_url, options) => {
      assert.equal(options.headers["Content-Range"], "bytes */4");
      return { status: 308, headers: { get: () => "bytes=0-2" } };
    };
    assert.deepEqual(await uploadDriveChunk(token, "bytes */4", Buffer.alloc(0)), { complete: false, next_offset: 3 });
    await assert.rejects(uploadDriveChunk(`${payload}.invalid`, "bytes 0-3/4", Buffer.from("%PDF")), /autorización/);
    await assert.rejects(uploadDriveChunk(token, "bytes 0-2/4", Buffer.from("%PDF")), /Fragmento/);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousSecret === undefined) delete process.env.AGORA_ADMIN_SESSION_SECRET;
    else process.env.AGORA_ADMIN_SESSION_SECRET = previousSecret;
  }
});
