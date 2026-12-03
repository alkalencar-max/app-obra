import type { SupabaseClient } from "@supabase/supabase-js";

// O que já foi lançado numa obra. Obra com qualquer um destes dados não pode ser excluída
// (apagar levaria junto, em cascata, financeiro, compras e medições); ela é arquivada como "Concluída".
const TABELAS = [
  { tabela: "lancamentos", um: "lançamento", varios: "lançamentos" },
  { tabela: "cotacoes", um: "cotação/pedido", varios: "cotações/pedidos" },
  { tabela: "contratos", um: "contrato", varios: "contratos" },
  { tabela: "medicoes", um: "medição", varios: "medições" },
  { tabela: "orcamento_itens", um: "item de orçamento", varios: "itens de orçamento" },
  { tabela: "cronograma", um: "mês de cronograma", varios: "meses de cronograma" },
] as const;

export async function vinculosObra(supabase: SupabaseClient, obraId: string): Promise<string[]> {
  const [orcadas, ...contagens] = await Promise.all([
    supabase.from("etapas").select("id", { count: "exact", head: true }).eq("obra_id", obraId).gt("valor_orcado", 0),
    ...TABELAS.map((t) => supabase.from(t.tabela).select("id", { count: "exact", head: true }).eq("obra_id", obraId)),
  ]);
  const lista: string[] = [];
  // Na dúvida (erro ao contar), trata como tendo dados: melhor bloquear do que apagar por engano.
  const n = (r: { count: number | null; error: unknown }) => (r.error ? 1 : r.count ?? 0);
  TABELAS.forEach((t, i) => {
    const q = n(contagens[i]);
    if (q > 0) lista.push(`${q} ${q === 1 ? t.um : t.varios}`);
  });
  const e = n(orcadas);
  if (e > 0) lista.push(`${e} ${e === 1 ? "etapa com valor orçado" : "etapas com valor orçado"}`);
  return lista;
}
