// Lê a planilha do empreiteiro (cronograma físico-financeiro) e monta o contrato para importar.
// Aceita dois formatos:
//  - Cronograma: SERVIÇO | R$ TOTAL | ... | MÊS 01 | MÊS 02 ... ; a linha logo acima de cada serviço
//    traz a fração prevista em cada mês (ex.: 0,5 | 0,5). Opcionalmente "RETENÇÃO:" com o %.
//  - Planilha de preços: DESCRIÇÃO | UND | QUANT. | PREÇO UNIT. (| TOTAL).
// É puro (recebe as linhas já lidas), para funcionar igual no navegador e nos testes.

export type Celula = string | number | boolean | Date | null;

export type ItemImportado = { descricao: string; unidade: string; quantidade: number; preco_unitario: number; previsto: number[] | null };
export type ContratoImportado = { titulo: string | null; itens: ItemImportado[]; meses: number; retencao_pct: number | null; avisos: string[] };

const norm = (v: Celula | undefined) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

const num = (v: Celula | undefined): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const s = v.replace(/[R$\s]/g, "");
    if (!/^-?[\d.,]+%?$/.test(s)) return null;
    const pct = s.endsWith("%");
    let t = s.replace("%", "");
    if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
    const n = Number(t);
    return Number.isFinite(n) ? (pct ? n / 100 : n) : null;
  }
  return null;
};

function acharCabecalho(linhas: Celula[][]) {
  for (let i = 0; i < Math.min(linhas.length, 40); i++) {
    const cab = linhas[i].map(norm);
    const desc = cab.findIndex((c) => /^(SERVICO|SERVICOS|DESCRICAO|DISCRIMINACAO|ITEM DE SERVICO)S?$/.test(c));
    if (desc < 0) continue;
    const meses = cab.map((c, j) => (/^MES\s*\d+$/.test(c) ? j : -1)).filter((j) => j >= 0);
    const total = cab.findIndex((c, j) => j > desc && /^(R\$ ?)?(TOTAL|VALOR TOTAL|VALOR)$/.test(c));
    const quant = cab.findIndex((c) => /^(QUANT|QTD|QUANTIDADE)\.?$/.test(c));
    const und = cab.findIndex((c) => /^(UND|UN|UNID|UNIDADE)\.?$/.test(c));
    const preco = cab.findIndex((c) => /^(PRECO|PRECO UNIT|PRECO UNITARIO|VALOR UNIT|CUSTO UNIT)\.?$/.test(c));
    return { linha: i, desc, meses, total, quant, und, preco };
  }
  return null;
}

export function lerPlanilhaContrato(linhas: Celula[][]): ContratoImportado {
  const avisos: string[] = [];
  const cab = acharCabecalho(linhas);
  if (!cab) return { titulo: null, itens: [], meses: 0, retencao_pct: null, avisos: ["Não achei o cabeçalho (SERVIÇO / DESCRIÇÃO e R$ TOTAL ou PREÇO UNIT.)."] };

  // Título: primeiro texto acima do cabeçalho.
  let titulo: string | null = null;
  for (let i = cab.linha - 1; i >= 0 && !titulo; i--) {
    const t = linhas[i].find((c) => typeof c === "string" && c.trim().length > 6);
    if (typeof t === "string") titulo = t.replace(/\s+/g, " ").trim();
  }

  const itens: ItemImportado[] = [];
  let retencao: number | null = null;
  const porPreco = cab.preco >= 0 && cab.quant >= 0;

  for (let i = cab.linha + 1; i < linhas.length; i++) {
    const l = linhas[i];
    const desc = String(l[cab.desc] ?? "").replace(/\s+/g, " ").trim();
    const d = norm(desc);
    if (/^RETENCAO/.test(d)) {
      const v = l.slice(cab.desc + 1).map(num).find((x) => x != null && x > 0 && x <= 100);
      if (v != null) retencao = v <= 1 ? v * 100 : v;
      continue;
    }
    if (!desc || /^(SOMATORIO|TOTAL|SUBTOTAL|MEDICAO LIQUIDA|MES \d+)/.test(d) || /^\d+([.,]\d+)?$/.test(desc)) continue;

    if (porPreco) {
      const q = num(l[cab.quant]);
      const p = num(l[cab.preco]);
      if (q == null || p == null) continue;
      itens.push({ descricao: desc.toUpperCase(), unidade: String(l[cab.und] ?? "").trim().toUpperCase() || "UN", quantidade: q, preco_unitario: p, previsto: null });
      continue;
    }

    const total = num(l[cab.total >= 0 ? cab.total : cab.desc + 1]);
    if (total == null || total <= 0) continue;
    // Fração prevista por mês: linha de cima, nas colunas de mês.
    let previsto: number[] | null = null;
    if (cab.meses.length && i - 1 > cab.linha) {
      const acima = linhas[i - 1];
      const fr = cab.meses.map((j) => num(acima[j]) ?? 0);
      const soma = fr.reduce((s, x) => s + x, 0);
      if (soma > 0.98 && soma < 1.02 && !String(acima[cab.desc] ?? "").trim()) previsto = fr;
      else {
        // Sem a linha de frações: usa os valores em R$ de cada mês.
        const rs = cab.meses.map((j) => num(l[j]) ?? 0);
        const somaRs = rs.reduce((s, x) => s + x, 0);
        if (somaRs > 0) previsto = rs.map((x) => x / somaRs);
      }
      if (previsto && Math.abs(previsto.reduce((s, x) => s + x, 0) - 1) > 0.02) {
        avisos.push(`"${desc}": os meses não somam 100%.`);
      }
    }
    itens.push({ descricao: desc.toUpperCase(), unidade: "VB", quantidade: 1, preco_unitario: Math.round(total * 100) / 100, previsto });
  }
  if (!itens.length) avisos.push("Não achei itens com valor.");
  return { titulo, itens, meses: porPreco ? 0 : cab.meses.length, retencao_pct: retencao, avisos };
}

