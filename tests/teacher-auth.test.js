import test from "node:test";
import assert from "node:assert/strict";
import { isTeacher, parseTeacherUsers, passwordHash, teacherCookie, teacherIdentity, verifyPassword } from "../lib/teacher-auth.js";

test("tres cuentas docentes se verifican sin guardar contraseñas en la cookie", () => {
  const password = "Raime123";
  const encoded = passwordHash(password, "1234567890abcdef1234567890abcdef");
  const users = parseTeacherUsers(JSON.stringify({ raime: encoded, isa: passwordHash("Isa12345"), liz: passwordHash("Liz12345") }));
  assert.equal(verifyPassword(password, encoded), true);
  assert.equal(verifyPassword("otra contraseña", encoded), false);
  const cookie = teacherCookie("Raime", password, users, "secreto-de-prueba-muy-largo");
  assert.ok(cookie.includes("HttpOnly; Secure; SameSite=Lax"));
  assert.equal(cookie.includes(password), false);
  const req = { headers: { cookie: cookie.split(";", 1)[0] } };
  assert.equal(teacherIdentity(req, users, "secreto-de-prueba-muy-largo"), "raime");
  assert.equal(isTeacher(req, users, "secreto-diferente"), false);
  assert.equal(isTeacher(req, { ...users, raime: passwordHash("Nueva123") }, "secreto-de-prueba-muy-largo"), false);
  assert.equal(teacherCookie("isa", password, users, "secreto-de-prueba-muy-largo"), null);
});
