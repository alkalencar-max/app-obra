import type { SupabaseClient } from "@supabase/supabase-js";
import type { LinhaMedicao } from "./calculo";

// Uma parte do lançamento da medição: apropriação (null = sem vínculo) e o bruto dos itens dela.
export type ParteMedicao = { apropriacaoId: string | null; bruto: number };

// Divide o bruto da medição pela apropriação de cada item do contrato:
// a do próprio item; senão a única apropriação da etapa do item no orçamento; senão fica sem vínculo (null).
export async function partesDaMedicao(supabase: SupabaseClient, obraId: string, linhas: LinhaMedicao[]): Promise<ParteMedicao[]> {
  const comValor = linhas.filter((l) => l.valorPeriodo !== 0);
  const orcIds = [...new Set(comValor.map((l) => l.orcamento_item_id).filter((x): x is string => !!x))];
  const [{ data: orc }, { data: aprops }] = await Promise.all([
    orcIds.length ? supabase.from("orcamento_itens").select("id, etapa_id").in("id", orcIds) : Promise.resolve({ data: [] as { id: string; etapa_id: string | null }[] }),
    supabase.from("apropriacoes").select("id, etapa_id").eq("obra_id", obraId),
  ]);
  const etapaDoOrc = new Map((orc ?? []).map((o) => [o.id as string, o.etapa_id as string | null]));
  const porEtapa = new Map<string, string[]>();
  for (const a of aprops ?? []) {
    if (!a.etapa_id) continue;
    porEtapa.set(a.etapa_id, [...(porEtapa.get(a.etapa_id) ?? []), a.id]);
  }
  const soma = new Map<string | null, number>();
  for (const l of comValor) {
    let ap = l.apropriacao_id ?? null;
    if (!ap && l.orcamento_item_id) {
      const etapa = etapaDoOrc.get(l.orcamento_item_id);
      const lista = etapa ? porEtapa.get(etapa) ?? [] : [];
      if (lista.length === 1) ap = lista[0];
    }
    soma.set(ap, (soma.get(ap) ?? 0) + l.valorPeriodo);
  }
  return [...soma.entries()].map(([apropriacaoId, bruto]) => ({ apropriacaoId, bruto: Math.round(bruto * 100) / 100 }));
}

// Reparte o líquido proporcional ao bruto de cada parte; a última parte fica com a sobra dos centavos.
export function repartir(liquido: number, partes: { chave: string; bruto: number }[]) {
  const totalBruto = partes.reduce((s, p) => s + p.bruto, 0);
  let resto = Math.round(liquido * 100);
  return partes
    .filter((p) => p.bruto !== 0)
    .map((p, i, arr) => {
      const v = i === arr.length - 1 ? resto : Math.round((liquido * 100 * p.bruto) / totalBruto);
      resto -= v;
      return { chave: p.chave, bruto: p.bruto, valor: v / 100 };
    });
}
