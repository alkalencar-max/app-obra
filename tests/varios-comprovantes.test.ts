import { test } from "node:test";
import assert from "node:assert/strict";
import { extrairVariosComprovantes, separarComprovantes } from "../src/lib/extrair-comprovante.ts";

const pix = (nome: string, valor: string, data: string) =>
  ["Comprovante de pagamento Pix", `Data do pagamento ${data}`, `Valor R$ ${valor}`, "Para", nome, "CPF ***.123.456-**", "Comprovante gerado pelo app"].join("\n");

test("um comprovante por página: lê todas as páginas", () => {
  const r = extrairVariosComprovantes([pix("JOAO DA SILVA", "1.200,00", "01/12/2026"), pix("AREIAL SANTOS LTDA", "350,50", "02/12/2026"), pix("MARIA SOUZA", "80,00", "03/12/2026")]);
  assert.equal(r.length, 3);
  assert.deepEqual(r.map((c) => c.valor), [1200, 350.5, 80]);
  assert.deepEqual(r.map((c) => c.favorecido), ["JOAO DA SILVA", "AREIAL SANTOS LTDA", "MARIA SOUZA"]);
  assert.equal(r[2].data, "2026-12-03");
});

test("vários comprovantes na mesma página", () => {
  const pagina = [pix("JOAO DA SILVA", "100,00", "01/12/2026"), pix("PEDRO LIMA", "200,00", "01/12/2026"), pix("ANA COSTA", "300,00", "02/12/2026")].join("\n");
  const r = extrairVariosComprovantes([pagina]);
  assert.deepEqual(r.map((c) => c.valor), [100, 200, 300]);
  assert.deepEqual(r.map((c) => c.favorecido), ["JOAO DA SILVA", "PEDRO LIMA", "ANA COSTA"]);
});

test("comprovante que continua na página seguinte conta uma vez", () => {
  const r = separarComprovantes([pix("JOAO DA SILVA", "100,00", "01/12/2026"), "Autenticação\nABC123DEF456", pix("PEDRO LIMA", "200,00", "02/12/2026")]);
  assert.equal(r.length, 2);
  assert.match(r[0], /ABC123DEF456/);
});

test("comprovante único continua igual", () => {
  const r = extrairVariosComprovantes([pix("JOAO DA SILVA", "1.234,56", "05/12/2026")]);
  assert.equal(r.length, 1);
  assert.equal(r[0].valor, 1234.56);
});
