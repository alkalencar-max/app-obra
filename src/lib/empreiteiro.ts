// Orçamento de mão de obra do empreiteiro (aba Empreiteiro): modelo de itens, rateio por etapa
// e leitura da planilha de cotação (aba "Empreiteiro" preenchida por um empreiteiro ou o "Mapa de Cotações").
// É puro (recebe as linhas já lidas), para funcionar igual no navegador, no servidor e nos testes.

export type Celula = string | number | boolean | Date | null | undefined;
export type Rateio = { etapa: string; pct: number }[];
export type ItemModelo = { descricao: string; unidade: string; quantidade: number; construido: boolean };

export const norm = (v: Celula) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

// Itens da planilha base "Cotação de mão de obra – Empreiteiro" (estrutura até reboco e contrapiso).
export const MODELO_EMPREITEIRO: ItemModelo[] = [
  { descricao: "Área construída estrutura à fase cinza – Pavimento térreo", unidade: "m²", quantidade: 1, construido: true },
  { descricao: "Área construída estrutura à fase cinza – Pavimento superior", unidade: "m²", quantidade: 1, construido: true },
  { descricao: "Piscina de concreto armado conforme projeto, reboco e contrapiso", unidade: "m²", quantidade: 1, construido: true },
  { descricao: "Pilar arquitetônico (térreo + superior)", unidade: "m²", quantidade: 1, construido: false },
  { descricao: "Contenções / muros de divisa – detalhes no projeto estrutural", unidade: "m²", quantidade: 1, construido: false },
  { descricao: "Calçadas e pisos externos", unidade: "m²", quantidade: 1, construido: false },
  { descricao: "Pé-direito duplo", unidade: "m²", quantidade: 1, construido: false },
  { descricao: "Marquises e beirais (nível superior)", unidade: "m²", quantidade: 1, construido: false },
  { descricao: "Cobertura (telhado, inclui telhado da caixa d'água) – exceto estruturas metálicas, calhas e rufos", unidade: "m²", quantidade: 1, construido: false },
  { descricao: "Beirais da cobertura", unidade: "m²", quantidade: 1, construido: false },
  { descricao: "Caixa d'água", unidade: "m²", quantidade: 1, construido: false },
  { descricao: "Dreno - tubo perfurado, brita, bidin e reaterro", unidade: "m", quantidade: 1, construido: false },
  { descricao: "Muros s/ contenções - reboco por dentro chapisco por fora", unidade: "m²", quantidade: 1, construido: false },
];

export const ESCOPO_INCLUSO = [
  "Instalação de canteiro de obras e tapume",
  "Estrutural – sapatas",
  "Estrutural – térreo à cx d'água",
  "Alvenaria",
  "Chapisco e reboco de paredes e beirais - argamassa produzida em obra",
  "Contrapiso rodado in loco",
  "Cobertura conforme quantitativo, incluindo contrapiso sob o telhado – exceto estruturas metálicas, calhas e rufos",
  "Infraestrutura elétrica e comunicação - infras, passagem de cabos, instalações de acabamentos e montagem de quadros - exceto luminotécnico",
  "Infraestrutura hidrossanitária - água quente e fria, pluvial e esgoto",
  "Instalação de contramarco",
  "Assentamento de soleiras e divisórias de granito",
  "Calçadas e marquises conforme quantitativo",
  "Muros",
  "Mureta água/energia",
  "Contenções",
  "Dreno citados",
  "Limpeza bruta de obra",
  "100% de nota fiscal",
].join("\n");

