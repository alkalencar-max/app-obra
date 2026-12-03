// Monta a lista de itens de uma cotação a partir de texto: lista de materiais do WhatsApp,
// cotação de fornecedor em PDF ou o texto lido por OCR de um print. Não usa internet nem IA.
import { classificar, type TipoItem } from "./orcamento.ts";

export type ItemLido = {
  descricao: string;
  quantidade: number | null;
  unidade: string | null;
  // Preço unitário, quando a lista é uma cotação de fornecedor com preços.
  valor_unitario: number | null;
  tipo: TipoItem;
};

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "");

// Como a unidade aparece escrita → como fica na cotação.
const UNIDADES: Record<string, string> = {
  un: "UN", und: "UN", unid: "UN", unidade: "UN", unidades: "UN", u: "UN",
  pc: "PC", pca: "PC", pcs: "PC", peca: "PC", pecas: "PC",
  sc: "SC", sco: "SC", saco: "SC", sacos: "SC",
  m: "M", mt: "M", mts: "M", metro: "M", metros: "M", ml: "M",
  m2: "M²", "m²": "M²", mq: "M²",
  m3: "M³", "m³": "M³",
  kg: "KG", kgs: "KG", quilo: "KG", quilos: "KG",
  t: "T", ton: "T", tonelada: "T", toneladas: "T",
  l: "L", lt: "L", lts: "L", litro: "L", litros: "L",
  cx: "CX", caixa: "CX", caixas: "CX",
  rl: "RL", rolo: "RL", rolos: "RL",
  br: "BR", barra: "BR", barras: "BR", vara: "BR", varas: "BR",
  vb: "VB", verba: "VB",
  gl: "GL", galao: "GL", galoes: "GL",
  lata: "LT", latas: "LT",
  pct: "PCT", pacote: "PCT", pacotes: "PCT",
  mil: "MIL", milheiro: "MIL", milheiros: "MIL",
  cj: "CJ", conj: "CJ", conjunto: "CJ", conjuntos: "CJ",
  par: "PAR", pares: "PAR",
  jg: "JG", jogo: "JG", jogos: "JG",
  fd: "FD", fardo: "FD", fardos: "FD",
  h: "H", hr: "H", hrs: "H", hora: "H", horas: "H",
  dia: "DIA", dias: "DIA", diaria: "DIA", diarias: "DIA",
  mes: "MES", meses: "MES",
  viagem: "VIAGEM", viagens: "VIAGEM",
  cento: "CENTO",
};
const ALT_UNIDADE = Object.keys(UNIDADES)
  .sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  .join("|");

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const DINHEIRO = String.raw`(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2,4}|R\$\s*\d+(?:[.,]\d{1,2})?`;

// Linhas que não são item: cabeçalho, rodapé, totais, contato.
const NAO_ITEM =
  /^(total|subtotal|sub-total|frete|desconto|valor total|forma de pagamento|condic|pagamento|prazo|validade|vendedor|cliente|cnpj|cpf|ie\b|inscri|telefone|tel\b|fone|whats|e-?mail|endereco|rua\b|av\.?\b|bairro|cep\b|cidade|data\b|emissao|orcamento|pedido n|cotacao n|obs|observ|item\s+descri|descri[cç]ao|cod\b|codigo|qtd|quant|pagina|assinatura|atenciosamente|bom dia|boa tarde|boa noite|ola\b|oi\b|segue|obrigad)/;

function numeroBr(s: string): number | null {
  let t = s.replace(/R\$|\s/gi, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const unidade = (u: string) => UNIDADES[semAcento(u.toLowerCase()).replace(/\.$/, "")] ?? null;

// Tira o começo de mensagem do WhatsApp ("[10:32, 02/12/2026] Fulano: ", "02/12/2026 10:32 - Fulano: ").
function semCabecalhoWhats(l: string) {
  return l
    .replace(/^\[\d{1,2}[:h]\d{2}(?::\d{2})?,?\s*\d{1,2}\/\d{1,2}\/\d{2,4}\]\s*[^:]{1,40}:\s*/, "")
    .replace(/^\d{1,2}\/\d{1,2}\/\d{2,4},?\s*\d{1,2}:\d{2}\s*-\s*[^:]{1,40}:\s*/, "")
    .replace(/^\d{1,2}:\d{2}\s*/, "");
}

function limparDescricao(d: string) {
  return d
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–•*·:;,.)]+|[\s\-–•*·:;,(]+$/g, "")
    .replace(/^(de|do|da|dos|das)\s+/i, "")
    .trim()
    .toUpperCase();
}

