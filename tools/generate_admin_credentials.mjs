import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { passwordHash } from "../lib/teacher-auth.js";

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const password = () => Array.from({ length: 8 }, () => alphabet[crypto.randomInt(alphabet.length)]).join("");
const passwords = { raime: password(), isa: password(), liz: password() };
const hashes = Object.fromEntries(Object.entries(passwords).map(([name, value]) => [name, passwordHash(value)]));
const secret = crypto.randomBytes(32).toString("base64url");
const folder = path.join(process.cwd(), "secrets");
await fs.mkdir(folder, { recursive: true, mode: 0o700 });
const file = path.join(folder, "admin.generated.env");
await fs.writeFile(file, [
  ...Object.entries(passwords).map(([name, value]) => `AGORA_ADMIN_PASSWORD_${name.toUpperCase()}=${value}`),
  `AGORA_ADMIN_USERS_JSON='${JSON.stringify(hashes)}'`,
  `AGORA_ADMIN_SESSION_SECRET=${secret}`,
  ""
].join("\n"), { mode: 0o600 });
console.log(`Credenciales docentes creadas en ${file}. No subas este archivo a GitHub.`);