export const ESCOPO_NAO_INCLUSO = [
  "Compra de materiais",
  "Licenças e alvarás, alteração ou impressão de projetos",
  "Locação de andaimes e máquinas pesadas",
  "Concretos rodados na mão – considerado concreto usinado",
  "Estruturas metálicas da cobertura ou de qualquer outro elemento",
  "Calhas e rufos",
  "Forros em geral (madeira, gesso) ou reboco em tetos internos",
  "Impermeabilizações",
  "Acabamentos: pintura e assentamento de pisos",
  "Elétrica de acabamento fino: lustres, pendentes, automação, sonorização",
  "Sistemas: energia solar, boiler, tratamento de esgoto, gás, climatização",
  "Instalação hidrossanitária e elétrica ao redor da piscina - apenas deixar esperas chegando",
  "Qualquer outro item não citado no escopo",
].join("\n");

// Área construída (estrutura à fase cinza): reparte como as linhas de mão de obra da EAP base.
const RATEIO_AREA: Rateio = [
  { etapa: "ESTRUTURA", pct: 54 },
  { etapa: "ALVENARIA", pct: 13 },
  { etapa: "FASE CINZA", pct: 16 },
  { etapa: "INSTALAÇÕES ELÉTRICAS", pct: 6.5 },
  { etapa: "INSTALAÇÕES HIDROSSANITÁRIAS", pct: 6.5 },
  { etapa: "SERVIÇOS INICIAIS E PROJETOS", pct: 3 },
  { etapa: "REVESTIMENTO EM GRANITO", pct: 1 },
];

// Rateio inicial de um item pelas etapas da EAP base (dá para mudar item a item na aba Empreiteiro).
export function rateioPadrao(descricao: string): Rateio {
  const d = norm(descricao);
  if (/AREA CONSTRUIDA/.test(d)) return RATEIO_AREA.map((r) => ({ ...r }));
  if (/PISCINA/.test(d)) return [{ etapa: "PISCINA", pct: 100 }];
  if (/BEIRA|MARQUISE/.test(d)) return [{ etapa: "ESTRUTURA", pct: 100 }];
  if (/COBERTURA|TELHADO/.test(d)) return [{ etapa: "COBERTURA", pct: 100 }];
  if (/CONTENC|MURO|CALCADA|PISOS EXTERNOS|DRENO/.test(d)) return [{ etapa: "MUROS E CALÇADAS", pct: 100 }];
  return [{ etapa: "ESTRUTURA", pct: 100 }];
}

// Acha a etapa da obra pelo nome do rateio: igual (sem acento) ou um começando pelo outro (ESTRUTURA x ESTRUTURAL).
// Por último, nome parecido nas duas primeiras palavras (SERVIÇOS INICIAS x SERVIÇOS INICIAIS E PROJETOS).
export function acharEtapa<T extends { nome: string }>(nome: string, etapas: T[]): T | undefined {
  const n = norm(nome);
  const inicio = (s: string) => s.split(" ").slice(0, 2).join(" ");
  return (
    etapas.find((e) => norm(e.nome) === n) ??
    etapas.find((e) => {
      const m = norm(e.nome);
      return Math.min(m.length, n.length) >= 5 && (m.startsWith(n) || n.startsWith(m));
    }) ??
    etapas.find((e) => {
      const a = inicio(norm(e.nome));
      const b = inicio(n);
      return Math.min(a.length, b.length) >= 8 && distancia(a, b) <= 2;
    })
  );
}

function distancia(a: string, b: string) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let ant = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, ant + (a[i - 1] === b[j - 1] ? 0 : 1));
      ant = t;
    }
  }
  return d[b.length];
}

export const somaRateio = (r: Rateio) => Math.round(r.reduce((s, x) => s + x.pct, 0) * 100) / 100;

// Texto do rateio para editar numa linha: "ESTRUTURA 54; ALVENARIA 13".
export const rateioTexto = (r: Rateio) => r.map((x) => `${x.etapa} ${String(x.pct).replace(".", ",")}`).join("; ");
export function lerRateioTexto(s: string): Rateio {
  return s
    .split(/[;\n]/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => {
      const m = p.match(/^(.*?)[\s:=-]+(\d+(?:[.,]\d+)?)\s*%?$/);
      return m ? { etapa: m[1].trim().toUpperCase(), pct: Number(m[2].replace(",", ".")) } : { etapa: p.toUpperCase(), pct: 100 };
    });
}

