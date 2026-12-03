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
  /^(total|subtotal|sub-total|frete|desconto|valor total|forma de pagamento|condic|pagamento|prazo|validade|vendedor|cliente|cnpj|cpf|ie\b|inscri|telefone|tel\b|fone|whats|e-?mail|endereco|rua\b|av\.?\b|bairro|cep\b|cidade|data\b|emissao|orcamento n|pedido n|cotacao n|obs|observ|item\s+descri|descri[cç]ao|cod\b|codigo|qtd|quant|pagina|assinatura|atenciosamente|bom dia|boa tarde|boa noite|ola\b|oi\b|segue|obrigad)/;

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

  // Valores em dinheiro no fim da linha: "... 32,90 329,00" → unitário e total.
  const precos: number[] = [];
  for (;;) {
    const m = l.match(new RegExp(`\\s(${DINHEIRO})\\s*$`, "i"));
    if (!m) break;
    const v = numeroBr(m[1]);
    if (v == null) break;
    precos.unshift(v);
    l = l.slice(0, m.index).trimEnd();
  }

  let quantidade: number | null = null;
  let un: string | null = null;
  const fixa = (q: string, u: string | null) => {
    quantidade = numeroBr(q);
    un = u ? unidade(u) : null;
  };

  // Tabela de fornecedor: "... SC 10" ou "... 10 SC" no fim.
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
    // Quantidade no fim da linha: o número no começo é só o nº do item ("1 CIMENTO ... SC 10").
    l = l.replace(/^\d{1,3}\s+(?=\D)/, "");
  } else if ((m = l.match(new RegExp(`^(${NUM})\\s*(?:x\\s*)?(?:(${ALT_UNIDADE})\\.?\\s+)?(?=[a-zà-ú])`, "i")))) {
    // Começo da linha: "10 sacos de cimento", "20m de tubo", "5x luva".
    // "1 CIMENTO..." numa linha com quantidade no fim já foi tratado acima; aqui o número inicial é a quantidade.
    fixa(m[1], m[2] ?? null);
    l = l.slice(m[0].length);
  } else if (precos.length && /^\d{1,3}\s/.test(l)) {
    // "1 CIMENTO CP II 32,90": número do item, sem quantidade.
    l = l.replace(/^\d{1,3}\s+/, "");
  }

  const descricao = limparDescricao(l);
  if (descricao.replace(/[^A-ZÀ-Ú]/g, "").length < 3) return null;

  // Com dois valores no fim, o penúltimo é o unitário e o último o total; com um só, é o unitário.
  let valor_unitario: number | null = null;
  if (precos.length >= 2) valor_unitario = precos[precos.length - 2];
  else if (precos.length === 1) valor_unitario = precos[0];

  return { descricao, quantidade, unidade: un, valor_unitario, tipo: classificar(descricao) };
}

export function extrairItens(texto: string): ItemLido[] {
  const itens: ItemLido[] = [];
  for (const linha of texto.split(/\r?\n/)) {
    const item = lerLinhaItem(linha);
    if (item) itens.push(item);
  }
  return itens;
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
