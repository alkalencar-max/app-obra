import ExcelJS from "exceljs";

// Planilha para o empreiteiro preencher (mesmo formato da planilha base "Cotação de mão de obra – Empreiteiro").
// Só as células amarelas ficam liberadas; o resto vai protegido (sem senha) para ele não mexer nos quantitativos.
// O app lê de volta esta mesma planilha em "Importar planilha preenchida" (lerPlanilhaEmpreiteiro).

export type DadosPlanilha = {
  empresa: string;
  obra: string;
  titulo: string;
  numero: number;
  itens: { descricao: string; unidade: string | null; quantidade: number; construido: boolean }[];
  incluso: string | null;
  naoIncluso: string | null;
  empreiteiro?: { nome: string; prazo: string | null; condicao: string | null; validade: string | null; precos: (number | null)[] } | null;
};

const AMARELO = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFFFF2CC" } };
const ESCURO = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FF12283F" } };
const CINZA = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFE7E5E4" } };
const borda = { top: { style: "thin" as const }, bottom: { style: "thin" as const }, left: { style: "thin" as const }, right: { style: "thin" as const } };
const MOEDA = '"R$" #,##0.00';

export async function gerarPlanilhaEmpreiteiro(d: DadosPlanilha): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Empreiteiro", { pageSetup: { paperSize: 9, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  ws.columns = [{ width: 2 }, { width: 62 }, { width: 9 }, { width: 13 }, { width: 18 }, { width: 18 }, { width: 36 }];

  ws.getCell("B1").value = d.empresa.toUpperCase();
  ws.getCell("B1").font = { bold: true, size: 14, color: { argb: "FF12283F" } };
  ws.getCell("B2").value = "COTAÇÃO DE MÃO DE OBRA – EMPREITEIRO";
  ws.getCell("B2").font = { bold: true, size: 12 };
  ws.getCell("B3").value = `Obra: ${d.obra}`;
  ws.getCell("B4").value = `COT${d.numero} - ${d.titulo}`;
  ws.getCell("B4").font = { italic: true, color: { argb: "FF57534E" } };

  // Dados do empreiteiro (preencher)
  ws.getCell("B6").value = "Dados do empreiteiro (preencher)";
  ws.getCell("B6").font = { bold: true, color: { argb: "FFFFFFFF" } };
  for (let c = 2; c <= 7; c++) ws.getCell(6, c).fill = ESCURO;
  const e = d.empreiteiro;
  const dados: [string, string | null | undefined][] = [
    ["Empreiteiro / empresa", e?.nome],
    ["CNPJ / CPF", null],
    ["Contato (telefone / e-mail)", null],
    ["Data da proposta", null],
    ["Validade da proposta", e?.validade],
    ["Prazo de execução", e?.prazo],
    ["Condições de pagamento", e?.condicao],
  ];
  dados.forEach(([rotulo, valor], k) => {
    const r = 7 + k;
    ws.getCell(`B${r}`).value = rotulo;
    ws.getCell(`B${r}`).border = borda;
    ws.mergeCells(`C${r}:F${r}`);
    const c = ws.getCell(`C${r}`);
    c.value = valor ?? null;
    c.fill = AMARELO;
    c.border = borda;
    c.protection = { locked: false };
  });

  // Quantitativos e preços
  let r = 15;
  ws.getCell(`B${r}`).value = "Quantitativos e preços (preencher o valor unitário nas células amarelas)";
  ws.getCell(`B${r}`).font = { bold: true, color: { argb: "FFFFFFFF" } };
  for (let c = 2; c <= 7; c++) ws.getCell(r, c).fill = ESCURO;
  r++;
  const cab = ["Item", "Unidade", "Quantidade", "Valor unitário (R$)", "Total (R$)", "Observações do empreiteiro"];
  cab.forEach((t, k) => {
    const c = ws.getCell(r, 2 + k);
    c.value = t;
    c.font = { bold: true };
    c.fill = CINZA;
    c.border = borda;
    c.alignment = { wrapText: true, vertical: "middle" };
  });
  r++;

  const ordem = [...d.itens.map((it, k) => ({ it, k })).filter((x) => x.it.construido), ...d.itens.map((it, k) => ({ it, k })).filter((x) => !x.it.construido)];
  const temConstruido = ordem.some((x) => x.it.construido);
  let inicioConstruido = r;
  let fimConstruido = r - 1;
  const linhaItem = (x: (typeof ordem)[number]) => {
    ws.getCell(`B${r}`).value = x.it.descricao;
    ws.getCell(`C${r}`).value = x.it.unidade ?? "";
    ws.getCell(`D${r}`).value = x.it.quantidade;
    ws.getCell(`D${r}`).numFmt = "#,##0.00";
    const u = ws.getCell(`E${r}`);
    u.value = e?.precos[x.k] ?? null;
    u.numFmt = MOEDA;
    u.fill = AMARELO;
    u.protection = { locked: false };
    ws.getCell(`F${r}`).value = { formula: `IF(E${r}="","",D${r}*E${r})` };
    ws.getCell(`F${r}`).numFmt = MOEDA;
    const o = ws.getCell(`G${r}`);
    o.fill = AMARELO;
    o.protection = { locked: false };
    o.alignment = { wrapText: true };
    ws.getCell(`B${r}`).alignment = { wrapText: true, vertical: "middle" };
    for (let c = 2; c <= 7; c++) ws.getCell(r, c).border = borda;
    r++;
  };
  ordem.filter((x) => x.it.construido).forEach(linhaItem);
  if (temConstruido) {
    fimConstruido = r - 1;
    ws.getCell(`B${r}`).value = "Subtotal construído";
    ws.getCell(`D${r}`).value = { formula: `SUM(D${inicioConstruido}:D${fimConstruido})` };
    ws.getCell(`D${r}`).numFmt = "#,##0.00";
    ws.getCell(`F${r}`).value = { formula: `SUM(F${inicioConstruido}:F${fimConstruido})` };
    ws.getCell(`F${r}`).numFmt = MOEDA;
    for (let c = 2; c <= 7; c++) { ws.getCell(r, c).font = { bold: true }; ws.getCell(r, c).fill = CINZA; ws.getCell(r, c).border = borda; }
    r++;
  } else inicioConstruido = r;
  const linhaSubtotal = temConstruido ? r - 1 : null;
  const inicioDemais = r;
  ordem.filter((x) => !x.it.construido).forEach(linhaItem);
  const fimDemais = r - 1;
  r++;
  const totalFormula = [linhaSubtotal ? `F${linhaSubtotal}` : null, fimDemais >= inicioDemais ? `SUM(F${inicioDemais}:F${fimDemais})` : null].filter(Boolean).join("+") || "0";
  ws.getCell(`B${r}`).value = "VALOR TOTAL DA PROPOSTA";
  ws.getCell(`F${r}`).value = { formula: totalFormula };
  ws.getCell(`F${r}`).numFmt = MOEDA;
  for (let c = 2; c <= 7; c++) { ws.getCell(r, c).font = { bold: true, color: { argb: "FFFFFFFF" } }; ws.getCell(r, c).fill = ESCURO; }
  const linhaTotal = r;
  r++;
  if (linhaSubtotal) {
    ws.getCell(`B${r}`).value = "Valor por m² construído (R$/m²)";
    ws.getCell(`F${r}`).value = { formula: `IF(D${linhaSubtotal}=0,"",F${linhaTotal}/D${linhaSubtotal})` };
    ws.getCell(`F${r}`).numFmt = MOEDA;
    r++;
  }

  const lista = (titulo: string, texto: string | null) => {
    if (!texto) return;
    r++;
    ws.getCell(`B${r}`).value = titulo;
    ws.getCell(`B${r}`).font = { bold: true };
    r++;
    for (const l of texto.split("\n").map((x) => x.trim()).filter(Boolean)) {
      ws.getCell(`B${r}`).value = `•  ${l}`;
      ws.mergeCells(`B${r}:G${r}`);
      r++;
    }
  };
  lista("Incluir na proposta", d.incluso);
  lista("Não incluso na proposta", d.naoIncluso);
  r++;
  ws.getCell(`B${r}`).value = "Os quantitativos foram levantados a partir do projeto. Informe nas observações qualquer divergência.";
  ws.getCell(`B${r}`).font = { italic: true };

  await ws.protect("", { selectLockedCells: true, selectUnlockedCells: true, formatColumns: true, formatRows: true });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