// ---------- Leitura da planilha ----------

export type ItemLido = { descricao: string; unidade: string; quantidade: number; construido: boolean; coeficiente?: number | null; precos: (number | null)[]; obs: (string | null)[] };
export type PropostaLida = { empreiteiro: string; cnpj: string | null; contato: string | null; data: string | null; validade: string | null; prazo: string | null; condicao: string | null };
export type PlanilhaEmpreiteiro = { obra: string | null; itens: ItemLido[]; propostas: PropostaLida[]; incluso: string | null; naoIncluso: string | null; avisos: string[] };

const numero = (v: Celula): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const s = v.replace(/[R$\s]/g, "");
    if (!/^-?[\d.,]+$/.test(s)) return null;
    const t = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
const texto = (v: Celula): string | null => {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10).split("-").reverse().join("/");
  return String(v).replace(/\s+/g, " ").trim() || null;
};
const unidadeDe = (d: string) => (/\(M\)\s*$/.test(norm(d)) ? "m" : "m²");
const limparDescricao = (d: string) => d.replace(/\s*\(m\)\s*$/i, "").replace(/\s+/g, " ").trim();
// Linhas de resumo da planilha: não são itens.
const RESUMO = /^(SUBTOTAL|PRECO MEDIO|AREA CONSTRUIDA TOTAL|VALOR TOTAL|VALOR POR M|TOTAL)/;
const CONSTRUIDO_FIM = /^(SUBTOTAL CONSTRUIDO|AREA CONSTRUIDA TOTAL)/;

function listaApos(linhas: Celula[][], titulo: RegExp, col: number): string | null {
  const i = linhas.findIndex((l) => titulo.test(norm(l[col])));
  if (i < 0) return null;
  const itens: string[] = [];
  for (let k = i + 1; k < linhas.length; k++) {
    const t = texto(linhas[k][col]);
    if (!t || !t.startsWith("•")) break;
    itens.push(t.replace(/^•\s*/, ""));
  }
  return itens.length ? itens.join("\n") : null;
}

// Coluna da descrição: a que tem "ITEM" no cabeçalho da tabela de quantitativos.
function acharCabecalho(linhas: Celula[][]) {
  for (let i = 0; i < Math.min(linhas.length, 60); i++) {
    const cab = linhas[i].map(norm);
    const desc = cab.findIndex((c) => c === "ITEM");
    const quant = cab.findIndex((c) => c === "QUANTIDADE");
    if (desc >= 0 && quant > desc) return { linha: i, desc, quant, cab };
  }
  return null;
}

