import { test } from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { extrairFornecedor, extrairItens, extrairTotais, itemParecido } from "../src/lib/extrair-itens.ts";

test("lista do WhatsApp", () => {
  const itens = extrairItens(
    [
      "[10:32, 02/12/2026] Mestre João: Bom dia, segue o pedido",
      "[10:32, 02/12/2026] Mestre João: 10 sacos de cimento",
      "- 20m de tubo esgoto 100mm",
      "• Areia média - 3 m³",
      "5x luva 25mm",
      "Locação de betoneira 2 dias",
      "Mão de obra pedreiro",
    ].join("\n"),
  );
  assert.deepEqual(
    itens.map((i) => [i.descricao, i.quantidade, i.unidade, i.tipo]),
    [
      ["CIMENTO", 10, "SC", "material"],
      ["TUBO ESGOTO 100MM", 20, "M", "material"],
      ["AREIA MÉDIA", 3, "M³", "material"],
      ["LUVA 25MM", 5, null, "material"],
      ["LOCAÇÃO DE BETONEIRA", 2, "DIA", "equipamento"],
      ["MÃO DE OBRA PEDREIRO", null, null, "servico"],
    ],
  );
});

test("cotação de fornecedor com preços", () => {
  const itens = extrairItens(
    [
      "ORÇAMENTO Nº 1234",
      "Item Descrição Un Qtd Unit Total",
      "1 CIMENTO CP II 50KG SC 10 32,90 329,00",
      "2 VERGALHÃO CA50 10MM BR 15 R$ 45,50 R$ 682,50",
      "Total R$ 1.011,50",
    ].join("\n"),
  );
  assert.deepEqual(
    itens.map((i) => [i.descricao, i.quantidade, i.unidade, i.valor_unitario]),
    [
      ["CIMENTO CP II 50KG", 10, "SC", 32.9],
      ["VERGALHÃO CA50 10MM", 15, "BR", 45.5],
    ],
  );
});

test("acha o item parecido já na cotação", () => {
  const lista = [{ id: "a", descricao: "CIMENTO CP II 50KG" }, { id: "b", descricao: "AREIA MEDIA" }];
  assert.equal(itemParecido("Cimento CP-II 50 kg", lista)?.id, "a");
  assert.equal(itemParecido("BRITA 1", lista), null);
});

test("tabela de fornecedor com código, quantidade com decimais e desconto", () => {
  const itens = extrairItens(
    [
      "Código Descrição Un Qtde Vlr. Unit. Vlr. Total",
      "001234 METALON 30X30 CH 18 6M PC 12,000 89,90 1.078,80",
      "5567 BARRA CHATA 1 X 1/8 BR 10,00 R$ 35,00 R$ 350,00",
      "778 CHAPA XADREZ 3MM KG 150,5 12,40 1.866,20",
      "12 ELETRODO 6013 2,5MM 5 KG 42,00 210,00",
      "PERFIL U ENRIJECIDO 100X40 UN 4 120,00 5% 456,00",
      "TELHA TRAPEZOIDAL 40 R$ 55,00 R$ 2.200,00",
    ].join("\n"),
  );
  assert.deepEqual(
    itens.map((i) => [i.descricao, i.quantidade, i.unidade, i.valor_unitario]),
    [
      ["METALON 30X30 CH 18 6M", 12, "PC", 89.9],
      ["BARRA CHATA 1 X 1/8", 10, "BR", 35],
      ["CHAPA XADREZ 3MM", 150.5, "KG", 12.4],
      ["ELETRODO 6013 2,5MM", 5, "KG", 42],
      ["PERFIL U ENRIJECIDO 100X40", 4, "UN", 120],
      ["TELHA TRAPEZOIDAL", 40, null, 55],
    ],
  );
});

test("PDF com a linha da tabela quebrada em duas", () => {
  const itens = extrairItens(["CANTONEIRA 1 X 1/8", "BR 20 48,50 970,00"].join("\n"));
  assert.deepEqual(itens.map((i) => [i.descricao, i.quantidade, i.unidade, i.valor_unitario]), [["CANTONEIRA 1 X 1/8", 20, "BR", 48.5]]);
});

