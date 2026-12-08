import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { passwordHash } from "../lib/teacher-auth.js";

const password = crypto.randomBytes(24).toString("base64url");
const secret = crypto.randomBytes(32).toString("base64url");
const folder = path.join(process.cwd(), "secrets");
await fs.mkdir(folder, { recursive: true, mode: 0o700 });
const file = path.join(folder, "admin.generated.env");
await fs.writeFile(file, [
  `AGORA_ADMIN_PASSWORD=${password}`,
  `AGORA_ADMIN_PASSWORD_HASH=${passwordHash(password)}`,
  `AGORA_ADMIN_SESSION_SECRET=${secret}`,
  ""
].join("\n"), { mode: 0o600 });
console.log(`Credenciales docentes creadas en ${file}. No subas este archivo a GitHub.`);