export function lerPlanilhaEmpreiteiro(linhas: Celula[][]): PlanilhaEmpreiteiro {
  const avisos: string[] = [];
  const vazio: PlanilhaEmpreiteiro = { obra: null, itens: [], propostas: [], incluso: null, naoIncluso: null, avisos };
  const cab = acharCabecalho(linhas);
  if (!cab) {
    avisos.push('Não achei a tabela de quantitativos (cabeçalho "Item | Quantidade").');
    return vazio;
  }
  const { desc, quant } = cab;
  const obraLinha = linhas.slice(0, cab.linha).flat().map(texto).find((t) => t && /^OBRA:/i.test(t));
  const obra = obraLinha ? obraLinha.replace(/^obra:\s*/i, "") : null;

  // Mapa de cotações: a linha acima do cabeçalho traz "Cotação 1, Cotação 2..." e a linha do cabeçalho os nomes.
  const colunasMapa: { col: number; nome: string }[] = [];
  const linhaCot = linhas[cab.linha - 1]?.map(norm) ?? [];
  if (linhaCot.some((c) => /^COTACAO \d+$/.test(c))) {
    linhaCot.forEach((c, j) => {
      if (/^COTACAO \d+$/.test(c)) {
        const nome = texto(linhas[cab.linha][j]);
        if (nome && !/^EMPREITEIRO \d+$/i.test(nome)) colunasMapa.push({ col: j, nome });
      }
    });
  }
  const mapa = colunasMapa.length > 0;

  // Planilha de um empreiteiro: dados do empreiteiro acima e "Valor unitário" na tabela.
  const dado = (re: RegExp) => {
    for (let i = 0; i < cab.linha; i++) {
      const j = linhas[i].findIndex((c) => re.test(norm(c)));
      if (j >= 0) return texto(linhas[i].slice(j + 1).find((c) => c != null && c !== "") ?? null);
    }
    return null;
  };
  const colUnit = mapa ? -1 : cab.cab.findIndex((c) => /^VALOR UNITARIO/.test(c));
  const colObs = mapa ? -1 : cab.cab.findIndex((c) => /^OBSERVAC/.test(c));
  const colUnd = cab.cab.findIndex((c) => /^(UNIDADE|UND|UN)\.?$/.test(c));
  const colCoef = cab.cab.findIndex((c) => /^COEF/.test(c));
  const propostas: PropostaLida[] = mapa
    ? colunasMapa.map((c) => ({ empreiteiro: c.nome, cnpj: null, contato: null, data: null, validade: null, prazo: null, condicao: null }))
    : [{
        empreiteiro: dado(/^EMPREITEIRO/) ?? "",
        cnpj: dado(/^CNPJ/),
        contato: dado(/^CONTATO/),
        data: dado(/^DATA DA PROPOSTA/),
        validade: dado(/^VALIDADE/),
        prazo: dado(/^PRAZO/),
        condicao: dado(/^CONDIC/),
      }];
  if (!mapa && !propostas[0].empreiteiro) avisos.push("A planilha não tem o nome do empreiteiro preenchido.");
  const colsPreco = mapa ? colunasMapa.map((c) => c.col) : [colUnit];

  const itens: ItemLido[] = [];
  let construido = true;
  let temFimConstruido = false;
  const inicio = cab.linha + (mapa ? 2 : 1);
  for (let i = inicio; i < linhas.length; i++) {
    const l = linhas[i];
    const d = texto(l[desc]);
    const nd = norm(d);
    if (/^VALOR TOTAL/.test(nd)) {
      // Rodapé do mapa: prazo, condição e validade de cada empreiteiro.
      if (mapa) {
        for (let k = i + 1; k < Math.min(linhas.length, i + 8); k++) {
          const r = norm(linhas[k][desc]);
          const campo = /^PRAZO/.test(r) ? "prazo" : /^CONDIC/.test(r) ? "condicao" : /^VALIDADE/.test(r) ? "validade" : null;
          if (campo) colunasMapa.forEach((c, n) => (propostas[n][campo] = texto(linhas[k][c.col])));
        }
      }
      break;
    }
    if (!d) continue;
    if (CONSTRUIDO_FIM.test(nd)) {
      construido = false;
      temFimConstruido = true;
      continue;
    }
    if (RESUMO.test(nd)) continue;
    const q = numero(l[quant]);
    if (q == null || q <= 0) continue;
    itens.push({
      descricao: limparDescricao(d),
      unidade: (colUnd >= 0 ? texto(l[colUnd]) : null) ?? unidadeDe(d),
      quantidade: q,
      construido,
      coeficiente: colCoef >= 0 ? numero(l[colCoef]) : null,
      precos: colsPreco.map((c) => (c >= 0 ? numero(l[c]) : null)),
      obs: colsPreco.map(() => (colObs >= 0 ? texto(l[colObs]) : null)),
    });
  }
  if (!temFimConstruido) itens.forEach((it) => (it.construido = /AREA CONSTRUIDA/.test(norm(it.descricao))));
  if (!itens.length) avisos.push("Não achei itens com quantidade na planilha.");

  return {
    obra,
    itens,
    propostas,
    incluso: listaApos(linhas, /^INCLUIR NA PROPOSTA/, desc),
    naoIncluso: listaApos(linhas, /^NAO INCLUSO/, desc),
    avisos,
  };
}

