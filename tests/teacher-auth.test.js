import test from "node:test";
import assert from "node:assert/strict";
import { isTeacher, passwordHash, teacherCookie, verifyPassword } from "../lib/teacher-auth.js";

test("la contraseña docente se verifica y la cookie no contiene la contraseña", () => {
  const password = "una-clave-de-prueba-larga-y-privada";
  const encoded = passwordHash(password, "salt-de-prueba-1234567890");
  assert.equal(verifyPassword(password, encoded), true);
  assert.equal(verifyPassword("otra contraseña", encoded), false);
  const cookie = teacherCookie(password, encoded, "secreto-de-prueba-muy-largo");
  assert.ok(cookie.includes("HttpOnly; Secure; SameSite=Lax"));
  assert.equal(cookie.includes(password), false);
  assert.equal(isTeacher({ headers: { cookie: cookie.split(";", 1)[0] } }, "secreto-de-prueba-muy-largo"), true);
  assert.equal(isTeacher({ headers: { cookie: cookie.split(";", 1)[0] } }, "secreto-diferente"), false);
});
