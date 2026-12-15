const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const pct = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

export const reais = (v: number | string | null | undefined) => brl.format(Number(v ?? 0));
export const porcento = (v: number) => pct.format(Number.isFinite(v) ? v : 0);

// "2026-10-21" -> "21/10/2026", sem passar por fuso horário.
export const dataBr = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
export const mesAno = (iso: string) => `${MESES.at(Number(iso.slice(5, 7)) - 1)}/${iso.slice(2, 4)}`;

export const bm = (n: number | null | undefined) => (n ? `BM${String(n).padStart(2, "0")}` : "");

export const SITUACOES_OBRA = [
  { valor: "em_andamento", nome: "Em andamento" },
  { valor: "pausada", nome: "Pausada" },
  { valor: "concluida", nome: "Concluída" },
];
export const nomeSituacaoObra = (s: string | null | undefined) => SITUACOES_OBRA.find((x) => x.valor === s)?.nome ?? "";

// BM (boletim de medição) da data: o mês do BM01 da obra é o BM01, o seguinte o BM02, e assim por diante,
// sem ligar ao número do mês (obra que começa em fevereiro: fevereiro = BM01, março = BM02).
// O que for de antes do mês do BM01 entra no BM01. Sem mês definido, é o BM01.
export const bmDaData = (iso: string, inicio: string | null | undefined) => {
  if (!inicio) return 1;
  const meses = (Number(iso.slice(0, 4)) - Number(inicio.slice(0, 4))) * 12 + Number(iso.slice(5, 7)) - Number(inicio.slice(5, 7));
  return Math.max(1, meses + 1);
};