// Casa os itens lidos com os da cotação: mesma descrição; senão, mesma posição quando a lista tem o mesmo tamanho.
export function casarItens(lidos: { descricao: string }[], existentes: { id: string; descricao: string }[]): (string | null)[] {
  const usados = new Set<string>();
  const porNome = lidos.map((l) => {
    const e = existentes.find((x) => !usados.has(x.id) && norm(x.descricao) === norm(l.descricao));
    if (e) usados.add(e.id);
    return e?.id ?? null;
  });
  if (lidos.length === existentes.length) return porNome.map((id, i) => id ?? (usados.has(existentes[i].id) ? null : existentes[i].id));
  return porNome;
}

// ---------- Abertura do preço do m² em subitens ----------
// O empreiteiro cota a área construída por m² com tudo embutido. Para medir e montar o cronograma,
// esse preço é aberto em subitens (como o "cronograma físico-financeiro do empreiteiro"): cada subitem
// tem um peso (o % da planilha), a etapa do orçamento e a distribuição nos meses.
// Só entram na abertura os serviços que estão dentro do m²: cobertura, piscina, muros e caixa d'água
// são itens próprios da cotação, então ficam fora (senão contariam duas vezes).

// item: id do item do orçamento (EAP) que recebe o valor do subitem. Sem item, entra como linha própria "MO ..." na etapa.
export type Subitem = { id: string; descricao: string; peso: number; etapa: string; previsto?: number[] | null; item?: string | null };

export const ABERTURA_MODELO: Omit<Subitem, "id">[] = [
  { descricao: "Instalação de canteiro de obras e tapume", peso: 3, etapa: "SERVIÇOS INICIAIS E PROJETOS", previsto: [1] },
  { descricao: "Estrutural - Locação, acompanhamento e arrasamento", peso: 6, etapa: "ESTRUTURA", previsto: [1] },
  { descricao: "Estrutural - Blocos de coroamento", peso: 5, etapa: "ESTRUTURA", previsto: [0.5, 0.5] },
  { descricao: "Estrutural - Laje térrea", peso: 12, etapa: "ESTRUTURA", previsto: [0, 1] },
  { descricao: "Estrutural - Laje pavimento superior", peso: 12, etapa: "ESTRUTURA", previsto: [0, 0, 1] },
  { descricao: "Estrutural - Laje cobertura", peso: 12, etapa: "ESTRUTURA", previsto: [0, 0, 0, 1] },
  { descricao: "Alvenaria", peso: 12, etapa: "ALVENARIA", previsto: [0, 0, 0, 0, 0.5, 0.5] },
  { descricao: "Reboco interno", peso: 6, etapa: "FASE CINZA", previsto: [0, 0, 0, 0, 0, 0.5, 0.5] },
  { descricao: "Reboco externo", peso: 6, etapa: "FASE CINZA", previsto: [0, 0, 0, 0, 0, 0, 1] },
  { descricao: "Contrapiso", peso: 3, etapa: "FASE CINZA", previsto: [0, 0, 0, 0, 0, 0, 0.5, 0.5] },
  { descricao: "Assentamento de soleiras e divisórias", peso: 1, etapa: "REVESTIMENTO EM GRANITO", previsto: [0, 0, 0, 0, 0, 0, 0, 1] },
  { descricao: "Elétrica (infraestrutura)", peso: 6, etapa: "INSTALAÇÕES ELÉTRICAS", previsto: [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.44] },
  { descricao: "Hidráulica (infraestrutura)", peso: 6, etapa: "INSTALAÇÕES HIDROSSANITÁRIAS", previsto: [0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.08, 0.44] },
];

