import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoBasico, faltaBasico } from "../src/lib/cotacao-basico.ts";

test("faltaBasico aponta condição e prazo vazios", () => {
  assert.deepEqual(faltaBasico({ condicao: " ", prazo: null }), ["condição de pagamento", "prazo de entrega"]);
  assert.deepEqual(faltaBasico({ condicao: "30/60", prazo: "" }, true), ["prazo de execução"]);
  assert.deepEqual(faltaBasico({ condicao: "PIX", prazo: "5 DIAS" }), []);
});

test("avisoBasico lista só quem tem pendência", () => {
  assert.equal(avisoBasico([{ fornecedor: "A", condicao: "PIX", prazo: "1" }]), "");
  assert.equal(avisoBasico([{ fornecedor: "A", condicao: "", prazo: "1" }, { fornecedor: "B", condicao: "X", prazo: "" }]), "Preencha antes de salvar. Falta A: condição de pagamento; B: prazo de entrega.");
});
