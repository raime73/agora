import crypto from "node:crypto";

const COOKIE = "__Host-agora_admin";
const EIGHT_HOURS = 8 * 60 * 60 * 1000;

export function passwordHash(password, salt = crypto.randomBytes(16).toString("hex")) {
  if (typeof password !== "string" || password.length < 16) throw new Error("La contraseña docente debe tener al menos 16 caracteres.");
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password, encoded) {
  const [salt, expected] = String(encoded || "").split(":");
  if (!salt || !/^[a-f0-9]{128}$/i.test(expected || "")) return false;
  const actual = crypto.scryptSync(String(password || ""), salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(expected, "hex"));
}

function sign(value, secret) { return crypto.createHmac("sha256", secret).update(value).digest("base64url"); }

export function teacherCookie(password, hash, secret) {
  if (!verifyPassword(password, hash) || !secret) return null;
  const expires = String(Date.now() + EIGHT_HOURS);
  const value = `${expires}.${sign(expires, secret)}`;
  return `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${EIGHT_HOURS / 1000}`;
}

export function isTeacher(req, secret) {
  if (!secret) return false;
  const raw = (req.headers.cookie || "").split("; ").find((item) => item.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [expires, signature] = String(raw || "").split(".");
  if (!/^\d{13}$/.test(expires || "") || Number(expires) < Date.now() || !signature) return false;
  const expected = Buffer.from(sign(expires, secret));
  const supplied = Buffer.from(signature);
  return expected.length === supplied.length && crypto.timingSafeEqual(expected, supplied);
}

export function clearTeacherCookie() { return `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`; }
