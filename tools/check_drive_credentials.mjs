import fs from "node:fs/promises";
import { google } from "googleapis";

const file = process.argv[2];
const raw = await fs.readFile(file, "utf8");
const env = Object.fromEntries(raw.split(/\r?\n/).map((line) => {
  const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
  return match ? [match[1], match[2].trim().replace(/^['"]|['"]$/g, "")] : null;
}).filter(Boolean));
try {
  const auth = new google.auth.OAuth2(env.GDRIVE_OAUTH_CLIENT_ID, env.GDRIVE_OAUTH_CLIENT_SECRET);
  auth.setCredentials({ refresh_token: env.GDRIVE_OAUTH_REFRESH_TOKEN });
  await auth.getAccessToken();
  console.log("OAuth de Drive operativo.");
} catch (error) {
  console.log(`OAuth de Drive no operativo: ${error.message}`);
  process.exitCode = 1;
}
