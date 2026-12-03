import type { exigirEmpresa } from "@/lib/sessao";

type Supa = Awaited<ReturnType<typeof exigirEmpresa>>["supabase"];

export const TIPOS_TRANSFERENCIA = [
  { valor: "entre_contas", nome: "Entre contas / caixas" },
  { valor: "entre_obras", nome: "Entre obras" },
  { valor: "pessoal", nome: "Pessoal" },
  { valor: "aporte", nome: "Aporte de investidor" },
  { valor: "emprestimo", nome: "Empréstimo" },
  { valor: "recebimento", nome: "Recebimento de cliente" },
  { valor: "outros", nome: "Outros" },
] as const;
export const nomeTipoTransferencia = (t: string | null | undefined) => TIPOS_TRANSFERENCIA.find((x) => x.valor === t)?.nome ?? "";

export type SaldoBanco = {
  id: string;
  data: string;
  saldo: number;
  print_path: string | null;
  obs: string | null;
  informado_email: string | null;
  created_at: string;
  medicoes: { numero: number } | null;
};

export type Caixa = {
  // false: o banco ainda não tem as tabelas da prova real.
  disponivel: boolean;
  acumulado: number;
  acumuladoDefinido: boolean;
  acumuladoEm: string | null;
  despesas: number;
  transferencias: number;
  saldoApp: number;
  saldos: SaldoBanco[];
  // Saldo do app no fim do dia informado (tudo com data até ela).
  saldoAppAte: (data: string) => number;
};

// Saldo do app = acumulado anterior + transferências (com sinal) − lançamentos pagos.
// Transferências ficam fora do custo da obra; só entram aqui.
export async function carregarCaixa(supabase: Supa, obraId: string): Promise<Caixa> {
  const [{ data: obra, error: e1 }, { data: dias, error: e2 }, { data: saldos, error: e3 }] = await Promise.all([
    supabase.from("obras").select("acumulado_anterior, acumulado_anterior_em").eq("id", obraId).single(),
    supabase.from("v_caixa_dia").select("data, despesas, transferencias").eq("obra_id", obraId).order("data").limit(5000),
    supabase
      .from("saldos_banco")
      .select("id, data, saldo, print_path, obs, informado_email, created_at, medicoes(numero)")
      .eq("obra_id", obraId)
      .order("data", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);
  const disponivel = !e1 && !e2 && !e3;
  const acumulado = Number(obra?.acumulado_anterior ?? 0);
  const linhas = (dias ?? []).map((d) => ({ data: d.data as string, despesas: Number(d.despesas), transferencias: Number(d.transferencias) }));
  const despesas = linhas.reduce((s, d) => s + d.despesas, 0);
  const transferencias = linhas.reduce((s, d) => s + d.transferencias, 0);
  const saldoAppAte = (data: string) =>
    redondo(acumulado + linhas.filter((d) => d.data <= data).reduce((s, d) => s + d.transferencias - d.despesas, 0));
  return {
    disponivel,
    acumulado,
    acumuladoDefinido: obra?.acumulado_anterior != null,
    acumuladoEm: (obra?.acumulado_anterior_em as string | null) ?? null,
    despesas,
    transferencias,
    saldoApp: redondo(acumulado + transferencias - despesas),
    saldos: ((saldos ?? []) as unknown as SaldoBanco[]).map((s) => ({ ...s, saldo: Number(s.saldo) })),
    saldoAppAte,
  };
}

const redondo = (v: number) => Math.round(v * 100) / 100;

// Comparação do último saldo do banco informado com o saldo do app na mesma data (banco − app).
export function divergenciaCaixa(caixa: Caixa) {
  const ultimo = caixa.saldos[0] ?? null;
  const appNaData = ultimo ? caixa.saldoAppAte(ultimo.data) : null;
  const divergencia = ultimo && appNaData != null ? redondo(ultimo.saldo - appNaData) : null;
  const bate = divergencia != null && Math.abs(divergencia) < 0.01;
  return { ultimo, appNaData, divergencia, bate };
}
