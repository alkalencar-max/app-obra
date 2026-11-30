import type { SupabaseClient } from "@supabase/supabase-js";

export type ItemContrato = { id: string; ordem: number; descricao: string; unidade: string | null; quantidade: number; preco_unitario: number; total: number };
export type Contrato = { id: string; numero: number; empreiteiro: string; objeto: string; retencao_pct: number; apropriacao_id: string | null; status: string };
export type Medicao = { id: string; numero: number; periodo_inicio: string | null; periodo_fim: string | null; obs: string | null; lancamento_id: string | null };

export type LinhaMedicao = ItemContrato & {
  anterior: number; // quantidade acumulada até a medição anterior
  periodo: number; // quantidade nesta medição
  acumulado: number;
  saldo: number;
  valorPeriodo: number;
  valorAcumulado: number;
  pctAcumulado: number;
};

const r2 = (v: number) => Math.round(v * 100) / 100;

// Monta o boletim: para cada item, o que foi medido antes, nesta medição, acumulado e saldo.
export function montarBoletim(itens: ItemContrato[], medicoes: Medicao[], quantidades: { medicao_id: string; item_id: string; quantidade: number }[], medicaoId: string) {
  const atual = medicoes.find((m) => m.id === medicaoId);
  const numeroDe = new Map(medicoes.map((m) => [m.id, m.numero]));
  const linhas: LinhaMedicao[] = itens.map((i) => {
    let anterior = 0;
    let periodo = 0;
    for (const q of quantidades) {
      if (q.item_id !== i.id) continue;
      const n = numeroDe.get(q.medicao_id) ?? 0;
      if (q.medicao_id === medicaoId) periodo += Number(q.quantidade);
      else if (atual && n < atual.numero) anterior += Number(q.quantidade);
    }
    const acumulado = anterior + periodo;
    const qtd = Number(i.quantidade);
    const preco = Number(i.preco_unitario);
    return {
      ...i,
      quantidade: qtd,
      preco_unitario: preco,
      total: Number(i.total),
      anterior,
      periodo,
      acumulado,
      saldo: qtd - acumulado,
      valorPeriodo: r2(periodo * preco),
      valorAcumulado: r2(acumulado * preco),
      pctAcumulado: qtd > 0 ? acumulado / qtd : 0,
    };
  });
  const totalContrato = r2(linhas.reduce((s, l) => s + l.total, 0));
  const bruto = r2(linhas.reduce((s, l) => s + l.valorPeriodo, 0));
  const acumulado = r2(linhas.reduce((s, l) => s + l.valorAcumulado, 0));
  return { linhas, totalContrato, bruto, acumulado, anterior: r2(acumulado - bruto) };
}

export async function calcularMedicao(supabase: SupabaseClient, contratoId: string, medicaoId: string) {
  const [{ data: contrato }, { data: itens }, { data: medicoes }, { data: quantidades }] = await Promise.all([
    supabase.from("contratos").select("id, numero, empreiteiro, objeto, retencao_pct, apropriacao_id, status").eq("id", contratoId).maybeSingle(),
    supabase.from("contrato_itens").select("id, ordem, descricao, unidade, quantidade, preco_unitario, total").eq("contrato_id", contratoId).order("ordem"),
    supabase.from("contrato_medicoes").select("id, numero, periodo_inicio, periodo_fim, obs, lancamento_id").eq("contrato_id", contratoId).order("numero"),
    supabase.from("contrato_medicao_itens").select("medicao_id, item_id, quantidade, contrato_medicoes!inner(contrato_id)").eq("contrato_medicoes.contrato_id", contratoId),
  ]);
  const medicao = (medicoes ?? []).find((m) => m.id === medicaoId) as Medicao | undefined;
  if (!contrato || !medicao) return null;
  const b = montarBoletim((itens ?? []) as ItemContrato[], (medicoes ?? []) as Medicao[], (quantidades ?? []) as { medicao_id: string; item_id: string; quantidade: number }[], medicaoId);
  const retencao = r2((b.bruto * Number(contrato.retencao_pct)) / 100);
  return { contrato: contrato as Contrato, medicao, medicoes: (medicoes ?? []) as Medicao[], ...b, retencao, liquido: r2(b.bruto - retencao) };
}