// Linha de execução: o que entra no orçamento, no contrato de medição e no cronograma do empreiteiro.
// Itens "na abertura" viram os subitens; os demais itens entram como estão.
export type LinhaExecucao = {
  chave: string; // "i:<id do item>" ou "s:<id do subitem>"
  itemId: string | null;
  subId: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number;
  preco: number;
  rateio: Rateio;
  previsto: number[] | null;
  orcamentoItemId: string | null; // item da EAP que recebe o preço (fonte única); null = linhas próprias pelo rateio
};
type ItemExec = { id: string; descricao: string; unidade: string | null; quantidade: number; rateio?: Rateio | null; na_abertura?: boolean | null; previsto?: number[] | null; orcamento_item_id?: string | null };

export const pesoTotal = (a: Subitem[]) => a.reduce((s, x) => s + (Number(x.peso) || 0), 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

export function linhasExecucao(itens: ItemExec[], preco: (itemId: string) => number | undefined, abertura: Subitem[]): LinhaExecucao[] {
  const abre = abertura.length > 0 && itens.some((i) => i.na_abertura) && pesoTotal(abertura) > 0;
  const base = abre ? itens.filter((i) => i.na_abertura).reduce((s, i) => s + r2(Number(i.quantidade) * (preco(i.id) ?? 0)), 0) : 0;
  const soma = pesoTotal(abertura);
  const subs: LinhaExecucao[] = [];
  if (abre) {
    let acum = 0;
    abertura.forEach((x, k) => {
      const v = k === abertura.length - 1 ? r2(base - acum) : r2((base * (Number(x.peso) || 0)) / soma);
      acum += v;
      subs.push({ chave: `s:${x.id}`, itemId: null, subId: x.id, descricao: x.descricao, unidade: "vb", quantidade: 1, preco: v, rateio: [{ etapa: x.etapa, pct: 100 }], previsto: x.previsto ?? null, orcamentoItemId: x.item ?? null });
    });
  }
  const linhas: LinhaExecucao[] = [];
  let colocou = false;
  for (const i of itens) {
    if (abre && i.na_abertura) {
      if (!colocou) linhas.push(...subs);
      colocou = true;
      continue;
    }
    linhas.push({ chave: `i:${i.id}`, itemId: i.id, subId: null, descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade), preco: preco(i.id) ?? 0, rateio: (i.rateio ?? []) as Rateio, previsto: i.previsto ?? null, orcamentoItemId: i.orcamento_item_id ?? null });
  }
  return linhas;
}

// Linhas de mão de obra do empreiteiro estimadas na EAP base: saem do orçamento (quantidade zero) quando
// entra o preço do empreiteiro escolhido nas mesmas etapas, para não contar duas vezes.
export const ehEstimativaMoEmpreiteiro = (descricao: string) => /^MAO DE OBRA EMPREITEIRO/.test(norm(descricao));

// ---------- EAP como fonte única ----------
// Valor que cada item da EAP recebe das linhas ligadas a ele (vários subitens podem cair no mesmo item).
// Um só vínculo: o item fica com a quantidade, a unidade e o preço da linha. Vários: 1 vb com a soma.
export type PrecoEap = { orcamentoItemId: string; quantidade: number; unidade: string | null; custo: number };
export function precosNaEap(linhas: LinhaExecucao[]): PrecoEap[] {
  const grupos = new Map<string, LinhaExecucao[]>();
  for (const l of linhas) if (l.orcamentoItemId) grupos.set(l.orcamentoItemId, [...(grupos.get(l.orcamentoItemId) ?? []), l]);
  return [...grupos].map(([orcamentoItemId, ls]) =>
    ls.length === 1
      ? { orcamentoItemId, quantidade: ls[0].quantidade, unidade: ls[0].unidade, custo: ls[0].preco }
      : { orcamentoItemId, quantidade: 1, unidade: "vb", custo: r2(ls.reduce((s, l) => s + r2(l.quantidade * l.preco), 0)) },
  );
}

