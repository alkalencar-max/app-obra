import { test } from "node:test";
import assert from "node:assert/strict";
import { acharLinhaNoTexto, formatarLinha, lerBoleto, mod10, vencimentoDoFator } from "../src/lib/boleto.ts";
import { conciliar, lerOfx } from "../src/lib/extrato-ofx.ts";

// Monta uma linha digitável válida a partir do código de barras, para não depender de boleto real.
function codigoBancario(banco: string, fator: number, centavos: number, livre: string) {
  const semDv = banco + "9" + String(fator).padStart(4, "0") + String(centavos).padStart(10, "0") + livre;
  let soma = 0;
  let peso = 2;
  for (let i = semDv.length - 1; i >= 0; i--) {
    soma += Number(semDv[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  let dv = 11 - (soma % 11);
  if (dv === 0 || dv === 10 || dv === 11) dv = 1;
  return semDv.slice(0, 4) + dv + semDv.slice(4);
}

test("mod10 dos campos da linha", () => {
  assert.equal(mod10("001905009"), 5);
});

test("fator de vencimento no ciclo novo (a partir de 22/02/2025)", () => {
  assert.equal(vencimentoDoFator(1000, "2025-03-01"), "2025-02-22");
  assert.equal(vencimentoDoFator(9999, "2025-02-01"), "2025-02-21");
  assert.equal(vencimentoDoFator(1682, "2026-12-15"), "2027-01-05");
});

test("lê valor e vencimento da linha digitável e do código de barras", () => {
  const codigo = codigoBancario("341", 1682, 1234567, "1234567890123456789012345");
  const pelaBarra = lerBoleto(codigo, "2026-12-15");
  assert.ok(pelaBarra.ok);
  if (!pelaBarra.ok) return;
  assert.equal(pelaBarra.boleto.valor, 12345.67);
  assert.equal(pelaBarra.boleto.vencimento, "2027-01-05");
  assert.equal(pelaBarra.boleto.banco, "341");

  const linha = formatarLinha(pelaBarra.boleto.linha);
  const pelaLinha = lerBoleto(linha, "2026-12-15");
  assert.ok(pelaLinha.ok);
  if (pelaLinha.ok) assert.equal(pelaLinha.boleto.codigoBarras, codigo);

  // Um dígito trocado é recusado.
  const errada = pelaBarra.boleto.linha.slice(0, 40) + ((Number(pelaBarra.boleto.linha[40]) + 1) % 10) + pelaBarra.boleto.linha.slice(41);
  assert.equal(lerBoleto(errada, "2026-12-15").ok, false);
  assert.equal(lerBoleto("123", "2026-12-15").ok, false);

  assert.equal(acharLinhaNoTexto(`Recibo do pagador\nLinha: ${linha}\nVencimento`, "2026-12-15")?.valor, 12345.67);
});

test("conta de consumo (48 dígitos) traz o valor", () => {
  const blocos = ["8", "2", "6"].join("") + "0" + "00000015000" + "12345678901234567890123456789";
  // Calcula o DV geral (identificador 6 = módulo 10) e os DVs dos blocos.
  const semDv = blocos.slice(0, 3) + blocos.slice(4);
  const codigo = blocos.slice(0, 3) + mod10(semDv) + blocos.slice(4);
  const r = lerBoleto(codigo, "2026-12-15");
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.boleto.valor, 150);
  assert.equal(r.boleto.linha.length, 48);
  const pelaLinha = lerBoleto(r.boleto.linha, "2026-12-15");
  assert.ok(pelaLinha.ok && pelaLinha.boleto.codigoBarras === codigo);
});

test("lê o OFX e baixa só os débitos com mesmo valor perto do vencimento", () => {
  const ofx = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270105120000[-3:BRT]<TRNAMT>-12345.67<FITID>A1<MEMO>PAGTO BOLETO
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270106<TRNAMT>-500,00<FITID>A2<NAME>PAG BOLETO</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20270106<TRNAMT>500.00<FITID>A3</STMTTRN>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20270301<TRNAMT>-80.00<FITID>A4</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  const mov = lerOfx(ofx);
  assert.equal(mov.length, 4);
  assert.deepEqual(mov[1], { id: "A2", data: "2027-01-06", valor: -500, descricao: "PAG BOLETO" });

  const baixas = conciliar(
    [
      { id: "c1", valor: 12345.67, vencimento: "2027-01-05" },
      { id: "c2", valor: 500, vencimento: "2027-01-04" }, // debitado 2 dias depois (fim de semana)
      { id: "c3", valor: 500, vencimento: "2027-01-05" }, // mesmo valor, mas o débito já foi usado
      { id: "c4", valor: 80, vencimento: "2027-01-10" }, // débito longe demais do vencimento
    ],
    mov,
  );
  assert.deepEqual(baixas.map((b) => [b.contaId, b.movimento.id]).sort(), [["c1", "A1"], ["c2", "A2"]]);
});

test("BM sequencial a partir do mês do BM01 da obra, sem ligar ao número do mês", async () => {
  const { bmDaData } = await import("../src/lib/formato.ts");
  assert.equal(bmDaData("2026-02-24", "2026-02-01"), 1);
  assert.equal(bmDaData("2026-03-10", "2026-02-01"), 2);
  assert.equal(bmDaData("2026-12-15", "2026-02-01"), 11);
  assert.equal(bmDaData("2027-01-05", "2026-02-01"), 12);
  assert.equal(bmDaData("2025-10-01", "2026-02-01"), 1); // antes do BM01 entra no BM01
  assert.equal(bmDaData("2026-12-15", null), 1);
});