test("orçamento da serralheria (Quant. Unid. Descrição Unitário Total)", () => {
  const texto = [
    "NB Metais e Serralheria.",
    "CPF/CNPJ: 62.203.766/0001-20",
    "Rua 464, número 135, Jardim Praia Mar, Itapema.",
    "Orçamento nº: 201  Emitido em: 22/10/2026  Válido até: 22/11/2026",
    "Cliente: Alencar",
    "Quant.  Unid.  Descrição  Unitário  Total",
    "01  un  Telhado 7,61 x 3,00m com instalação inclusa  9.539,00  9.539,00",
    "Subtotal  Desconto  Acréscimo  Total",
    "R$ 9.539,00  R$ 0,00  R$ 0,00  R$ 9.539,00",
    "ORÇAMENTO VÁLIDO POR 30 DIAS.",
    "*Todas as medidas deverão ser conferidas e estarão sujeitas à alteração. *",
  ].join("\n");
  assert.deepEqual(
    extrairItens(texto).map((i) => [i.descricao, i.quantidade, i.unidade, i.valor_unitario]),
    [["TELHADO 7,61 X 3,00M COM INSTALAÇÃO INCLUSA", 1, "UN", 9539]],
  );
  assert.equal(extrairFornecedor(texto), "NB METAIS E SERRALHERIA");
  assert.equal(extrairFornecedor("10 sacos de cimento\n20 m tubo"), null);
});

const fixture = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8");
const ler = (t: string) => extrairTotais(t, extrairItens(t));

test("print da Tito (OCR): coluna Desc. depois do total, código colado, frete só nos totais", () => {
  const t = fixture("ocr-tito.txt");
  const r = ler(t);
  assert.deepEqual(r.itens.map((i) => [i.descricao, i.quantidade, i.unidade, i.valor_unitario]), [
    ["CIMENTO VOTORAN AZUL 50 KG TODAS AS OBRAS", 20, "SC", 41.4],
    ["MISTURA AREIA BRITA O", 3, "M³", 209],
  ]);
  assert.deepEqual(r.totais, { frete: 5, desconto: 0 });
  assert.equal(extrairFornecedor(t), "TITO CASA E CONSTRUCAO");
});

test("print sem nome do fornecedor (OCR): linhas FR. viram frete", () => {
  const t = fixture("ocr-pedrisco.txt");
  const r = ler(t);
  assert.deepEqual(r.itens.map((i) => [i.descricao, i.quantidade, i.valor_unitario]), [
    ["AREIA GROSSA 1 METRO", 3, 175],
    ["BRITA Nº0 PEDRISCO 1 METRO", 2, 185],
    ["CIMENTO TODAS OBRAS VOTORAN 50KG", 20, 44.6],
  ]);
  assert.deepEqual(r.totais, { frete: 80, desconto: 0 });
  assert.equal(extrairFornecedor(t), null);
});

test("descontos: por item (coluna Desc.) e no total", () => {
  const porItem = ler(["ProdutoDescrição Un Qtd. Preco Total Desc.", "1 10CIMENTO CP II Não GERAL SC 10,000 40,00 400,00 20,00", "Total pedido", "380,00"].join("\n"));
  assert.equal(porItem.itens[0].valor_unitario, 40);
  assert.deepEqual(porItem.totais, { frete: 0, desconto: 20 });
  const noTotal = ler(["AREIA M3 2,00 100,00 200,00", "Valor Produtos: 200,00", "Valor Descontos: 15,00", "Valor Total: 185,00"].join("\n"));
  assert.deepEqual(noTotal.totais, { frete: 0, desconto: 15 });
  const calculado = ler(["AREIA M3 2,00 100,00 200,00", "Frete: 30,00", "Total geral 210,00"].join("\n"));
  assert.deepEqual(calculado.totais, { frete: 30, desconto: 20 });
});

test("prints lidos pelo navegador do celular (OCR come a vírgula da quantidade)", () => {
  const tito = ler(fixture("ocr-tito-navegador.txt"));
  assert.deepEqual(tito.itens.map((i) => [i.quantidade, i.unidade, i.valor_unitario]), [[20, "SC", 41.4], [3, "M³", 209]]);
  assert.deepEqual(tito.totais, { frete: 5, desconto: 0 });
  const outro = ler(fixture("ocr-pedrisco-navegador.txt"));
  assert.deepEqual(outro.itens.map((i) => [i.quantidade, i.unidade, i.valor_unitario]), [[3, "M²", 175], [2, "M", 185], [20, "SC", 44.6]]);
  assert.deepEqual(outro.totais, { frete: 80, desconto: 0 });
});