// Medições anteriores que vêm em abas da mesma planilha (BM1, BM2…): cada aba tem SERVIÇO e uma coluna
// "NESTA MEDIÇÃO" (ou "MEDIÇÃO 01 …"), com o valor em R$ de cada serviço naquela medição.
export type MedicaoImportada = { aba: string; numero: number; data: string | null; valores: number[]; total: number };

const dataIso = (v: Celula | undefined): string | null => {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10);
  const m = typeof v === "string" ? v.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/) : null;
  return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
};

function lerAbaMedicao(aba: string, linhas: Celula[][], itens: ItemImportado[]): MedicaoImportada | null {
  let cab = -1;
  let desc = -1;
  let col = -1;
  for (let i = 0; i < Math.min(linhas.length, 40) && cab < 0; i++) {
    const c = linhas[i].map(norm);
    const d = c.findIndex((x) => /^(SERVICO|SERVICOS|DESCRICAO|DISCRIMINACAO)$/.test(x));
    const n = c.findIndex((x) => /^NESTA MEDICAO$/.test(x) || /^MEDICAO \d+/.test(x));
    if (d >= 0 && n > d) [cab, desc, col] = [i, d, n];
  }
  if (cab < 0) return null;

  // Nº e data da medição: célula ao lado dos rótulos do resumo; senão o número do nome da aba.
  let numero = Number(aba.match(/(\d+)\s*$/)?.[1] ?? 0);
  let data: string | null = null;
  for (const l of linhas.slice(0, cab)) {
    l.forEach((c, j) => {
      const t = norm(c);
      if (/^N.? ?(DA )?MEDICAO:?$/.test(t) && num(l[j + 1]) != null) numero = num(l[j + 1])!;
      if (/^DATA:?$/.test(t)) data = dataIso(l[j + 1]) ?? data;
    });
  }
  if (!numero) return null;

  // Linhas de serviço na mesma ordem da planilha do contrato; se a quantidade não bater, casa pelo nome.
  const achadas: { nome: string; valor: number }[] = [];
  for (const l of linhas.slice(cab + 1)) {
    const nome = String(l[desc] ?? "").replace(/\s+/g, " ").trim();
    const d = norm(nome);
    if (!nome || /^(SOMATORIO|TOTAL|SUBTOTAL|RETENCAO|MEDICAO LIQUIDA|MES \d+)/.test(d) || /^\d+([.,]\d+)?$/.test(nome)) continue;
    const total = num(l[desc + 1]);
    if (total == null || total <= 0) continue;
    achadas.push({ nome: d, valor: num(l[col]) ?? 0 });
  }
  const valores = itens.map(() => 0);
  if (achadas.length === itens.length) achadas.forEach((a, k) => (valores[k] = a.valor));
  else
    for (const a of achadas) {
      const k = itens.findIndex((i) => norm(i.descricao) === a.nome);
      if (k >= 0) valores[k] += a.valor;
    }
  const total = Math.round(valores.reduce((s, x) => s + x, 0) * 100) / 100;
  return { aba, numero, data, valores, total };
}

export function lerMedicoesAbas(abas: { sheet: string; data: Celula[][] }[], itens: ItemImportado[]): MedicaoImportada[] {
  if (!itens.length) return [];
  const porNumero = new Map<number, MedicaoImportada>();
  for (const a of abas) {
    const m = lerAbaMedicao(a.sheet, a.data, itens);
    if (m && !porNumero.has(m.numero)) porNumero.set(m.numero, m);
  }
  return [...porNumero.values()].sort((a, b) => a.numero - b.numero);
}
