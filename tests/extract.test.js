import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { extractTextFromBytes } from "../lib/extract.js";

test("extrae la propuesta sintética del PDF sin pdftotext", async () => {
  const bytes = await fs.readFile(new URL("../demo/fundamentos-programacion-semaforo-sintetico.pdf", import.meta.url));
  const text = await extractTextFromBytes(bytes, ".pdf");
  assert.match(text, /semáforo inteligente/i);
  assert.match(text, /diccionario/i);
});
