import type { SupabaseClient } from "@supabase/supabase-js";

export type ItemContrato = { id: string; ordem: number; descricao: string; unidade: string | null; quantidade: number; preco_unitario: number; total: number; previsto?: number[] | null };
export type Contrato = { id: string; numero: number; empreiteiro: string; objeto: string; retencao_pct: number; imposto_pct: number; nf_pct: number; inicio: string | null; apropriacao_id: string | null; status: string };
export type Medicao = { id: string; numero: number; periodo_inicio: string | null; periodo_fim: string | null; obs: string | null; desconto: number; lancamento_id: string | null };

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
      // Período = acumulado - anterior, já arredondados: a soma das medições fecha com o acumulado, sem sobra de centavos.
      valorPeriodo: r2(r2(acumulado * preco) - r2(anterior * preco)),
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
    supabase.from("contratos").select("id, numero, empreiteiro, objeto, retencao_pct, imposto_pct, nf_pct, inicio, apropriacao_id, status").eq("id", contratoId).maybeSingle(),
    supabase.from("contrato_itens").select("id, ordem, descricao, unidade, quantidade, preco_unitario, total, previsto").eq("contrato_id", contratoId).order("ordem"),
    supabase.from("contrato_medicoes").select("id, numero, periodo_inicio, periodo_fim, obs, desconto, lancamento_id").eq("contrato_id", contratoId).order("numero"),
    supabase.from("contrato_medicao_itens").select("medicao_id, item_id, quantidade, contrato_medicoes!inner(contrato_id)").eq("contrato_medicoes.contrato_id", contratoId),
  ]);
  const medicao = (medicoes ?? []).find((m) => m.id === medicaoId) as Medicao | undefined;
  if (!contrato || !medicao) return null;
  const b = montarBoletim((itens ?? []) as ItemContrato[], (medicoes ?? []) as Medicao[], (quantidades ?? []) as { medicao_id: string; item_id: string; quantidade: number }[], medicaoId);
  const v = valoresMedicao(b.bruto, Number(contrato.retencao_pct), Number(contrato.imposto_pct), Number(medicao.desconto), Number(contrato.nf_pct ?? 100));
  return { contrato: contrato as Contrato, medicao, medicoes: (medicoes ?? []) as Medicao[], ...b, ...v };
}

// Valor bruto da medição menos retenção técnica (caução), retenção de impostos e outros descontos.
// O imposto incide sobre a parte da medição que sai em nota fiscal (ex.: 50% de NF → 8,5% sobre a metade).
export function valoresMedicao(bruto: number, retencaoPct: number, impostoPct: number, desconto: number, nfPct = 100) {
  const retencao = r2((bruto * retencaoPct) / 100);
  const nf = r2((bruto * (Number.isFinite(nfPct) ? nfPct : 100)) / 100);
  const imposto = r2((nf * impostoPct) / 100);
  const outros = r2(Number(desconto) || 0);
  return { retencao, nf, imposto, desconto: outros, liquido: r2(bruto - retencao - imposto - outros) };
}

// Resumo do contrato inteiro para o painel: uma linha por medição e os totais.
export function resumoContrato(contrato: Pick<Contrato, "retencao_pct" | "imposto_pct"> & { nf_pct?: number | null }, itens: ItemContrato[], medicoes: Medicao[], quantidades: { medicao_id: string; item_id: string; quantidade: number }[]) {
  const porMedicao = medicoes.map((m) => {
    const b = montarBoletim(itens, medicoes, quantidades, m.id);
    return { ...m, bruto: b.bruto, acumulado: b.acumulado, ...valoresMedicao(b.bruto, Number(contrato.retencao_pct), Number(contrato.imposto_pct), Number(m.desconto), Number(contrato.nf_pct ?? 100)) };
  });
  const soma = (k: "bruto" | "retencao" | "imposto" | "desconto" | "liquido") => r2(porMedicao.reduce((s, m) => s + m[k], 0));
  const total = r2(itens.reduce((s, i) => s + Number(i.total), 0));
  const medido = soma("bruto");
  // Previsto acumulado por mês (cronograma do empreiteiro), quando a planilha trouxe os meses.
  const nMeses = Math.max(0, ...itens.map((i) => i.previsto?.length ?? 0));
  const previstoMes = Array.from({ length: nMeses }, (_, k) => r2(itens.reduce((s, i) => s + Number(i.total) * Number(i.previsto?.[k] ?? 0), 0)));
  return {
    porMedicao,
    total,
    medido,
    saldo: r2(total - medido),
    pct: total > 0 ? medido / total : 0,
    retencao: soma("retencao"),
    imposto: soma("imposto"),
    desconto: soma("desconto"),
    liquido: soma("liquido"),
    previstoMes,
  };
}
