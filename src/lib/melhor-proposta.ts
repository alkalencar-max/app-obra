import type { exigirEmpresa } from "@/lib/sessao";

type Supabase = Awaited<ReturnType<typeof exigirEmpresa>>["supabase"];

// Fornecedor de melhor preço de uma cotação: o menor total à vista entre os que cotaram todos os itens.
// Se ninguém cotou tudo, o menor total entre os que têm preço. Empate: fica o primeiro (uma coluna só).
export type TotalProposta = { id: string; total: number; completo: boolean };

export function melhorProposta(totais: TotalProposta[]): string | null {
  const comPreco = totais.filter((t) => t.total > 0);
  const base = comPreco.some((t) => t.completo) ? comPreco.filter((t) => t.completo) : comPreco;
  let melhor: TotalProposta | null = null;
  for (const t of base) if (!melhor || t.total < melhor.total) melhor = t;
  return melhor?.id ?? null;
}

// Escolhido da cotação: o marcado à mão (se ainda está na cotação), senão o de melhor preço.
export function propostaEscolhida(totais: TotalProposta[], manual: string | null | undefined): { id: string | null; manual: boolean } {
  if (manual && totais.some((t) => t.id === manual)) return { id: manual, manual: true };
  return { id: melhorProposta(totais), manual: false };
}

// Fornecedor escolhido da cotação, calculado no servidor: o marcado à mão; senão o de melhor preço
// (menor total à vista entre os que cotaram todos os itens). Mesma regra do mapa.
export async function escolhidaDaCotacao(supabase: Supabase, cotacaoId: string, manual: string | null) {
  const [{ data: totais }, { data: itens }, { data: precos }] = await Promise.all([
    supabase.from("v_proposta_total").select("*").eq("cotacao_id", cotacaoId),
    supabase.from("cotacao_itens").select("id").eq("cotacao_id", cotacaoId),
    supabase.from("cotacao_precos").select("proposta_id, item_id").eq("cotacao_id", cotacaoId),
  ]);
  const nItens = itens?.length ?? 0;
  return propostaEscolhida(
    (totais ?? []).map((t) => ({
      id: t.proposta_id as string,
      total: Number(t.total ?? 0),
      completo: new Set((precos ?? []).filter((x) => x.proposta_id === t.proposta_id).map((x) => x.item_id)).size >= nItens,
    })),
    manual,
  ).id;
}
