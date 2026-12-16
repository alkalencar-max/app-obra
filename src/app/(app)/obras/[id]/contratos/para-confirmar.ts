import type { SupabaseClient } from "@supabase/supabase-js";
import { calcularMedicao } from "./calculo";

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
  const aprovadas = (meds ?? []).filter((m) => (m as { aprovado_em?: string | null }).aprovado_em !== null);
  const calculadas = await Promise.all(aprovadas.map((m) => calcularMedicao(supabase, m.contrato_id as string, m.id as string)));
  return calculadas
    .filter((r) => r && r.liquido > 0)
    .map((r) => ({
      id: r!.medicao.id,
      contratoId: r!.contrato.id,
      contratoNumero: r!.contrato.numero,
      empreiteiro: r!.contrato.empreiteiro,
      objeto: r!.contrato.objeto,
      numero: r!.medicao.numero,
      periodoInicio: r!.medicao.periodo_inicio,
      periodoFim: r!.medicao.periodo_fim,
      apropriacaoId: r!.contrato.apropriacao_id ?? "",
      liquido: r!.liquido,
    }))
    .sort((a, b) => a.contratoNumero - b.contratoNumero || a.numero - b.numero);
}
