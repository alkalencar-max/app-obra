import { test } from "node:test";
import assert from "node:assert/strict";
import { extrairItens, itemParecido } from "../src/lib/extrair-itens.ts";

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
