"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export type CotacaoRelatorio = { id: string; numero: number; titulo: string; data: string; situacao: string; fornecedores: number };

// Escolhe a obra e marca as cotações que vão no relatório de aprovação do proprietário.
export function SelecionarCotacoes({ obras, obraId, cotacoes }: { obras: { id: string; nome: string }[]; obraId: string; cotacoes: CotacaoRelatorio[] }) {
  const router = useRouter();
  const [marcadas, setMarcadas] = useState<string[]>([]);
  const todas = cotacoes.length > 0 && marcadas.length === cotacoes.length;
  const alternar = (id: string) => setMarcadas((m) => (m.includes(id) ? m.filter((x) => x !== id) : [...m, id]));

  return (
    <form action="/aprovacoes/relatorio" method="get" target="_blank" className="space-y-3 text-sm">
      <div className="max-w-sm">
        <label className="rotulo" htmlFor="obra">Obra</label>
        <select
          className="campo"
          id="obra"
          name="obra"
          value={obraId}
          onChange={(e) => { setMarcadas([]); router.push(e.target.value ? `/aprovacoes?obra=${e.target.value}#relatorio` : "/aprovacoes#relatorio"); }}
        >
          <option value="">escolha a obra</option>
          {obras.map((o) => <option key={o.id} value={o.id}>{o.nome}</option>)}
        </select>
      </div>
      {obraId && cotacoes.length === 0 && <p className="text-stone-600">Esta obra não tem cotações.</p>}
      {cotacoes.length > 0 && (
        <>
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th className="w-8"><input type="checkbox" aria-label="Marcar todas" checked={todas} onChange={() => setMarcadas(todas ? [] : cotacoes.map((c) => c.id))} /></th>
                <th>Nº</th><th>Data</th><th>Descrição</th><th className="text-center">Fornecedores</th><th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {cotacoes.map((c) => (
                <tr key={c.id} className="cursor-pointer" onClick={() => alternar(c.id)}>
                  <td><input type="checkbox" name="c" value={c.id} checked={marcadas.includes(c.id)} onChange={() => alternar(c.id)} onClick={(e) => e.stopPropagation()} aria-label={`COT${c.numero}`} /></td>
                  <td className="whitespace-nowrap font-medium">COT{c.numero}</td>
                  <td data-label="Data" className="whitespace-nowrap">{c.data.slice(0, 10).split("-").reverse().join("/")}</td>
                  <td data-label="Descrição">{c.titulo}</td>
                  <td data-label="Fornecedores" className="text-center tabular-nums">{c.fornecedores}</td>
                  <td data-label="Situação">{c.situacao}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center gap-3">
            <button className="botao" disabled={marcadas.length === 0}>Gerar relatório para o cliente{marcadas.length ? ` (${marcadas.length})` : ""}</button>
            <span className="text-xs text-stone-500">Abre o resumo em outra aba, pronto para salvar em PDF.</span>
          </div>
        </>
      )}
    </form>
  );
}
