import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { extractTextFromBytes } from "../lib/extract.js";

test("extrae el PDF aunque la ruta implícita del worker no exista", async () => {
  const bytes = await fs.readFile(new URL("../demo/fundamentos-programacion-semaforo-sintetico.pdf", import.meta.url));
  const { GlobalWorkerOptions } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const originalWorkerSrc = GlobalWorkerOptions.workerSrc;
  GlobalWorkerOptions.workerSrc = "./missing-pdf-worker.mjs";
  try {
    const text = await extractTextFromBytes(bytes, ".pdf");
    assert.match(text, /semáforo inteligente/i);
    assert.match(text, /diccionario/i);
  } finally {
    GlobalWorkerOptions.workerSrc = originalWorkerSrc;
  }
});
