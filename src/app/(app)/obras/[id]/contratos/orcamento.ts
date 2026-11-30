import type { SupabaseClient } from "@supabase/supabase-js";
import type { EtapaOrcamento } from "./escolher-orcamento";

// Etapas do orçamento com os itens, marcando os que já estão em algum contrato desta obra.
export async function carregarOrcamento(supabase: SupabaseClient, obraId: string): Promise<EtapaOrcamento[]> {
  const [{ data: etapas }, { data: apropriacoes }, { data: usados }] = await Promise.all([
    supabase.from("etapas").select("id, nome, ordem, orcamento_itens(id, descricao, tipo, quantidade, unidade, custo_unitario, total, ordem)").eq("obra_id", obraId).order("ordem"),
    supabase.from("apropriacoes").select("id, etapa_id").eq("obra_id", obraId),
    supabase.from("contrato_itens").select("orcamento_item_id, contratos!inner(obra_id)").eq("contratos.obra_id", obraId).not("orcamento_item_id", "is", null),
  ]);
  const jaUsado = new Set((usados ?? []).map((u) => u.orcamento_item_id as string));
  return (etapas ?? []).map((e) => ({
    id: e.id,
    nome: e.nome,
    apropriacao_id: (apropriacoes ?? []).find((a) => a.etapa_id === e.id)?.id ?? null,
    itens: ((e.orcamento_itens ?? []) as { id: string; descricao: string; tipo: string; quantidade: number; unidade: string | null; custo_unitario: number; total: number; ordem: number }[])
      .sort((a, b) => a.ordem - b.ordem)
      .map((i) => ({ ...i, quantidade: Number(i.quantidade), custo_unitario: Number(i.custo_unitario), total: Number(i.total), noContrato: jaUsado.has(i.id) })),
  }));
}