// Modelo de abertura salvo (reaproveitado em outras obras): o vínculo vai pelo nome da etapa e do item da EAP.
export type SubitemModelo = { descricao: string; peso: number; etapa: string; previsto?: number[] | null; item?: string | null };

// Nome do item criado na EAP para um subitem sem item correspondente.
export const nomeItemEap = (descricao: string) => `Mão de obra empreiteiro - ${descricao}`;
// Modelo padrão (planilha do cronograma do empreiteiro): cada subitem cai na linha de mão de obra do empreiteiro que a
// EAP base já tem na etapa (vários subitens no mesmo item somam). Sem a linha na obra, ela é criada.
const ITEM_PADRAO: Record<string, string> = {
  "Reboco interno": "Mão de obra empreiteiro - reboco",
  "Reboco externo": "Mão de obra empreiteiro - reboco",
  Contrapiso: "Mão de obra empreiteiro - contrapiso",
  "Elétrica (infraestrutura)": "Mão de obra empreiteiro (infra)",
};
export const MODELO_PADRAO: SubitemModelo[] = ABERTURA_MODELO.map((s) => ({ ...s, item: ITEM_PADRAO[s.descricao] ?? "Mão de obra empreiteiro" }));

// Liga cada subitem do modelo ao item da obra (mesma etapa e mesma descrição, sem acento). O que não achar fica sem vínculo.
export function ligarModelo<E extends { id: string; nome: string }, I extends { id: string; etapa_id: string; descricao: string }>(
  modelo: SubitemModelo[],
  etapas: E[],
  itens: I[],
): { sub: Omit<Subitem, "id">; etapaId: string | null; criar: string | null }[] {
  return modelo.map((m) => {
    const etapa = acharEtapa(m.etapa, etapas);
    const item = etapa && m.item ? itens.find((i) => i.etapa_id === etapa.id && norm(i.descricao) === norm(m.item)) : undefined;
    return {
      sub: { descricao: m.descricao, peso: m.peso, etapa: etapa?.nome ?? m.etapa, previsto: m.previsto ?? null, item: item?.id ?? null },
      etapaId: etapa?.id ?? null,
      criar: !item && etapa && m.item ? m.item : null,
    };
  });
}

// ---------- Casa - Geral x Demais elementos ----------
// Casa - Geral (construido): pacote de preço fechado, com área equivalente = área bruta x coeficiente.
// Demais elementos: sem equivalência. R$/m² da casa = total geral / área equivalente da Casa - Geral.
export type ItemGrupo = { id: string; quantidade: number; construido: boolean; coeficiente?: number | null };
export const coef = (i: { coeficiente?: number | null }) => (i.coeficiente == null ? 1 : Number(i.coeficiente));
export const areaEquivalente = (i: ItemGrupo) => Number(i.quantidade) * coef(i);
export function resumoGrupos(itens: ItemGrupo[], preco: (itemId: string) => number | null | undefined) {
  const tot = (lista: ItemGrupo[]) => lista.reduce((s, i) => { const u = preco(i.id); return s + (u == null ? 0 : r2(u * Number(i.quantidade))); }, 0);
  const casa = itens.filter((i) => i.construido);
  const demais = itens.filter((i) => !i.construido);
  const areaBruta = casa.reduce((s, i) => s + Number(i.quantidade), 0);
  const areaEq = casa.reduce((s, i) => s + areaEquivalente(i), 0);
  const totalCasa = r2(tot(casa));
  const totalDemais = r2(tot(demais));
  const total = r2(totalCasa + totalDemais);
  return { areaBruta, areaEq, totalCasa, totalDemais, total, m2Casa: areaEq ? totalCasa / areaEq : null, m2Total: areaEq ? total / areaEq : null };
}
