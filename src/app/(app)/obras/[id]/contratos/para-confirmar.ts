import type { SupabaseClient } from "@supabase/supabase-js";
import { calcularMedicao } from "./calculo";
import { partesDaMedicao } from "./rateio";

export type MedicaoParaConfirmar = {
  id: string;
  contratoId: string;
  contratoNumero: number;
  empreiteiro: string;
  objeto: string;
  numero: number;
  periodoInicio: string | null;
  periodoFim: string | null;
  apropriacaoId: string;
  liquido: number;
  // Itens sem etapa/apropriação: só então a tela pede a apropriação.
  precisaApropriacao: boolean;
  // Apropriações que os itens já definem (o lançamento sai dividido por elas).
  apropriacoes: string[];
};

// Medições de contrato aprovadas, com valor, que ainda não foram lançadas em A pagar:
// aparecem no financeiro para confirmar e no dashboard como pendentes.
export async function medicoesParaConfirmar(supabase: SupabaseClient, obraId: string): Promise<MedicaoParaConfirmar[]> {
  const { data: meds } = await supabase
    .from("contrato_medicoes")
    .select("*, contratos!inner(obra_id)")
    .eq("contratos.obra_id", obraId)
    .is("lancamento_id", null);
  // aprovado_em undefined: banco ainda sem aprovação, conta como aprovada.
  // ja_no_financeiro: já lançada à mão ou importada da planilha, não entra de novo.
  const aprovadas = (meds ?? []).filter((m) => {
    const x = m as { aprovado_em?: string | null; ja_no_financeiro?: boolean };
    return x.aprovado_em !== null && x.ja_no_financeiro !== true;
  });
  const calculadas = await Promise.all(aprovadas.map((m) => calcularMedicao(supabase, m.contrato_id as string, m.id as string)));
  const { data: aprops } = await supabase.from("apropriacoes").select("id, nome").eq("obra_id", obraId);
  const nomeAprop = new Map((aprops ?? []).map((a) => [a.id as string, a.nome as string]));
  const lista: MedicaoParaConfirmar[] = [];
  for (const r of calculadas) {
    if (!r || r.liquido <= 0) continue;
    const partes = await partesDaMedicao(supabase, obraId, r.linhas);
    lista.push({
      id: r.medicao.id,
      contratoId: r.contrato.id,
      contratoNumero: r.contrato.numero,
      empreiteiro: r.contrato.empreiteiro,
      objeto: r.contrato.objeto,
      numero: r.medicao.numero,
      periodoInicio: r.medicao.periodo_inicio,
      periodoFim: r.medicao.periodo_fim,
      apropriacaoId: r.contrato.apropriacao_id ?? "",
      liquido: r.liquido,
      precisaApropriacao: partes.some((p) => !p.apropriacaoId),
      apropriacoes: partes.filter((p) => p.apropriacaoId).map((p) => nomeAprop.get(p.apropriacaoId!) ?? "?"),
    });
  }
  return lista.sort((a, b) => a.contratoNumero - b.contratoNumero || a.numero - b.numero);
}
