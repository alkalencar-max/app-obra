import { test } from "node:test";
import assert from "node:assert/strict";
import { curvaAbc } from "../src/app/(app)/obras/[id]/curva-abc/calculo.ts";

test("curva ABC ordena pelo valor e classifica como a planilha (A até 80%, B até 95%)", () => {
  const r = curvaAbc([
    { nome: "pequena", valor: 5 },
    { nome: "zerada", valor: 0 },
    { nome: "grande", valor: 70 },
    { nome: "media", valor: 10 },
    { nome: "outra", valor: 15 },
  ]);
  assert.deepEqual(r.map((l) => l.nome), ["grande", "outra", "media", "pequena"]);
  assert.deepEqual(r.map((l) => l.classe), ["A", "B", "B", "C"]);
  assert.equal(r.at(-1)?.acumulado, 1);
});

test("o maior item é sempre A, mesmo passando de 80% sozinho", () => {
  assert.equal(curvaAbc([{ nome: "x", valor: 90 }, { nome: "y", valor: 10 }])[0].classe, "A");
});
