import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";

let handler, dataDir, catalog, core;
const oldEnv = {};

async function request(method, url, value) {
  const req = Readable.from(value === undefined ? [] : [Buffer.from(JSON.stringify(value))]);
  req.method = method;
  req.url = url;
  req.headers = { host: "localhost" };
  const res = {
    writeHead(status) { this.status = status; },
    end(body = "") { this.body = body.toString(); }
  };
  await handler(req, res);
  return { status: res.status, body: res.body ? JSON.parse(res.body) : null };
}

before(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "agora-submission-management-"));
  for (const name of ["AGORA_STORAGE", "AGORA_DATA_DIR", "AGORA_PORT", "VERCEL"]) oldEnv[name] = process.env[name];
  process.env.AGORA_STORAGE = "local";
  process.env.AGORA_DATA_DIR = dataDir;
  process.env.AGORA_PORT = "0";
  process.env.VERCEL = "1";
  ({ default: handler } = await import("../server.js"));
  core = await import("../lib/core.js");
  catalog = await request("GET", "/api/catalog");
});

after(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
  for (const [name, value] of Object.entries(oldEnv)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

test("reemplaza solo antes de entrevistas y permite retirar conservando el expediente", async () => {
  const assignment = catalog.body.assignments.find((item) => item.assessment_mode !== "concept_exam");
  const course = catalog.body.courses.find((item) => item.course_id === assignment.course_id);
  const teacher = course.instructors[0];
  const identity = { course_id: course.course_id, teacher_id: teacher.id, assignment_id: assignment.assignment_id,
    student_id: "A01234567", student_name: "Estudiante de prueba", team: "Equipo de prueba", axis: assignment.axes[0] };
  const file = (name, text) => ({ name, base64: Buffer.from(text.repeat(5)).toString("base64") });
  const firstText = "Primera versión del trabajo con evidencia y suficiente contenido para la entrevista. ";
  const first = await request("POST", "/api/submissions", { ...identity, file: file("primera.txt", firstText) });
  assert.equal(first.status, 201);
  const submissionId = first.body.submission_id;
  const key = first.body.submission_key;
  const lookup = (accessKey = key) => request("POST", "/api/submissions/lookup", {
    ...identity, access_keys: { [submissionId]: accessKey }
  });
  const initialLookup = await lookup();
  assert.equal(initialLookup.body.submissions[0].can_replace, true);

  const identical = await request("POST", `/api/submissions/${submissionId}/replace`, {
    submission_key: key, file: file("duplicada.txt", firstText)
  });
  assert.equal(identical.status, 409);

  const unauthorized = await request("POST", `/api/submissions/${submissionId}/replace`, {
    submission_key: "incorrecta", file: file("corregida.txt", "Versión corregida con cambios mínimos en el razonamiento. ")
  });
  assert.equal(unauthorized.status, 403);

  const updated = await request("POST", `/api/submissions/${submissionId}/replace`, {
    submission_key: key, file: file("corregida.txt", "Versión corregida con cambios mínimos en el razonamiento. ")
  });
  assert.equal(updated.status, 200);
  const submission = await core.readJson(core.submissionPath(submissionId));
  assert.match(submission.extracted_text, /Versión corregida/);
  assert.equal(submission.replacement_count, 1);
  await assert.rejects(fs.stat(path.join(dataDir, "files", submissionId, "work.txt")), { code: "ENOENT" });
  await fs.stat(path.join(dataDir, "files", submissionId, submission.local_file_name));

  await fs.mkdir(path.join(dataDir, "sessions"), { recursive: true });
  await fs.writeFile(path.join(dataDir, "sessions", "interview.json"), JSON.stringify({
    session_id: "interview", submission_id: submissionId, status: "aborted"
  }));
  assert.equal((await lookup()).body.submissions[0].can_replace, false);
  const blockedReplacement = await request("POST", `/api/submissions/${submissionId}/replace`, {
    submission_key: key, file: file("otra-version.txt", "Otra versión del trabajo que ya no debe reemplazar la evidencia previa. ")
  });
  assert.equal(blockedReplacement.status, 409);

  const withdrawn = await request("POST", `/api/submissions/${submissionId}/withdraw`, { submission_key: key });
  assert.equal(withdrawn.status, 200);
  assert.equal((await lookup()).body.submissions.length, 0);
  assert.ok((await core.readJson(core.submissionPath(submissionId))).withdrawn_at);

  const start = await request("POST", "/api/sessions", {
    submission_id: submissionId, submission_key: key, student_id: identity.student_id,
    consent: { version: "agora-pilot-2026-12-14", recording: true, optional_analysis: true }
  });
  assert.equal(start.status, 409);
});
