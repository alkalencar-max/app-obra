import { test } from "node:test";
import assert from "node:assert/strict";
import { MODELO_PADRAO, resumoGrupos, acharEtapa, casarItens, lerPlanilhaEmpreiteiro, lerRateioTexto, ligarModelo, linhasExecucao, precosNaEap, rateioPadrao, somaRateio } from "../src/lib/empreiteiro.ts";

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
    { descricao: "CAIXA D'ÁGUA", unidade: "m²", quantidade: 12.47, construido: true, coeficiente: 0.75 },
    { descricao: "DRENO", unidade: "m", quantidade: 75, construido: false },
  ];
  const buf = await gerarPlanilhaEmpreiteiro({ empresa: "Teste", obra: "Obra", titulo: "MO", numero: 1, itens, incluso: "Alvenaria", naoIncluso: "Materiais", empreiteiro: { nome: "FJA", prazo: "11 MESES", condicao: null, validade: null, precos: [1392, 754, 90] } });
  const abas = (await ler(buf)) as unknown as { data: unknown[][] }[];
  const r = lerPlanilhaEmpreiteiro(abas[0].data as never);
  assert.equal(r.propostas[0].empreiteiro, "FJA");
  assert.deepEqual(r.itens.map((i) => [i.descricao, i.unidade, i.quantidade, i.construido, i.coeficiente, i.precos[0]]), [
    ["ÁREA CONSTRUÍDA – TÉRREO", "m²", 127.32, true, 1, 1392],
    ["CAIXA D'ÁGUA", "m²", 12.47, true, 0.75, 754],
    ["DRENO", "m", 75, false, null, 90],
  ]);
});

test("EAP fonte única: subitens ligados vão para o item da EAP, somando quando caem no mesmo item", () => {
  const itens = [
    { id: "a", descricao: "ÁREA CONSTRUÍDA TÉRREO", unidade: "m²", quantidade: 100, na_abertura: true },
    { id: "b", descricao: "COBERTURA", unidade: "m²", quantidade: 10, rateio: [{ etapa: "COBERTURA", pct: 100 }], orcamento_item_id: "eap-cob" },
    { id: "c", descricao: "DRENO", unidade: "m", quantidade: 5, rateio: [{ etapa: "MUROS E CALÇADAS", pct: 100 }] },
  ];
  const abertura = [
    { id: "s1", descricao: "Laje", peso: 60, etapa: "ESTRUTURA", item: "eap-est" },
    { id: "s2", descricao: "Blocos", peso: 20, etapa: "ESTRUTURA", item: "eap-est" },
    { id: "s3", descricao: "Alvenaria", peso: 20, etapa: "ALVENARIA", item: null },
  ];
  const preco = { a: 1000, b: 200, c: 50 } as Record<string, number>;
  const linhas = linhasExecucao(itens, (id) => preco[id], abertura);
  assert.deepEqual(linhas.map((l) => l.orcamentoItemId), ["eap-est", "eap-est", null, "eap-cob", null]);
  const eap = precosNaEap(linhas);
  assert.deepEqual(eap, [
    { orcamentoItemId: "eap-est", quantidade: 1, unidade: "vb", custo: 80000 },
    { orcamentoItemId: "eap-cob", quantidade: 10, unidade: "m²", custo: 200 },
  ]);
});

test("modelo de abertura liga pelo nome da etapa e do item; o que falta é criado", () => {
  const etapas = [{ id: "e1", nome: "ESTRUTURA" }, { id: "e2", nome: "FASE CINZA" }];
  const itens = [{ id: "i1", etapa_id: "e1", descricao: "Mão de obra empreiteiro" }];
  const r = ligarModelo(
    [
      { descricao: "Laje", peso: 10, etapa: "Estrutura", item: "MAO DE OBRA EMPREITEIRO" },
      { descricao: "Reboco", peso: 5, etapa: "FASE CINZA", item: "Mão de obra empreiteiro - reboco" },
      { descricao: "Piscina", peso: 5, etapa: "PISCINA", item: "Mão de obra" },
    ],
    etapas,
    itens,
  );
  assert.equal(r[0].sub.item, "i1");
  assert.equal(r[0].criar, null);
  assert.equal(r[1].sub.item, null);
  assert.equal(r[1].criar, "Mão de obra empreiteiro - reboco");
  assert.equal(r[1].etapaId, "e2");
  assert.equal(r[2].etapaId, null);
  assert.equal(r[2].criar, null);
  assert.equal(MODELO_PADRAO.length, 13);
});

test("Casa - Geral com área equivalente, demais elementos e R$/m² pela área equivalente (FJA na Dubai)", () => {
  const casa = [
    ["t", 127.32, 1, 1392], ["s", 97.67, 1, 1392], ["cx", 12.47, 0.75, 754], ["cob", 128.68, 0, 255.2], ["pd", 31.04, 0.75, 522],
    ["mq", 30.91, 0.25, 522], ["bei", 48.71, 0.25, 406], ["pil", 1.84, 0.25, 1392], ["pis", 20.06, 1, 2088],
  ] as const;
  const demais = [["cont", 238.05, 640], ["calc", 75.47, 208.8], ["dreno", 75, 208.8], ["muros", 97.2, 324.8]] as const;
  const itens = [
    ...casa.map(([id, q, c]) => ({ id, quantidade: q, coeficiente: c, construido: true })),
    ...demais.map(([id, q]) => ({ id, quantidade: q, construido: false })),
  ];
  const preco = Object.fromEntries([...casa.map((x) => [x[0], x[3]]), ...demais.map((x) => [x[0], x[2]])]) as Record<string, number>;
  const r = resumoGrupos(itens, (id) => preco[id]);
  assert.equal(Math.round(r.areaBruta * 100) / 100, 498.7);
  assert.equal(Math.round(r.areaEq * 100) / 100, 298.05);
  assert.equal(r.totalCasa, 451988.32);
  assert.equal(r.totalDemais, 215340.7);
  assert.equal(r.total, 667329.02);
  assert.equal(Math.round(r.m2Total! * 100) / 100, 2239.0);
});
