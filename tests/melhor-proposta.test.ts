import { test } from "node:test";
import assert from "node:assert/strict";
import { melhorProposta, propostaEscolhida } from "../src/lib/melhor-proposta.ts";

test("melhor preço: menor total entre os que cotaram tudo, ignorando incompleto mais barato", () => {
  assert.equal(
    melhorProposta([
      { id: "a", total: 1000, completo: true },
      { id: "b", total: 500, completo: false },
      { id: "c", total: 900, completo: true },
    ]),
    "c",
  );
});

test("ninguém completo: menor total entre os que têm preço; sem preço nenhum: null", () => {
  assert.equal(melhorProposta([{ id: "a", total: 800, completo: false }, { id: "b", total: 0, completo: true }, { id: "c", total: 700, completo: false }]), "c");
  assert.equal(melhorProposta([{ id: "a", total: 0, completo: false }]), null);
});

test("empate: fica só o primeiro", () => {
  assert.equal(melhorProposta([{ id: "a", total: 100, completo: true }, { id: "b", total: 100, completo: true }]), "a");
});

test("escolha manual vale enquanto o fornecedor estiver na cotação", () => {
  const t = [{ id: "a", total: 100, completo: true }, { id: "b", total: 200, completo: true }];
  assert.deepEqual(propostaEscolhida(t, "b"), { id: "b", manual: true });
  assert.deepEqual(propostaEscolhida(t, "x"), { id: "a", manual: false });
  assert.deepEqual(propostaEscolhida(t, null), { id: "a", manual: false });
});
