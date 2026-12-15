// Leitura da linha digitável (ou do código de barras) de um boleto, sem depender de banco nenhum.
// Boleto bancário: 47 dígitos (linha) ou 44 (código de barras), com valor e vencimento dentro do código.
// Conta de consumo e tributo (começa com 8): 48 dígitos (linha) ou 44, só com o valor.

export type Boleto = {
  tipo: "bancario" | "arrecadacao";
  codigoBarras: string; // 44 dígitos
  linha: string; // linha digitável, só os dígitos
  valor: number | null;
  vencimento: string | null; // aaaa-mm-dd
  banco: string | null; // código do banco (3 dígitos) no boleto bancário
};

export type LeituraBoleto = { ok: true; boleto: Boleto } | { ok: false; erro: string };

const so = (s: string) => s.replace(/\D/g, "");

export function mod10(numero: string) {
  let soma = 0;
  let peso = 2;
  for (let i = numero.length - 1; i >= 0; i--) {
    const p = Number(numero[i]) * peso;
    soma += p > 9 ? Math.floor(p / 10) + (p % 10) : p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

function mod11Bancario(numero: string) {
  let soma = 0;
  let peso = 2;
  for (let i = numero.length - 1; i >= 0; i--) {
    soma += Number(numero[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const dv = 11 - (soma % 11);
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}

function mod11Arrecadacao(numero: string) {
  let soma = 0;
  let peso = 2;
  for (let i = numero.length - 1; i >= 0; i--) {
    soma += Number(numero[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto === 0 || resto === 1 ? 0 : 11 - resto;
}

const diaUtc = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const somaDias = (iso: string, dias: number) => new Date(diaUtc(iso) + dias * 86400000).toISOString().slice(0, 10);

// Fator de vencimento: dias desde 07/10/1997. Chegou a 9999 em 21/02/2025 e recomeçou em 1000
// no dia 22/02/2025. Como o mesmo fator serve para dois ciclos, fica a data mais perto de hoje.
export function vencimentoDoFator(fator: number, referencia: string) {
  if (!(fator >= 1000)) return null;
  const candidatas = [somaDias("1997-10-07", fator), somaDias("2025-02-22", fator - 1000), somaDias("2025-02-22", fator - 1000 + 9000)];
  const ref = diaUtc(referencia);
  return candidatas.reduce((a, b) => (Math.abs(diaUtc(b) - ref) < Math.abs(diaUtc(a) - ref) ? b : a));
}

function lerBancario(codigo: string, linha: string, referencia: string): LeituraBoleto {
  if (mod11Bancario(codigo.slice(0, 4) + codigo.slice(5)) !== Number(codigo[4]))
    return { ok: false, erro: "O dígito verificador do boleto não confere. Confira se a linha foi copiada inteira." };
  const centavos = Number(codigo.slice(9, 19));
  return {
    ok: true,
    boleto: {
      tipo: "bancario",
      codigoBarras: codigo,
      linha,
      valor: centavos > 0 ? centavos / 100 : null,
      vencimento: vencimentoDoFator(Number(codigo.slice(5, 9)), referencia),
      banco: codigo.slice(0, 3),
    },
  };
}

function linhaDoCodigoBancario(c: string) {
  const campo = (s: string) => s + mod10(s);
  return campo(c.slice(0, 4) + c.slice(19, 24)) + campo(c.slice(24, 34)) + campo(c.slice(34, 44)) + c[4] + c.slice(5, 19);
}

function lerArrecadacao(codigo: string, linha: string): LeituraBoleto {
  const ident = codigo[2];
  const dvDe = ident === "6" || ident === "7" ? mod10 : ident === "8" || ident === "9" ? mod11Arrecadacao : null;
  if (!dvDe) return { ok: false, erro: "Código de conta de consumo inválido." };
  if (dvDe(codigo.slice(0, 3) + codigo.slice(4)) !== Number(codigo[3]))
    return { ok: false, erro: "O dígito verificador da conta não confere. Confira se a linha foi copiada inteira." };
  // Com identificador 6 ou 8 o campo é o valor em reais; com 7 ou 9 é uma referência.
  const centavos = ident === "6" || ident === "8" ? Number(codigo.slice(4, 15)) : 0;
  return { ok: true, boleto: { tipo: "arrecadacao", codigoBarras: codigo, linha, valor: centavos > 0 ? centavos / 100 : null, vencimento: null, banco: null } };
}

// Aceita a linha digitável com pontos e espaços, ou o código de barras lido por leitor.
export function lerBoleto(texto: string, referencia: string): LeituraBoleto {
  const d = so(texto);
  if (d.length === 47) {
    const campos = [d.slice(0, 9), d.slice(10, 20), d.slice(21, 31)];
    const dvs = [d[9], d[20], d[31]].map(Number);
    if (campos.some((c, i) => mod10(c) !== dvs[i]))
      return { ok: false, erro: "Algum dígito da linha digitável está errado. Confira se foi copiada inteira." };
    const codigo = d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31);
    return lerBancario(codigo, d, referencia);
  }
  if (d.length === 48 && d[0] === "8") {
    const blocos = [0, 1, 2, 3].map((i) => d.slice(i * 12, i * 12 + 11));
    return lerArrecadacao(blocos.join(""), d);
  }
  if (d.length === 44) {
    if (d[0] === "8") {
      const blocos = [0, 1, 2, 3].map((i) => d.slice(i * 11, i * 11 + 11));
      const dvDe = d[2] === "6" || d[2] === "7" ? mod10 : mod11Arrecadacao;
      return lerArrecadacao(d, blocos.map((b) => b + dvDe(b)).join(""));
    }
    return lerBancario(d, linhaDoCodigoBancario(d), referencia);
  }
  return { ok: false, erro: `A linha digitável tem 47 números (48 em conta de luz, água e tributo). Esta tem ${d.length}.` };
}

// Linha digitável com os pontos e espaços de costume, para ler e copiar.
export function formatarLinha(linha: string) {
  const d = so(linha);
  if (d.length === 47)
    return `${d.slice(0, 5)}.${d.slice(5, 10)} ${d.slice(10, 15)}.${d.slice(15, 21)} ${d.slice(21, 26)}.${d.slice(26, 32)} ${d[32]} ${d.slice(33)}`;
  if (d.length === 48) return [0, 1, 2, 3].map((i) => `${d.slice(i * 12, i * 12 + 11)}-${d[i * 12 + 11]}`).join(" ");
  return d;
}

// Acha uma linha digitável no texto de um PDF de boleto (a primeira que for válida).
export function acharLinhaNoTexto(texto: string, referencia: string): Boleto | null {
  const candidatos = texto.match(/\d[\d.\s-]{42,70}\d/g) ?? [];
  for (const c of candidatos) {
    const r = lerBoleto(c, referencia);
    if (r.ok) return r.boleto;
  }
  return null;
}
