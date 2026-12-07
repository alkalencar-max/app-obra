"use client";

import { useEffect } from "react";

// Ordenação de qualquer tabela do app (classe .tabela) clicando no título da coluna:
// colunas de valor começam do maior para o menor; clicando de novo, do menor para o maior.
// No celular, onde as tabelas viram cartões e o cabeçalho some, aparece um seletor "Ordenar por" acima delas.
// Tabelas com linhas agrupadas (células mescladas) ou com data-sem-ordenar ficam como estão.

type Chave = { tipo: "num" | "data" | "texto"; v: number | string } | null;

function chaveDe(td: Element | undefined): Chave {
  const t = (td?.textContent ?? "").replace(/\s+/g, " ").trim();
  if (!t || t === "—" || t === "-") return null;
  const data = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (data) return { tipo: "data", v: Number(`${data[3]}${data[2]}${data[1]}`) };
  // Valores como "R$ 1.234,56", "-R$ 10,00", "12,5%", "▲ 108,8%", "1.000 m²".
  const n = t.replace(/^[▲▼\s]+/, "").match(/^(-?)\s*(?:R\$\s*)?(-?)\s*([\d.]+(?:,\d+)?)\s*(%|m²|mil)?$/);
  if (n) {
    const v = Number(n[3].replace(/\./g, "").replace(",", ".")) * (n[4] === "mil" ? 1000 : 1);
    return { tipo: "num", v: n[1] || n[2] ? -v : v };
  }
  return { tipo: "texto", v: t.toLocaleLowerCase("pt-BR") };
}

function ordenavel(tabela: HTMLTableElement) {
  if (tabela.dataset.semOrdenar !== undefined || !tabela.tHead || !tabela.tBodies[0]) return false;
  if (tabela.tHead.rows.length !== 1) return false;
  const linhas = [...tabela.tBodies[0].rows];
  if (linhas.length < 2) return false;
  const colunas = tabela.tHead.rows[0].cells.length;
  return linhas.every((tr) => tr.cells.length === colunas && [...tr.cells].every((c) => c.colSpan === 1 && c.rowSpan === 1));
}

function colunaNumerica(tabela: HTMLTableElement, col: number) {
  const chaves = [...tabela.tBodies[0].rows].map((tr) => chaveDe(tr.cells[col])).filter(Boolean) as NonNullable<Chave>[];
  return chaves.length > 0 && chaves.every((c) => c.tipo !== "texto");
}

function ordenar(tabela: HTMLTableElement, col: number, dir: "asc" | "desc") {
  const corpo = tabela.tBodies[0];
  // Guarda a ordem original para o "padrão" do seletor do celular.
  [...corpo.rows].forEach((tr, i) => {
    if (tr.dataset.ordemOriginal === undefined) tr.dataset.ordemOriginal = String(i);
  });
  const linhas = [...corpo.rows];
  const sinal = dir === "asc" ? 1 : -1;
  linhas.sort((a, b) => {
    if (col < 0) return Number(a.dataset.ordemOriginal) - Number(b.dataset.ordemOriginal);
    const ka = chaveDe(a.cells[col]), kb = chaveDe(b.cells[col]);
    if (!ka && !kb) return 0;
    if (!ka) return 1; // vazios sempre no fim
    if (!kb) return -1;
    if (typeof ka.v === "number" && typeof kb.v === "number") return (ka.v - kb.v) * sinal;
    return String(ka.v).localeCompare(String(kb.v), "pt-BR", { numeric: true }) * sinal;
  });
  for (const tr of linhas) corpo.appendChild(tr);
  const ths = [...(tabela.tHead?.rows[0].cells ?? [])];
  ths.forEach((th, i) => {
    if (i === col) th.setAttribute("aria-sort", dir === "asc" ? "ascending" : "descending");
    else th.removeAttribute("aria-sort");
  });
}

function prepararSeletores() {
  for (const tabela of document.querySelectorAll<HTMLTableElement>("table.tabela-cartoes")) {
    if (tabela.dataset.seletorOrdem || !ordenavel(tabela)) continue;
    const ths = [...tabela.tHead!.rows[0].cells];
    const opcoes: string[] = [];
    ths.forEach((th, i) => {
      const nome = th.textContent?.trim();
      if (!nome) return;
      if (colunaNumerica(tabela, i)) {
        opcoes.push(`<option value="${i}:desc">${nome}: maior → menor</option>`, `<option value="${i}:asc">${nome}: menor → maior</option>`);
      } else {
        opcoes.push(`<option value="${i}:asc">${nome}: A → Z</option>`);
      }
    });
    if (!opcoes.length) continue;
    tabela.dataset.seletorOrdem = "1";
    const caixa = document.createElement("label");
    caixa.className = "ordenar-celular";
    caixa.innerHTML = `<span>Ordenar</span><select><option value="-1:asc">padrão</option>${opcoes.join("")}</select>`;
    caixa.querySelector("select")!.addEventListener("change", (ev) => {
      const [c, d] = (ev.target as HTMLSelectElement).value.split(":");
      ordenar(tabela, Number(c), d as "asc" | "desc");
    });
    tabela.before(caixa);
  }
}

export function OrdenarTabelas() {
  useEffect(() => {
    const clique = (ev: MouseEvent) => {
      const th = (ev.target as Element).closest?.("table.tabela > thead > tr > th") as HTMLTableCellElement | null;
      if (!th || !th.textContent?.trim()) return;
      const tabela = th.closest("table") as HTMLTableElement;
      if (!ordenavel(tabela)) return;
      const col = th.cellIndex;
      const atual = th.getAttribute("aria-sort");
      const inicial = colunaNumerica(tabela, col) ? "desc" : "asc";
      const dir = atual === "descending" ? "asc" : atual === "ascending" ? "desc" : inicial;
      ordenar(tabela, col, dir);
    };
    document.addEventListener("click", clique);
    prepararSeletores();
    // Páginas novas (navegação sem recarregar) e tabelas que aparecem depois.
    const obs = new MutationObserver(() => prepararSeletores());
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener("click", clique);
      obs.disconnect();
    };
  }, []);
  return null;
}
