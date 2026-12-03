"use client";

import { useState } from "react";
import { extrairFornecedor, extrairItens, extrairTotais, itemParecido, type ItemLido } from "@/lib/extrair-itens";
import { lerTextoLocal, reduzirFoto } from "@/lib/ler-comprovante-local";
import type { TipoItem } from "@/lib/orcamento";
import { lerListaItens } from "./ler-lista";

import { TIPOS_ITEM } from "@/lib/tipos-item";

// Item lido do arquivo, já revisado pelo usuário. vinculo: id de um item que já está na cotação ("" = item novo).
export type ItemRevisado = { descricao: string; quantidade: string; unidade: string; tipo: TipoItem; preco: string; vinculo: string };
// frete e desconto: da cotação do fornecedor (entram na coluna dele no mapa).
export type LoteImportado = { fornecedor: string; frete: string; desconto: string; itens: ItemRevisado[] };

type Linha = ItemRevisado & { incluir: boolean };
type Lote = { arquivo: string; fornecedor: string; frete: string; desconto: string; itens: Linha[] };
type Lido = { fornecedor: string | null; itens: ItemLido[]; frete?: number; desconto?: number; erro?: string };

const br = (v: number | null) => (v == null ? "" : v.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 4 }));

// PDF às vezes chega sem tipo (celular, WhatsApp): reconhece pela extensão.
function comTipo(arquivo: File): File {
  if (arquivo.type) return arquivo;
  const ext = arquivo.name.split(".").pop()?.toLowerCase();
  const tipo = ext === "pdf" ? "application/pdf" : ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "";
  return tipo ? new File([arquivo], arquivo.name, { type: tipo }) : arquivo;
}

// Sem IA (ou se ela falhar): lê o texto no navegador (PDF direto, foto/print com OCR) e monta os itens.
async function lerNoNavegador(arquivo: File) {
  const texto = await lerTextoLocal(arquivo, 10);
  const { itens, totais } = extrairTotais(texto, extrairItens(texto));
  return { fornecedor: itens.some((i) => i.valor_unitario != null) ? extrairFornecedor(texto) : null, itens, ...totais };
}

async function lerArquivo(original: File): Promise<Lido> {
  const arquivo = comTipo(original);
  let erroServidor = "";
  try {
    const dados = new FormData();
    dados.append("arquivo", await reduzirFoto(arquivo));
    const r = await lerListaItens(dados);
    if (r.erro) return { fornecedor: null, itens: [], erro: r.erro };
    if (!r.semIA) return { fornecedor: r.fornecedor ?? null, itens: r.itens ?? [], frete: r.frete, desconto: r.desconto };
  } catch (e) {
    console.error("lerListaItens", e);
    erroServidor = e instanceof Error ? e.message : String(e);
  }
  try {
    return await lerNoNavegador(arquivo);
  } catch (e) {
    console.error("lerNoNavegador", e);
    const motivo = erroServidor || (e instanceof Error ? e.message : String(e));
    return {
      fornecedor: null,
      itens: [],
      erro: `a leitura falhou (${motivo.slice(0, 120)}). Tente pelo computador, mande uma foto/print do arquivo, ou cole o texto abaixo.`,
    };
  }
}

