import { test } from "node:test";
import assert from "node:assert/strict";
import { acharEtapa, casarItens, lerPlanilhaEmpreiteiro, lerRateioTexto, rateioPadrao, somaRateio } from "../src/lib/empreiteiro.ts";

// Aba "Empreiteiro" preenchida por um empreiteiro (como a da FJA).
const planilhaEmpreiteiro = [
  [null, "MARTINS ENGENHARIA"],
  [null, "Obra: Residência unifamiliar – Condomínio Colinas – Camboriú/SC"],
  [null, "Empreiteiro / empresa", "FJA CONSTRUÇÕES LTDA"],
  [null, "Prazo de execução", "11 MESES"],
  [null, "Condições de pagamento", "ENTRADA DE 12%"],
  [null, "Item", "Quantidade", "Valor unitário (R$)", "Total (R$)", "Observações do empreiteiro"],
  [null, "Área construída – Térreo", 127.32, 1392, 177229.44],
  [null, "Área construída – Pavimento superior", 97.67, 1392, 135956.64],
  [null, "ÁREA CONSTRUÍDA TOTAL (térreo + superior)", 224.99, null, 313186.08],
  [null, "Contenções / muros de divisa", 238.05, 480, 114264, "conforme projeto"],
  [null, "Dreno - tubo perfurado, brita, bidin e reaterro (m)", 75, 90, 6750],
  [null, "VALOR TOTAL DA PROPOSTA", null, null, 434200.08],
  [],
  [null, "Incluir na proposta"],
  [null, "•  Alvenaria"],
  [null, "•  Contrapiso rodado in loco"],
  [],
  [null, "Não incluso na proposta"],
  [null, "•  Compra de materiais"],
];

test("lê a planilha de um empreiteiro", () => {
  const r = lerPlanilhaEmpreiteiro(planilhaEmpreiteiro);
  assert.deepEqual(r.avisos, []);
  assert.equal(r.propostas[0].empreiteiro, "FJA CONSTRUÇÕES LTDA");
  assert.equal(r.propostas[0].prazo, "11 MESES");
  assert.equal(r.itens.length, 4);
  assert.deepEqual(r.itens.map((i) => i.construido), [true, true, false, false]);
  assert.equal(r.itens[3].unidade, "m");
  assert.equal(r.itens[3].descricao, "Dreno - tubo perfurado, brita, bidin e reaterro");
  assert.deepEqual(r.itens[2].precos, [480]);
  assert.deepEqual(r.itens[2].obs, ["conforme projeto"]);
  assert.equal(r.incluso, "Alvenaria\nContrapiso rodado in loco");
  assert.equal(r.naoIncluso, "Compra de materiais");
});

test("lê o mapa de cotações com vários empreiteiros", () => {
  const mapa = [
    [null, "Obra: Colinas"],
    [null, "Cotação", null, "Cotação 1", null, "Cotação 2", null, "Cotação 3", null, "Menor valor"],
    [null, "Item", "Quantidade", "FJA", null, "HAYKE", null, "Empreiteiro 3", null, "Menor valor"],
    [null, null, null, "Unitário (R$)", "Total (R$)", "Unitário (R$)", "Total (R$)"],
    [null, "Área construída – térreo", 100, 1392, 139200, 1450, 145000],
    [null, "Subtotal construído", 100, null, 139200],
    [null, "Dreno (m)", 75, 90, 6750],
    [null, "VALOR TOTAL DA PROPOSTA (R$)", null, null, 145950],
    [null, "Prazo de execução", null, "11 meses", null, "12 meses"],
  ];
  const r = lerPlanilhaEmpreiteiro(mapa);
  assert.deepEqual(r.propostas.map((p) => p.empreiteiro), ["FJA", "HAYKE"]);
  assert.deepEqual(r.propostas.map((p) => p.prazo), ["11 meses", "12 meses"]);
  assert.deepEqual(r.itens.map((i) => i.precos), [[1392, 1450], [90, null]]);
  assert.deepEqual(r.itens.map((i) => i.construido), [true, false]);
});

test("rateio por etapa", () => {
  assert.equal(somaRateio(rateioPadrao("Área construída – térreo")), 100);
  assert.deepEqual(rateioPadrao("Cobertura (telhado)"), [{ etapa: "COBERTURA", pct: 100 }]);
  assert.deepEqual(rateioPadrao("Beirais da cobertura"), [{ etapa: "ESTRUTURA", pct: 100 }]);
  assert.deepEqual(lerRateioTexto("estrutura 54; Fase cinza 46,5"), [{ etapa: "ESTRUTURA", pct: 54 }, { etapa: "FASE CINZA", pct: 46.5 }]);
  const etapas = [{ nome: "ESTRUTURAL" }, { nome: "INSTALAÇÕES ELÉTRICAS" }];
  assert.equal(acharEtapa("ESTRUTURA", etapas)?.nome, "ESTRUTURAL");
  assert.equal(acharEtapa("instalacoes eletricas", etapas)?.nome, "INSTALAÇÕES ELÉTRICAS");
  assert.equal(acharEtapa("COBERTURA", etapas), undefined);
  assert.equal(acharEtapa("SERVIÇOS INICIAIS E PROJETOS", [{ nome: "SERVIÇOS INICIAS" }])?.nome, "SERVIÇOS INICIAS");
  assert.equal(acharEtapa("INSTALAÇÕES HIDROSSANITÁRIAS", etapas), undefined);
});

test("casa itens pela descrição ou pela posição", () => {
  const existentes = [{ id: "a", descricao: "ÁREA TÉRREO" }, { id: "b", descricao: "DRENO" }];
  assert.deepEqual(casarItens([{ descricao: "Área térreo (inclui garagem)" }, { descricao: "dreno" }], existentes), ["a", "b"]);
  assert.deepEqual(casarItens([{ descricao: "outro" }], existentes), [null]);
});

test("a planilha gerada para o empreiteiro volta lida com os mesmos itens e preços", async () => {
  const { gerarPlanilhaEmpreiteiro } = await import("../src/lib/planilha-empreiteiro.ts");
  const { default: ler } = await import("read-excel-file/node");
  const itens = [
    { descricao: "ÁREA CONSTRUÍDA – TÉRREO", unidade: "m²", quantidade: 127.32, construido: true },
    { descricao: "DRENO", unidade: "m", quantidade: 75, construido: false },
  ];
  const buf = await gerarPlanilhaEmpreiteiro({ empresa: "Teste", obra: "Obra", titulo: "MO", numero: 1, itens, incluso: "Alvenaria", naoIncluso: "Materiais", empreiteiro: { nome: "FJA", prazo: "11 MESES", condicao: null, validade: null, precos: [1392, 90] } });
  const abas = (await ler(buf)) as unknown as { data: unknown[][] }[];
  const r = lerPlanilhaEmpreiteiro(abas[0].data as never);
  assert.equal(r.propostas[0].empreiteiro, "FJA");
  assert.deepEqual(r.itens.map((i) => [i.descricao, i.unidade, i.quantidade, i.construido, i.precos[0]]), [
    ["ÁREA CONSTRUÍDA – TÉRREO", "m²", 127.32, true, 1392],
    ["DRENO", "m", 75, false, 90],
  ]);
});
