export async function extractTextFromBytes(bytes, extension) {
  if (extension === ".txt" || extension === ".md") return Buffer.from(bytes).toString("utf8");
  if (extension !== ".pdf") throw Object.assign(new Error("Formato admitido: PDF, TXT o Markdown."), { status: 400 });
  try {
    // PDF.js loads its worker through a computed import in Node. Vercel cannot
    // trace that path unless the worker is imported explicitly by the app.
    const [{ getDocument }, { WorkerMessageHandler }] = await Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs"),
      import("pdfjs-dist/legacy/build/pdf.worker.mjs")
    ]);
    globalThis.pdfjsWorker = { WorkerMessageHandler };
    const loading = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
    const pdf = await loading.promise;
    if (pdf.numPages > 100) throw new Error("PDF demasiado extenso.");
    const pages = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => item.str || "").join(" "));
      page.cleanup();
    }
    await loading.destroy();
    return pages.join("\n\f\n");
  } catch (cause) {
    console.error("PDF extraction failed:", cause?.message || cause);
    throw Object.assign(new Error("No se pudo leer el PDF. Comprueba que tenga texto seleccionable."), { status: 422 });
  }
}