// Upload de cotação de fornecedor (PDF/foto) ou print do WhatsApp com a lista da obra: lê os itens,
// o usuário revisa, escolhe a categoria de cada um e inclui. existentes: itens que já estão na cotação
// (os lidos são encaixados neles para lançar o preço do fornecedor na coluna certa).
export function ImportarItens({
  existentes,
  onIncluir,
  aberto = false,
}: {
  existentes?: { id: string; descricao: string }[];
  onIncluir: (lotes: LoteImportado[]) => Promise<string | void> | string | void;
  aberto?: boolean;
}) {
  const [lotes, setLotes] = useState<Lote[]>([]);
  const [lendo, setLendo] = useState("");
  const [colado, setColado] = useState("");
  const [erro, setErro] = useState("");
  const [incluindo, setIncluindo] = useState(false);

  const paraLinhas = (itens: ItemLido[]): Linha[] =>
    itens.map((i) => ({
      descricao: i.descricao,
      quantidade: br(i.quantidade),
      unidade: i.unidade ?? "",
      tipo: i.tipo,
      preco: br(i.valor_unitario),
      vinculo: existentes ? (itemParecido(i.descricao, existentes)?.id ?? "") : "",
      incluir: true,
    }));

  async function escolher(arquivos: FileList | null) {
    if (!arquivos?.length) return;
    setErro("");
    const novos: Lote[] = [];
    const falhas: string[] = [];
    const lista = [...arquivos];
    for (const [n, arquivo] of lista.entries()) {
      setLendo(lista.length > 1 ? `Lendo ${n + 1} de ${lista.length}: ${arquivo.name}...` : `Lendo ${arquivo.name}...`);
      try {
        const r = await lerArquivo(arquivo);
        if (r.erro) falhas.push(`${arquivo.name}: ${r.erro}`);
        else if (!r.itens.length) falhas.push(`${arquivo.name}: não achei itens. Se for uma foto escura ou torta, tente outra, ou cole o texto abaixo.`);
        else novos.push({ arquivo: arquivo.name, fornecedor: r.fornecedor ?? "", frete: r.frete ? br(r.frete) : "", desconto: r.desconto ? br(r.desconto) : "", itens: paraLinhas(r.itens) });
      } catch (e) {
        console.error("importar itens", e);
        falhas.push(`${arquivo.name}: a leitura falhou (${e instanceof Error ? e.message : String(e)}).`);
      }
    }
    setLendo("");
    setLotes((l) => [...l, ...novos]);
    if (falhas.length) setErro(falhas.join(" "));
  }

  function lerColado() {
    const itens = extrairItens(colado);
    if (!itens.length) return setErro("Não achei itens no texto colado.");
    setErro("");
    const lido = extrairTotais(colado, itens);
    setLotes((l) => [...l, { arquivo: "texto colado", fornecedor: "", frete: lido.totais.frete ? br(lido.totais.frete) : "", desconto: lido.totais.desconto ? br(lido.totais.desconto) : "", itens: paraLinhas(lido.itens) }]);
    setColado("");
  }

  const muda = (lote: number, item: number, campo: keyof Linha, v: string | boolean) =>
    setLotes((ls) => ls.map((l, a) => (a !== lote ? l : { ...l, itens: l.itens.map((it, b) => (b === item ? { ...it, [campo]: v } : it)) })));
  const mudaLote = (lote: number, campo: "fornecedor" | "frete" | "desconto", v: string) => setLotes((ls) => ls.map((l, a) => (a === lote ? { ...l, [campo]: v } : l)));
  const todosTipo = (lote: number, tipo: TipoItem) =>
    setLotes((ls) => ls.map((l, a) => (a !== lote ? l : { ...l, itens: l.itens.map((it) => (it.incluir ? { ...it, tipo } : it)) })));

  const marcados = lotes.reduce((s, l) => s + l.itens.filter((i) => i.incluir && i.descricao.trim()).length, 0);
  // Cotação com preços precisa do fornecedor, senão os preços não têm coluna no mapa.
  const semFornecedor = lotes.some((l) => !l.fornecedor.trim() && l.itens.some((i) => i.incluir && i.preco.trim()));

  async function incluir() {
    setIncluindo(true);
    setErro("");
    try {
      const r = await onIncluir(
        lotes
          .map((l) => ({ fornecedor: l.fornecedor.trim().toUpperCase(), frete: l.frete, desconto: l.desconto, itens: l.itens.filter((i) => i.incluir && i.descricao.trim()).map(({ incluir: _, ...i }) => i) }))
          .filter((l) => l.itens.length),
      );
      if (r) setErro(r);
      else setLotes([]);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setIncluindo(false);
    }
  }

  return (
    <details className="rounded-md border border-dashed border-amber-400 bg-amber-50/40 p-3 print:hidden" open={aberto || lotes.length > 0 || undefined}>
      <summary className="cursor-pointer text-sm font-semibold">Importar itens de arquivo ou print (cotação do fornecedor, lista do WhatsApp)</summary>
      <div className="mt-2 space-y-3">
        <p className="text-xs text-stone-600">
          Envie o PDF ou a foto da cotação do fornecedor, ou prints da conversa do WhatsApp com a lista de materiais. Os itens são lidos sozinhos; você só confere e escolhe a categoria de cada um.
          {existentes ? " Se a cotação tiver preços, informe o fornecedor e os preços já entram na coluna dele no mapa." : ""}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className="botao-secundario cursor-pointer">
            Escolher arquivos ou prints
            <input type="file" accept="application/pdf,image/*" multiple className="hidden" disabled={!!lendo} onChange={(e) => { escolher(e.target.files); e.target.value = ""; }} />
          </label>
          {lendo && <span className="text-sm text-amber-700">{lendo}</span>}
        </div>
        <details>
          <summary className="cursor-pointer text-xs text-amber-700 underline">ou cole o texto da conversa / lista</summary>
          <textarea className="campo mt-1 text-sm" rows={4} value={colado} onChange={(e) => setColado(e.target.value)} placeholder={"10 sacos de cimento\n20 m tubo esgoto 100mm\nlocação betoneira 2 dias"} />
          <button type="button" className="botao-secundario mt-1 py-1 text-xs" disabled={!colado.trim()} onClick={lerColado}>Ler itens do texto</button>
        </details>

        {lotes.map((lote, a) => {
          const temPreco = lote.itens.some((i) => i.preco.trim());
          return (
            <div key={a} className="space-y-2 rounded-md border border-stone-200 bg-white p-2">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <p className="text-xs text-stone-500">{lote.arquivo} · {lote.itens.length} {lote.itens.length === 1 ? "item" : "itens"}</p>
                <button type="button" className="text-xs text-stone-400 hover:text-red-600" onClick={() => setLotes((ls) => ls.filter((_, n) => n !== a))}>descartar</button>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <label className="rotulo">Fornecedor {temPreco ? "(para lançar os preços)" : "(se for cotação de fornecedor)"}</label>
                  <input className={`campo w-64 !py-1 uppercase ${temPreco && !lote.fornecedor.trim() ? "!border-red-500 bg-red-50" : ""}`} list="fornecedores-cot" autoComplete="off" value={lote.fornecedor} onChange={(e) => mudaLote(a, "fornecedor", e.target.value)} placeholder={temPreco ? "qual fornecedor mandou esta cotação?" : "deixe vazio se for lista da obra"} />
                </div>
                {temPreco && (
                  <>
                    <div>
                      <label className="rotulo">Frete (R$)</label>
                      <input className="campo w-28 !py-1 text-right" inputMode="decimal" value={lote.frete} onChange={(e) => mudaLote(a, "frete", e.target.value)} placeholder="0,00" />
                    </div>
                    <div>
                      <label className="rotulo">Desconto (R$)</label>
                      <input className="campo w-28 !py-1 text-right" inputMode="decimal" value={lote.desconto} onChange={(e) => mudaLote(a, "desconto", e.target.value)} placeholder="0,00" />
                    </div>
                  </>
                )}
                <div className="flex flex-wrap items-center gap-1 text-xs text-stone-600">
                  Marcar todos como:
                  {TIPOS_ITEM.map((t) => (
                    <button key={t.id} type="button" className="rounded border border-stone-300 px-2 py-0.5 hover:border-amber-500" onClick={() => todosTipo(a, t.id)}>{t.nome}</button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="tabela-cartoes w-full min-w-[640px] text-sm">
                  <thead>
                    <tr className="text-left text-xs text-stone-500">
                      <th className="w-6"></th>
                      <th>Descrição</th>
                      <th className="w-20">Qtde</th>
                      <th className="w-16">Un</th>
                      <th className="w-32">Categoria</th>
                      <th className="w-24">R$ unit</th>
                      {existentes && existentes.length > 0 && <th className="w-48">Item da cotação</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {lote.itens.map((it, b) => (
                      <tr key={b} className={it.incluir ? "" : "opacity-40"}>
                        <td data-label="Incluir"><input type="checkbox" checked={it.incluir} onChange={(e) => muda(a, b, "incluir", e.target.checked)} aria-label="Incluir item" /></td>
                        <td><input className="campo !py-0.5" value={it.descricao} onChange={(e) => muda(a, b, "descricao", e.target.value)} aria-label="Descrição" /></td>
                        <td data-label="Qtde"><input className={`campo !py-0.5 text-right ${it.incluir && !it.vinculo && !it.quantidade.trim() ? "!border-red-400" : ""}`} inputMode="decimal" value={it.quantidade} onChange={(e) => muda(a, b, "quantidade", e.target.value)} aria-label="Quantidade" placeholder="qtd" /></td>
                        <td data-label="Un"><input className="campo !py-0.5 uppercase" value={it.unidade} onChange={(e) => muda(a, b, "unidade", e.target.value)} aria-label="Unidade" /></td>
                        <td data-label="Categoria">
                          <select className="campo !py-0.5" value={it.tipo} onChange={(e) => muda(a, b, "tipo", e.target.value)} aria-label="Categoria">
                            {TIPOS_ITEM.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                          </select>
                        </td>
                        <td data-label="R$ unit"><input className="campo !py-0.5 text-right" inputMode="decimal" value={it.preco} onChange={(e) => muda(a, b, "preco", e.target.value)} aria-label="Preço unitário" placeholder="—" /></td>
                        {existentes && existentes.length > 0 && (
                          <td data-label="Item da cotação">
                            <select className="campo !py-0.5 text-xs" value={it.vinculo} onChange={(e) => muda(a, b, "vinculo", e.target.value)} aria-label="Item da cotação">
                              <option value="">+ item novo</option>
                              {existentes.map((x) => <option key={x.id} value={x.id}>{x.descricao}</option>)}
                            </select>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {temPreco && !lote.fornecedor.trim() && <p className="text-sm font-medium text-red-700">Não achei o nome do fornecedor nesta cotação. Digite acima qual fornecedor mandou.</p>}
            </div>
          );
        })}

        {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
        {lotes.length > 0 && (
          <button type="button" className="botao" disabled={!marcados || incluindo || semFornecedor} onClick={incluir}>
            {incluindo ? "Incluindo..." : `Incluir ${marcados} ${marcados === 1 ? "item" : "itens"} na cotação`}
          </button>
        )}
      </div>
    </details>
  );
}