export function lerLinhaItem(linhaOriginal: string): ItemLido | null {
  let l = semCabecalhoWhats(linhaOriginal.trim());
  // Marcadores de lista: "- ", "• ", "* ", "1) ", "1. ", "1- ".
  l = l.replace(/^[-–•*·]+\s*/, "");
  const marcador = l.match(/^(\d{1,3})\s*[).\-–]\s+(?=\D)/);
  if (marcador) {
    l = l.slice(marcador[0].length);
  }
  const baixo = semAcento(l.toLowerCase());
  if (!/[a-z]{3}/i.test(semAcento(l)) || NAO_ITEM.test(baixo)) return null;

  let quantidade: number | null = null;
  let un: string | null = null;
  let valor_unitario: number | null = null;
  const fixa = (q: string, u: string | null) => {
    quantidade = numeroBr(q);
    un = u ? unidade(u) : null;
  };

  const tabela = lerFimDeTabela(l);
  if (tabela) {
    // Linha de tabela de fornecedor: "COD DESCRIÇÃO UN QTD UNIT TOTAL" (em qualquer ordem de un/qtd).
    ({ quantidade, unidade: un, valor_unitario } = tabela);
    l = tabela.resto;
    // "Quant. Unid. Descrição Unitário Total": quantidade e unidade no começo da linha ("01 un Telhado ...").
    const ini = l.match(new RegExp(`^(${NUM})\\s+(${ALT_UNIDADE})\\.?\\s+(?=\\D)`, "i"));
    const q = ini ? numeroBr(ini[1]) : null;
    // Vale quando a quantidade do fim não fechou a conta (qtd × unitário = total).
    if (ini && q != null && q > 0 && !tabela.conferida) {
      quantidade = q;
      un = unidade(ini[2]);
      l = l.slice(ini[0].length);
    } else {
      // O número/código no começo é só o nº do item ou o código do produto.
      l = l.replace(/^[\d.\-/]{1,15}\s+(?=\D)/, "");
    }
  } else {
    // Valor em dinheiro no fim da linha (R$): preço unitário.
    const mp = l.match(new RegExp(`\\s(${DINHEIRO})\\s*$`, "i"));
    if (mp && (/R\$/i.test(mp[1]) || /,\d{2}$/.test(mp[1]))) {
      valor_unitario = numeroBr(mp[1]);
      l = l.slice(0, mp.index).trimEnd();
    }

    // Lista simples: "... SC 10" ou "... 10 SC" no fim.
    let m = l.match(new RegExp(`\\s(${ALT_UNIDADE})\\.?\\s+(${NUM})$`, "i"));
    if (m) {
      fixa(m[2], m[1]);
      l = l.slice(0, m.index);
    } else if ((m = l.match(new RegExp(`\\s(${NUM})\\s*(${ALT_UNIDADE})\\.?$`, "i")))) {
      fixa(m[1], m[2]);
      l = l.slice(0, m.index);
    } else if ((m = l.match(/\s[-–x:]\s*(\d+(?:[.,]\d+)?)$/i))) {
      // "Cimento 50kg - 10" / "Cimento x 10"
      fixa(m[1], null);
      l = l.slice(0, m.index);
    }
    if (quantidade != null) {
      // Quantidade no fim da linha: o número no começo é só o nº do item ou código.
      l = l.replace(/^[\d.\-/]{1,15}\s+(?=\D)/, "");
    } else if ((m = l.match(new RegExp(`^(${NUM})\\s*(?:x\\s*)?(?:(${ALT_UNIDADE})\\.?\\s+)?(?=[a-zà-ú])`, "i")))) {
      // Começo da linha: "10 sacos de cimento", "20m de tubo", "5x luva".
      fixa(m[1], m[2] ?? null);
      l = l.slice(m[0].length);
    } else if (valor_unitario != null) {
      l = l.replace(/^[\d.\-/]{1,15}\s+(?=\D)/, "");
    }
  }

  const descricao = limparDescricao(l);
  if (descricao.replace(/[^A-ZÀ-Ú]/g, "").length < 3) return null;

  return { descricao, quantidade, unidade: un, valor_unitario, tipo: classificar(descricao) };
}

const ehNumero = (t: string) => /^(R\$)?\d[\d.]*(,\d+)?$/i.test(t) || /^(R\$)?\d+\.\d{1,4}$/i.test(t);
const perto = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.05, Math.abs(b) * 0.01);

