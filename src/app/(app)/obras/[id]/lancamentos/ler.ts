import { lerComprovantesLocal, reduzirFoto } from "@/lib/ler-comprovante-local";
import { lerComprovante, type LeituraComprovante } from "../comprovante";

// Guarda o comprovante e lê os dados: com a IA se houver chave, senão de graça no navegador.
// O arquivo é lido inteiro: um PDF com vários comprovantes traz todos em "comprovantes".
export async function lerArquivo(obraId: string, arquivo: File): Promise<LeituraComprovante> {
  const dados = new FormData();
  dados.append("arquivo", await reduzirFoto(arquivo));
  const r = await lerComprovante(obraId, dados);
  if (!r.semIA) return r;
  try {
    const comprovantes = await lerComprovantesLocal(arquivo);
    const lido = comprovantes[0];
    const achou = comprovantes.some((c) => c.valor != null || c.data != null || c.favorecido != null);
    return { ...r, ...lido, comprovantes, erro: achou ? undefined : "Comprovante guardado, mas não consegui ler os dados. Preencha os campos à mão." };
  } catch (e) {
    console.error("lerComprovanteLocal", e);
    return { ...r, erro: "Comprovante guardado, mas a leitura falhou. Preencha os campos à mão." };
  }
}

export function valorBrTexto(v: number | null | undefined) {
  return v != null ? v.toLocaleString("pt-BR", { minimumFractionDigits: 2, useGrouping: false }) : "";
}
