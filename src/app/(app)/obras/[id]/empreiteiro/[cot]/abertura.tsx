"use client";

import { useState } from "react";
import { reais } from "@/lib/formato";

// Abertura do preço do grupo "Casa - Geral" em subitens. Cada subitem tem o seu %, e a soma precisa dar 100%
// para salvar. O valor de cada subitem é o % sobre o subtotal Casa - Geral do empreiteiro (escolhido ou menor).
export type LinhaAbertura = { id: string; descricao: string; peso: number; destino: string; ligado: boolean; etapa: string };
export type GrupoEap = { etapaId: string; etapaNome: string; itens: { id: string; descricao: string }[] };

const num = (s: string) => {
  const v = Number(s.replace(/\./g, "").replace(",", ".").replace("%", "").trim());
  return Number.isFinite(v) ? v : 0;
};
const pct = (v: number) => `${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

export function FormAbertura({
  acao,
  linhas,
  grupos,
  base,
  fornecedor,
}: {
  acao: (form: FormData) => void | Promise<void>;
  linhas: LinhaAbertura[];
  grupos: GrupoEap[];
  base: number;
  fornecedor: string | null;
}) {
  type Linha = LinhaAbertura & { chave: string; texto: string };
  const nova = (): Linha => ({ chave: crypto.randomUUID(), id: "", descricao: "", peso: 0, destino: "", ligado: false, etapa: "", texto: "" });
  const [rows, setRows] = useState<Linha[]>(() => {
    const l = linhas.map((x) => ({ ...x, chave: x.id, texto: x.peso ? String(x.peso).replace(".", ",") : "" }));
    return l.length ? l : [nova()];
  });
  const mover = (k: number, d: number) =>
    setRows((o) => {
      const j = k + d;
      if (j < 0 || j >= o.length) return o;
      const n = [...o];
      [n[k], n[j]] = [n[j], n[k]];
      return n;
    });
  const muda = (chave: string, texto: string) => setRows((o) => o.map((r) => (r.chave === chave ? { ...r, texto } : r)));
  const mudaDestino = (chave: string, destino: string) => setRows((o) => o.map((r) => (r.chave === chave ? { ...r, destino } : r)));
  // Etapa de cada linha pelo destino escolhido (item da EAP, item novo na etapa ou linha própria na etapa).
  const etapaDe = (r: Linha) => {
    if (r.destino.startsWith("i:")) return grupos.find((g) => g.itens.some((i) => i.id === r.destino.slice(2)))?.etapaNome ?? r.etapa;
    if (r.destino.startsWith("n:")) return grupos.find((g) => g.etapaId === r.destino.slice(2))?.etapaNome ?? r.etapa;
    if (r.destino.startsWith("e:")) return r.destino.slice(2);
    return r.etapa;
  };
  const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
  const estrutural = (r: Linha) => semAcento(etapaDe(r)).startsWith("ESTRUTUR") || semAcento(String(r.descricao)).startsWith("ESTRUTUR");
  const somaEstr = Math.round(rows.filter(estrutural).reduce((s, r) => s + num(r.texto), 0) * 100) / 100;
  const temEstr = rows.some(estrutural);

  const soma = Math.round(rows.reduce((s, r) => s + num(r.texto), 0) * 100) / 100;
  const falta = Math.round((100 - soma) * 100) / 100;
  const ok = Math.abs(falta) < 0.005;
  const valor = (r: Linha) => Math.round(base * num(r.texto)) / 100;

  return (
    <form action={acao} className="space-y-1 text-sm">
      <div className="grid grid-cols-[1fr_5rem_16rem_8rem_4.5rem] gap-1 text-xs font-semibold text-stone-500 max-md:hidden">
        <span>Subitem</span><span className="text-right">%</span><span>Vai para o item da EAP</span><span className="text-right">Valor</span><span />
      </div>
      {rows.map((x, k) => (
        <div key={x.chave} className="grid grid-cols-2 items-start gap-1 border-b border-stone-100 py-1 md:grid-cols-[1fr_5rem_16rem_8rem_4.5rem]">
          <input type="hidden" name="sub_id" value={x.id} />
          <textarea
            className="col-span-2 resize-none rounded border border-stone-200 px-1 py-0.5 leading-snug [field-sizing:content] md:col-span-1"
            name="sub_descricao"
            rows={1}
            defaultValue={x.descricao}
            placeholder="Descrição do subitem"
            aria-label="Subitem"
            required
          />
          <input
            className="rounded border border-stone-200 px-1 py-0.5 text-right tabular-nums"
            name="sub_peso"
            value={x.texto}
            inputMode="decimal"
            placeholder="%"
            aria-label="%"
            onChange={(e) => muda(x.chave, e.target.value)}
          />
          <select className={`col-span-2 rounded border px-1 py-0.5 text-xs md:col-span-1 ${x.ligado ? "border-emerald-300 bg-emerald-50" : "border-amber-300"}`} name="sub_destino" defaultValue={x.destino} aria-label="Item da EAP" required onChange={(e) => mudaDestino(x.chave, e.target.value)}>
            {!x.id && <option value="">escolha o item da EAP…</option>}
            {x.id && !x.ligado && <option value={`e:${x.etapa}`}>sem vínculo: linha própria em {x.etapa}</option>}
            {grupos.map((g) => (
              <optgroup key={g.etapaId} label={g.etapaNome}>
                {g.itens.map((i) => <option key={i.id} value={`i:${i.id}`}>{i.descricao}</option>)}
                <option value={`n:${g.etapaId}`}>+ criar item novo em {g.etapaNome}</option>
              </optgroup>
            ))}
          </select>
          <span className="py-0.5 text-right text-xs tabular-nums">{base && num(x.texto) ? reais(valor(x)) : ""}</span>
          <span className="flex items-center justify-end gap-1 py-0.5">
            <button type="button" className="px-0.5 text-stone-500 hover:text-stone-900 disabled:opacity-30" title="Mover para cima" aria-label="Mover para cima" disabled={k === 0} onClick={() => mover(k, -1)}>▲</button>
            <button type="button" className="px-0.5 text-stone-500 hover:text-stone-900 disabled:opacity-30" title="Mover para baixo" aria-label="Mover para baixo" disabled={k === rows.length - 1} onClick={() => mover(k, 1)}>▼</button>
            <button type="button" className="px-0.5 text-red-600 hover:text-red-800" title="Excluir subitem" aria-label="Excluir subitem" onClick={() => setRows((o) => o.filter((r) => r.chave !== x.chave))}>✕</button>
          </span>
        </div>
      ))}
      <button type="button" className="botao-secundario !py-1 text-xs" onClick={() => setRows((o) => [...o, nova()])}>+ Incluir subitem</button>
      {temEstr && (
        <div className="grid grid-cols-2 gap-1 border-t border-stone-300 bg-stone-50 py-1 font-semibold md:grid-cols-[1fr_5rem_16rem_8rem_4.5rem]">
          <span>Subtotal fase estrutural</span>
          <span className="text-right tabular-nums">{pct(somaEstr)}</span>
          <span />
          <span className="text-right tabular-nums">{base ? reais(Math.round(base * somaEstr) / 100) : "—"}</span>
          <span />
        </div>
      )}
      <div className="grid grid-cols-2 gap-1 border-t-2 border-stone-300 py-1 font-bold md:grid-cols-[1fr_5rem_16rem_8rem_4.5rem]">
        <span>Total geral {fornecedor ? <span className="text-xs font-normal text-stone-500">(subtotal Casa - Geral de {fornecedor}: {reais(base)})</span> : null}</span>
        <span className={`text-right tabular-nums ${ok ? "text-emerald-700" : "text-red-700"}`}>{pct(soma)}</span>
        <span className={`text-xs font-semibold ${ok ? "text-emerald-700" : "text-red-700"}`}>{ok ? "✓ 100% distribuído" : falta > 0 ? `faltam ${pct(falta)}` : `passou ${pct(-falta)}`}</span>
        <span className="text-right tabular-nums">{base ? reais(Math.round(base * soma) / 100) : "—"}</span>
        <span />
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button className="botao" disabled={!ok} title={ok ? undefined : "A abertura precisa somar 100%"}>Salvar abertura</button>
        <span className="text-xs text-stone-500">
          Só o grupo Casa - Geral é aberto aqui; os demais elementos vão direto para a etapa de cada um. Verde = ligado a um item da EAP. ▲▼ mudam a ordem e ✕ tira a linha; tudo só vale depois de salvar.
        </span>
      </div>
    </form>
  );
}
