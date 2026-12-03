// Texto de um PDF lido no servidor (sem IA e sem depender do navegador do celular).
// Junta os pedaços de cada página em linhas pela posição vertical, como na leitura do navegador.
export async function textoPdfServidor(bytes: Uint8Array, paginas = 10): Promise<string> {
  // O "worker" roda na mesma thread: importado aqui para entrar no pacote publicado na Vercel.
  const g = globalThis as { pdfjsWorker?: unknown };
  if (!g.pdfjsWorker) g.pdfjsWorker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const pdf = await pdfjs.getDocument({ data: bytes }).promise;
  const linhas: string[] = [];
  try {
    for (let n = 1; n <= Math.min(pdf.numPages, paginas); n++) {
      const conteudo = await (await pdf.getPage(n)).getTextContent();
      let y: number | null = null;
      let atual = "";
      for (const item of conteudo.items) {
        if (!("str" in item)) continue;
        const yi = Math.round(item.transform[5]);
        if (y != null && Math.abs(yi - y) > 3) {
          linhas.push(atual);
          atual = "";
        }
        atual += (atual && !atual.endsWith(" ") ? " " : "") + item.str;
        y = yi;
        if (item.hasEOL) {
          linhas.push(atual);
          atual = "";
          y = null;
        }
      }
      if (atual) linhas.push(atual);
    }
  } finally {
    await pdf.cleanup?.();
  }
  return linhas.map((l) => l.trim()).filter(Boolean).join("\n");
}