// Fim de linha de tabela de cotação: números (qtd, unitário, total, às vezes desconto/IPI) e a unidade.
// Só vale com 2 ou mais números no fim; devolve null se não parecer tabela.
function lerFimDeTabela(linha: string) {
  const tokens = linha.split(/\s+/);
  let i = tokens.length;
  const nums: { v: number; dinheiro: boolean }[] = [];
  let un: string | null = null;
  const descontos: number[] = [0];
  while (i > 0) {
    const t = tokens[i - 1];
    if (/^R\$$/i.test(t) || t === "%") { i--; continue; }
    if (/%$/.test(t) || (tokens[i] === "%" && ehNumero(t))) {
      // Desconto/IPI em %: não é qtd nem preço.
      const p = numeroBr(t.replace(/%$/, ""));
      if (p != null) descontos.push(p);
      i--;
      continue;
    }
    if (ehNumero(t)) {
      const v = numeroBr(t);
      if (v == null) break;
      nums.unshift({ v, dinheiro: /,\d{2}$/.test(t) || /^R\$/i.test(t) });
      i--;
      continue;
    }
    const u = unidade(t);
    if (u && !un && nums.length) { un = u; i--; continue; }
    break;
  }
  if (nums.length < 2) return null;
  const resto = tokens.slice(0, i).join(" ");
  const v = nums.map((n) => n.v);

  // Procura qtd × unitário = total entre os números do fim (o total é sempre o último).
  const total = v[v.length - 1];
  for (let a = 0; a < v.length - 1; a++) {
    for (let b = a + 1; b < v.length - 1; b++) {
      if (v[a] > 0 && v[b] > 0 && descontos.some((d) => perto(v[a] * v[b] * (1 - d / 100), total) || perto(v[a] * v[b] * (1 + d / 100), total))) {
        // O unitário costuma vir depois da quantidade.
        return { resto, quantidade: v[a], unidade: un, valor_unitario: v[b], conferida: true };
      }
    }
  }
  if (v.length === 2) {
    if (!nums.some((n) => n.dinheiro)) return null;
    // "UN 10 32,90" (qtd e preço) ou "32,90 329,00" (unitário e total).
    if (!nums[0].dinheiro || un) return { resto, quantidade: v[0], unidade: un, valor_unitario: v[1], conferida: false };
    return { resto, quantidade: v[0] > 0 ? Math.round((v[1] / v[0]) * 10000) / 10000 : null, unidade: un, valor_unitario: v[0], conferida: false };
  }
  // Sem conta que feche: qtd, unitário, total nas três últimas posições.
  return { resto, quantidade: v[v.length - 3], unidade: un, valor_unitario: v[v.length - 2], conferida: false };
}

export function extrairItens(texto: string): ItemLido[] {
  const itens: ItemLido[] = [];
  // PDF que quebra a linha da tabela em duas (descrição numa, números na outra): junta de volta.
  const linhas: string[] = [];
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.trim();
    if (!linha) continue;
    const soNumeros = !/[a-zà-ú]{3}/i.test(semAcento(linha)) && /\d/.test(linha) && /,\d{2}\b/.test(linha);
    const anterior = linhas[linhas.length - 1];
    if (soNumeros && anterior && /[a-z]{3}/i.test(semAcento(anterior)) && !lerFimDeTabela(anterior)) linhas[linhas.length - 1] = `${anterior} ${linha}`;
    else linhas.push(linha);
  }
  for (const linha of linhas) {
    const item = lerLinhaItem(linha);
    if (item) itens.push(item);
  }
  // Cotação de fornecedor (linhas com preço): o que não tem preço é cabeçalho, rodapé ou observação.
  const comPreco = itens.filter((i) => i.valor_unitario != null);
  return comPreco.length ? comPreco : itens;
}

// Nome do fornecedor no cabeçalho da cotação: a primeira linha com cara de nome de empresa
// logo acima do CNPJ/telefone. null quando não acha (ex.: lista do WhatsApp).
export function extrairFornecedor(texto: string): string | null {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 15);
  const nome = (l: string) => {
    const b = semAcento(l.toLowerCase());
    if (NAO_ITEM.test(b) || /^(orcamento|proposta|cotacao|pedido)\b/.test(b)) return null;
    const letras = (b.match(/[a-z]/g) ?? []).length;
    const digitos = (b.match(/\d/g) ?? []).length;
    if (letras < 3 || digitos > 4 || l.length > 70) return null;
    return l.replace(/[\s.:;,-]+$/, "").replace(/\s+/g, " ").toUpperCase();
  };
  const cnpj = linhas.findIndex((l) => /cnpj|telefone|fone\b|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/i.test(l));
  if (cnpj > 0) {
    for (let i = cnpj - 1; i >= 0; i--) {
      const n = nome(linhas[i]);
      if (n) return n;
    }
  }
  return null;
}

// Acha, entre os itens já na cotação, o que tem a descrição mais parecida (para encaixar o preço do fornecedor).
const palavras = (s: string) =>
  new Set(
    semAcento(s.toUpperCase())
      .replace(/[^A-Z0-9 ]/g, " ")
      .split(/\s+/)
      .filter((p) => p.length >= 2 && !["DE", "DO", "DA", "COM", "PARA", "EM"].includes(p)),
  );

export function itemParecido<T extends { id: string; descricao: string }>(descricao: string, itens: T[]): T | null {
  const a = palavras(descricao);
  let melhor: T | null = null;
  let nota = 0;
  for (const i of itens) {
    const b = palavras(i.descricao);
    const comum = [...a].filter((p) => b.has(p)).length;
    const n = comum / Math.max(1, Math.min(a.size, b.size));
    if (n > nota) {
      nota = n;
      melhor = i;
    }
  }
  return nota >= 0.6 ? melhor : null;
}
