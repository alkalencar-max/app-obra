"use client";

import { useActionState, useState, useTransition, type FormEvent } from "react";
import { itemParecido } from "@/lib/extrair-itens";
import type { TipoItem } from "@/lib/orcamento";
import { criarCotacao, type Estado } from "./acoes";
import { ImportarItens, type LoteImportado } from "./importar-itens";
import { TIPOS_ITEM } from "@/lib/tipos-item";

type Opcao = { id: string; nome: string };
type PrecoImportado = { valor: string; descricao: string; quantidade: string };
type Item = { descricao: string; quantidade: string; unidade: string; tipo: TipoItem; orcamento_item_id?: string; precos?: Record<string, PrecoImportado> };
export type EtapaOrc = { id: string; nome: string; itens: { id: string; descricao: string; quantidade: number; unidade: string | null; tipo: string }[] };

const vazio = (): Item => ({ descricao: "", quantidade: "", unidade: "", tipo: "material" });

export function NovaCotacao({
  obraId,
  proximoNumero,
  apropriacoes,
  grupos,
  fornecedores,
  orcamento = [],
}: {
  obraId: string;
  proximoNumero: number;
  apropriacoes: (Opcao & { etapa_id?: string | null })[];
  grupos: Opcao[];
  fornecedores: string[];
  orcamento?: EtapaOrc[];
}) {
  const [estado, acao, salvando] = useActionState<Estado, FormData>(criarCotacao.bind(null, obraId), {});
  const [, iniciar] = useTransition();
  const [itens, setItens] = useState<Item[]>([vazio(), vazio(), vazio()]);
  // Frete e desconto lidos das cotações importadas, por fornecedor.
  const [extras, setExtras] = useState<Record<string, { frete: string; desconto: string }>>({});
  const muda = (i: number, campo: keyof Item, v: string) => setItens((l) => l.map((it, n) => (n === i ? { ...it, [campo]: v } : it)));
  const materiais = grupos.find((g) => g.nome === "MATERIAIS")?.id ?? "";
  const [etapaOrc, setEtapaOrc] = useState("");
  const [marcados, setMarcados] = useState<string[]>([]);
  const [apropriacao, setApropriacao] = useState("");
  const etapaSel = orcamento.find((e) => e.id === etapaOrc);

  // Ao escolher a apropriação, já abre a etapa do orçamento ligada a ela para puxar os itens.
  function escolherApropriacao(id: string) {
    setApropriacao(id);
    const etapa = apropriacoes.find((a) => a.id === id)?.etapa_id;
    if (etapa && orcamento.some((e) => e.id === etapa) && !marcados.length) setEtapaOrc(etapa);
  }

  // Ao escolher a etapa, sugere a apropriação ligada a ela (se ainda não tem uma escolhida).
  function escolherEtapa(id: string) {
    setEtapaOrc(id);
    setMarcados([]);
    if (!apropriacao) {
      const sugestao = apropriacoes.find((a) => a.etapa_id === id);
      if (sugestao) setApropriacao(sugestao.id);
    }
  }

  // Puxa os itens marcados do orçamento para a cotação e sugere a apropriação ligada à mesma etapa.
  const itensMarcados = (): Item[] =>
    (etapaSel?.itens ?? [])
      .filter((i) => marcados.includes(i.id))
      .map((i) => ({ descricao: i.descricao.toUpperCase(), quantidade: i.quantidade.toLocaleString("pt-BR", { useGrouping: false }), unidade: (i.unidade ?? "").toUpperCase(), tipo: (TIPOS_ITEM.some((t) => t.id === i.tipo) ? i.tipo : "material") as TipoItem, orcamento_item_id: i.id }));

  function puxar() {
    if (!etapaSel) return;
    const novos = itensMarcados();
    setItens((l) => [...l.filter((x) => x.descricao.trim()), ...novos]);
    setMarcados([]);
    if (!apropriacao) {
      const sugestao = apropriacoes.find((a) => a.etapa_id === etapaSel.id);
      if (sugestao) setApropriacao(sugestao.id);
    }
  }

  // Itens lidos dos arquivos/prints. Preço de fornecedor de um item que já está na lista entra nele (não duplica).
  function incluirImportados(lotes: LoteImportado[]) {
    setExtras((e) => {
      const novo = { ...e };
      for (const l of lotes) if (l.fornecedor && (l.frete.trim() || l.desconto.trim())) novo[l.fornecedor] = { frete: l.frete, desconto: l.desconto };
      return novo;
    });
    setItens((atual) => {
      const lista = atual.filter((x) => x.descricao.trim()).map((x) => ({ ...x, precos: { ...x.precos } }));
      for (const lote of lotes) {
        for (const i of lote.itens) {
          const preco = lote.fornecedor && i.preco.trim() ? { [lote.fornecedor]: { valor: i.preco, descricao: i.descricao, quantidade: i.quantidade } } : {};
          const igual = lote.fornecedor ? itemParecido(i.descricao, lista.map((x, n) => ({ ...x, id: String(n) }))) : null;
          if (igual && !lista[Number(igual.id)].precos?.[lote.fornecedor]) {
            const alvo = lista[Number(igual.id)];
            alvo.precos = { ...alvo.precos, ...preco };
            if (!alvo.quantidade.trim()) alvo.quantidade = i.quantidade;
          } else {
            lista.push({ descricao: i.descricao.toUpperCase(), quantidade: i.quantidade, unidade: i.unidade.toUpperCase(), tipo: i.tipo, precos: preco });
          }
        }
      }
      return lista.length ? lista : [vazio()];
    });
  }
  const comPreco = [...new Set(itens.flatMap((i) => Object.keys(i.precos ?? {})))];

  // Envia sem deixar o React limpar o formulário: se der algum erro, nada do que foi digitado se perde.
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    // Itens marcados no "Puxar itens do orçamento" entram na cotação mesmo sem clicar em "Incluir".
    if (marcados.length) {
      dados.set("itens", JSON.stringify([...itens.filter((x) => x.descricao.trim()), ...itensMarcados()]));
      puxar();
    }
    iniciar(() => acao(dados));
  }

  return (
    <form action={acao} onSubmit={enviar} className="cartao space-y-4">
      <h2 className="font-semibold">Nova cotação</h2>
      <div className="grid gap-3 sm:grid-cols-6">
        <div>
          <label className="rotulo" htmlFor="numero">Número (COT)</label>
          <input className="campo" id="numero" name="numero" inputMode="numeric" defaultValue={proximoNumero} required />
        </div>
        <div className="sm:col-span-5">
          <label className="rotulo" htmlFor="titulo">Nome da cotação</label>
          <input className="campo" id="titulo" name="titulo" placeholder="ex.: MAT RAMPA E CX DE RETARDO" required />
        </div>
        <div className="sm:col-span-3">
          <label className="rotulo" htmlFor="apropriacao_id">Apropriação (onde o gasto vai entrar)</label>
          <select className="campo" id="apropriacao_id" name="apropriacao_id" value={apropriacao} onChange={(e) => escolherApropriacao(e.target.value)}>
            <option value="">escolher depois</option>
            {apropriacoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
          </select>
        </div>
        <div className="sm:col-span-3">
          <label className="rotulo" htmlFor="grupo_id">Grupo</label>
          <select className="campo" id="grupo_id" name="grupo_id" defaultValue={materiais}>
            <option value="">sem grupo</option>
            {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
          </select>
        </div>
      </div>

      {orcamento.length > 0 && (
        <div className="rounded-md border border-dashed border-stone-300 p-3">
          <p className="rotulo">Puxar itens do orçamento</p>
          <select className="campo" value={etapaOrc} onChange={(e) => escolherEtapa(e.target.value)} aria-label="Etapa do orçamento">
            <option value="">escolha a etapa</option>
            {orcamento.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
                {e.itens.length ? ` (${e.itens.length} ${e.itens.length === 1 ? "item" : "itens"})` : " (sem itens)"}
              </option>
            ))}
          </select>
          {etapaSel && !etapaSel.itens.length && (
            <p className="mt-2 text-sm text-stone-600">
              Esta etapa ainda não tem itens no orçamento.{" "}
              <a href={`/obras/${obraId}/orcamento#etapa-${etapaSel.id}`} className="text-amber-700 underline">Incluir itens no Orçamento</a>
            </p>
          )}
          {etapaSel && etapaSel.itens.length > 0 && (
            <div className="mt-2 space-y-1">
              <label className="flex items-center gap-2 border-b border-stone-200 pb-1 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={etapaSel.itens.every((i) => marcados.includes(i.id))}
                  onChange={(e) => setMarcados(e.target.checked ? etapaSel.itens.map((i) => i.id) : [])}
                />
                <span>Selecionar todos</span>
              </label>
              {etapaSel.itens.map((i) => (
                <label key={i.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={marcados.includes(i.id)} onChange={(e) => setMarcados((m) => (e.target.checked ? [...m, i.id] : m.filter((x) => x !== i.id)))} />
                  <span className="flex-1">{i.descricao}</span>
                  <span className="text-xs text-stone-500 tabular-nums">{i.quantidade.toLocaleString("pt-BR")} {i.unidade}</span>
                </label>
              ))}
              <button type="button" className="botao-secundario py-1 text-xs" disabled={!marcados.length} onClick={puxar}>Incluir {marcados.length || ""} na cotação</button>
            </div>
          )}
        </div>
      )}

      <ImportarItens onIncluir={incluirImportados} />

      <div>
        <p className="rotulo">Itens</p>
        <div className="space-y-2">
          {itens.map((it, i) => (
            <div key={i} className="grid grid-cols-[1fr_5.5rem_4.5rem_2rem] gap-2 sm:grid-cols-[1fr_5.5rem_4.5rem_8rem_2rem]">
              <input className="campo" placeholder="Descrição (ex.: CIMENTO VOTORAN 50KG)" value={it.descricao} onChange={(e) => muda(i, "descricao", e.target.value)} aria-label="Descrição" />
              <input className="campo" placeholder="Qtde" inputMode="decimal" value={it.quantidade} onChange={(e) => muda(i, "quantidade", e.target.value)} aria-label="Quantidade" />
              <input className="campo" placeholder="Un" value={it.unidade} onChange={(e) => muda(i, "unidade", e.target.value)} aria-label="Unidade" />
              <select className="campo col-span-3 sm:col-span-1" value={it.tipo} onChange={(e) => muda(i, "tipo", e.target.value)} aria-label="Categoria">
                {TIPOS_ITEM.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
              <button type="button" className="text-stone-400 hover:text-red-600" title="Remover item" onClick={() => setItens((l) => (l.length > 1 ? l.filter((_, n) => n !== i) : l))}>
                ×
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="mt-2 text-sm text-amber-700 underline" onClick={() => setItens((l) => [...l, vazio()])}>
          + item
        </button>
        <input type="hidden" name="itens" value={JSON.stringify(itens)} />
        <input type="hidden" name="extras" value={JSON.stringify(extras)} />
        {comPreco.length > 0 && (
          <p className="mt-1 text-xs text-emerald-700">
            Preços lidos de {comPreco.join(", ")} já entram no mapa de cotações
            {Object.entries(extras).map(([f, x]) => ` · ${f}: ${x.frete.trim() ? `frete R$ ${x.frete}` : ""}${x.frete.trim() && x.desconto.trim() ? ", " : ""}${x.desconto.trim() ? `desconto R$ ${x.desconto}` : ""}`).join("")}.
          </p>
        )}
      </div>

      <div>
        <p className="rotulo">Fornecedores para cotar</p>
        <div className="grid gap-2 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <input key={n} className="campo" name="fornecedor" list="fornecedores-cot" autoComplete="off" placeholder={`Fornecedor ${n}`} />
          ))}
        </div>
        <datalist id="fornecedores-cot">
          {fornecedores.map((f) => <option key={f} value={f} />)}
        </datalist>
        <p className="mt-1 text-xs text-stone-500">Dá para incluir mais fornecedores depois, no mapa de cotações.</p>
      </div>

      {estado.erro && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700">{estado.erro}</p>}
      <button className="botao" disabled={salvando}>{salvando ? "Criando..." : "Criar cotação"}</button>
    </form>
  );
}
