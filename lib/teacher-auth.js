import crypto from "node:crypto";

const COOKIE = "__Host-agora_admin";
const EIGHT_HOURS = 8 * 60 * 60 * 1000;

export function passwordHash(password, salt = crypto.randomBytes(16).toString("hex")) {
  if (typeof password !== "string" || password.length < 8) throw new Error("La contraseña docente debe tener al menos 8 caracteres.");
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password, encoded) {
  const [salt, expected] = String(encoded || "").split(":");
  if (!salt || !/^[a-f0-9]{128}$/i.test(expected || "")) return false;
  const actual = crypto.scryptSync(String(password || ""), salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(expected, "hex"));
}

export function parseTeacherUsers(raw) {
  if (!raw) return null;
  let users;
  try { users = JSON.parse(raw); } catch { throw new Error("AGORA_ADMIN_USERS_JSON no es JSON válido."); }
  if (!users || Array.isArray(users) || typeof users !== "object" ||
    !["raime", "isa", "liz"].every((name) => typeof users[name] === "string" && /^[a-f0-9]+:[a-f0-9]{128}$/i.test(users[name])) ||
    Object.keys(users).length !== 3) throw new Error("AGORA_ADMIN_USERS_JSON debe contener hashes para Raime, Isa y Liz.");
  return users;
}

function sign(value, secret) { return crypto.createHmac("sha256", secret).update(value).digest("base64url"); }

export function teacherCookie(username, password, users, secret) {
  const name = String(username || "").trim().toLocaleLowerCase("es");
  const encoded = users?.[name];
  if (!encoded || !verifyPassword(password, encoded) || !secret) return null;
  const expires = String(Date.now() + EIGHT_HOURS);
  const payload = `${name}.${expires}`;
  const value = `${payload}.${sign(`${payload}.${encoded}`, secret)}`;
  return `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${EIGHT_HOURS / 1000}`;
}

export function teacherIdentity(req, users, secret) {
  if (!users || !secret) return null;
  const raw = (req.headers.cookie || "").split("; ").find((item) => item.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [name, expires, signature, extra] = String(raw || "").split(".");
  const encoded = users[name];
  if (extra || !encoded || !/^\d{13}$/.test(expires || "") || Number(expires) < Date.now() || !signature) return null;
  const expected = Buffer.from(sign(`${name}.${expires}.${encoded}`, secret));
  const supplied = Buffer.from(signature);
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied) ? name : null;
}

export function isTeacher(req, users, secret) { return teacherIdentity(req, users, secret) !== null; }

export function clearTeacherCookie() { return `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`; }
