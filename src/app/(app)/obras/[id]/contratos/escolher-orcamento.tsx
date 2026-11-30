"use client";

import { useState } from "react";
import { reais } from "@/lib/formato";

export type EtapaOrcamento = {
  id: string;
  nome: string;
  apropriacao_id: string | null;
  itens: { id: string; descricao: string; tipo: string; quantidade: number; unidade: string | null; custo_unitario: number; total: number; noContrato: boolean }[];
};

// Lista as etapas do orçamento com os itens; marca os serviços para virarem a planilha do contrato.
// Manda os ids marcados no campo "itens_orcamento" do formulário em volta.
export function EscolherOrcamento({ etapas, aoMudar }: { etapas: EtapaOrcamento[]; aoMudar?: (etapasMarcadas: EtapaOrcamento[]) => void }) {
  const [marcados, setMarcados] = useState<string[]>([]);
  const [soServicos, setSoServicos] = useState(true);
  const visiveis = etapas
    .map((e) => ({ ...e, itens: e.itens.filter((i) => !soServicos || i.tipo === "servico") }))
    .filter((e) => e.itens.length > 0);

  function mudar(novos: string[]) {
    setMarcados(novos);
    aoMudar?.(etapas.filter((e) => e.itens.some((i) => novos.includes(i.id))));
  }
  const alternar = (ids: string[], ligar: boolean) => mudar(ligar ? [...new Set([...marcados, ...ids])] : marcados.filter((m) => !ids.includes(m)));
  const total = etapas.flatMap((e) => e.itens).filter((i) => marcados.includes(i.id)).reduce((s, i) => s + i.total, 0);

  if (etapas.every((e) => e.itens.length === 0)) {
    return <p className="text-sm text-stone-500">O orçamento desta obra ainda não tem itens. Cadastre na aba Orçamento ou digite os itens depois.</p>;
  }

  return (
    <div className="space-y-2 text-sm">
      <input type="hidden" name="itens_orcamento" value={JSON.stringify(marcados)} />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={soServicos} onChange={(e) => setSoServicos(e.target.checked)} />
          Mostrar só serviços (mão de obra)
        </label>
        <span className="ml-auto text-stone-600">
          {marcados.length} {marcados.length === 1 ? "item marcado" : "itens marcados"} · <b className="tabular-nums">{reais(total)}</b>
        </span>
      </div>
      {visiveis.length === 0 && <p className="text-stone-500">Nenhum serviço no orçamento. Desmarque &quot;só serviços&quot; para ver os outros itens.</p>}
      <div className="max-h-80 space-y-1 overflow-auto rounded border border-stone-200 p-2">
        {visiveis.map((e) => {
          const ids = e.itens.map((i) => i.id);
          const todos = ids.every((id) => marcados.includes(id));
          return (
            <details key={e.id} open={visiveis.length <= 3}>
              <summary className="flex cursor-pointer items-center gap-2 py-1 font-medium">
                <input type="checkbox" checked={todos} onChange={(ev) => alternar(ids, ev.target.checked)} onClick={(ev) => ev.stopPropagation()} aria-label={`Marcar etapa ${e.nome}`} />
                {e.nome} <span className="text-xs font-normal text-stone-500">({e.itens.length})</span>
              </summary>
              <ul className="ml-6 space-y-0.5">
                {e.itens.map((i) => (
                  <li key={i.id}>
                    <label className="flex items-center gap-2">
                      <input type="checkbox" checked={marcados.includes(i.id)} onChange={(ev) => alternar([i.id], ev.target.checked)} />
                      <span className="flex-1">{i.descricao}{i.noContrato && <span className="ml-1 text-xs text-amber-700">(já em contrato)</span>}</span>
                      <span className="whitespace-nowrap text-xs text-stone-500 tabular-nums">{i.quantidade.toLocaleString("pt-BR")} {i.unidade} × {reais(i.custo_unitario)}</span>
                      <span className="w-24 text-right tabular-nums">{reais(i.total)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </div>
  );
}
