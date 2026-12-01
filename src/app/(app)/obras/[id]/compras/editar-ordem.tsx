"use client";

import { useActionState, useState } from "react";
import { reais } from "@/lib/formato";
import { excluirOrdem, renomearOrdem, type EstadoOrdem } from "./acoes-ordem";

export type VinculosOrdem = {
  temPedido: boolean;
  recebido: boolean;
  aPagar: { n: number; total: number };
  pagos: { n: number; total: number };
};

export function EditarOrdem({
  obraId,
  cotacaoId,
  numero,
  titulo,
  vinculos: v,
}: {
  obraId: string;
  cotacaoId: string;
  numero: number;
  titulo: string;
  vinculos: VinculosOrdem;
}) {
  const [estado, acao, salvando] = useActionState<EstadoOrdem, FormData>(renomearOrdem.bind(null, obraId, cotacaoId), {});
  const [aberto, setAberto] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [apagarPagos, setApagarPagos] = useState(false);
  const sigla = v.temPedido ? "PED" : "COT";

  return (
    <details className="cartao print:hidden" open={aberto} onToggle={(e) => setAberto(e.currentTarget.open)}>
      <summary className="cursor-pointer text-sm font-semibold">Corrigir número ou nome / excluir {sigla}{numero}</summary>

      <form action={acao} className="mt-3 grid gap-3 text-sm sm:grid-cols-6">
        <div>
          <label className="rotulo" htmlFor="ordem_numero">Número</label>
          <input className="campo" id="ordem_numero" name="numero" type="number" min={1} step={1} defaultValue={numero} required />
        </div>
        <div className="sm:col-span-4">
          <label className="rotulo" htmlFor="ordem_titulo">Nome</label>
          <input className="campo" id="ordem_titulo" name="titulo" defaultValue={titulo} required />
        </div>
        <div className="flex items-end">
          <button className="botao-secundario" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
        </div>
        {v.temPedido && (
          <p className="text-xs text-stone-500 sm:col-span-6">
            O número vale para a cotação e para o pedido. As parcelas no financeiro passam a mostrar o número e o nome novos.
          </p>
        )}
        {estado.erro && <p className="text-sm text-red-700 sm:col-span-6">{estado.erro}</p>}
        {estado.ok && <p className="text-sm text-emerald-700 sm:col-span-6">{estado.ok}</p>}
      </form>

      <div className="mt-4 border-t border-stone-200 pt-3 text-sm">
        {!confirmando ? (
          <button type="button" onClick={() => setConfirmando(true)} className="text-red-700 underline">
            Excluir {sigla}{numero}
          </button>
        ) : (
          <form action={excluirOrdem.bind(null, obraId, cotacaoId)} className="space-y-2 rounded-md border border-red-200 bg-red-50 p-3">
            <p className="font-semibold text-red-800">Excluir {sigla}{numero} - {titulo}?</p>
            <ul className="list-disc pl-5 text-red-900">
              <li>A cotação, os itens e os preços dos fornecedores serão apagados.</li>
              {v.temPedido && <li>O pedido de compra PED{numero} será apagado{v.recebido ? " (ele já foi marcado como recebido)" : ""}.</li>}
              {v.aPagar.n > 0 && (
                <li>
                  {v.aPagar.n === 1 ? "1 parcela a pagar" : `${v.aPagar.n} parcelas a pagar`} ({reais(v.aPagar.total)}) {v.aPagar.n === 1 ? "sairá" : "sairão"} do financeiro.
                </li>
              )}
              {v.pagos.n > 0 && (
                <li>
                  <b>Atenção:</b> {v.pagos.n === 1 ? "1 parcela já foi paga" : `${v.pagos.n} parcelas já foram pagas`} ({reais(v.pagos.total)}).{" "}
                  {v.pagos.n === 1
                    ? apagarPagos ? "Ela também será apagada do financeiro." : "Ela continua nos lançamentos, só deixa de ficar ligada a este pedido."
                    : apagarPagos ? "Elas também serão apagadas do financeiro." : "Elas continuam nos lançamentos, só deixam de ficar ligadas a este pedido."}
                </li>
              )}
            </ul>
            {v.pagos.n > 0 && (
              <label className="flex items-center gap-2 text-red-900">
                <input type="checkbox" name="apagar_pagos" value="1" checked={apagarPagos} onChange={(e) => setApagarPagos(e.target.checked)} />
                Apagar também os pagamentos já feitos
              </label>
            )}
            <p className="text-red-900">Isso não pode ser desfeito.</p>
            <div className="flex gap-2">
              <button className="botao !bg-red-700 !text-white hover:!bg-red-800">Sim, excluir</button>
              <button type="button" className="botao-secundario" onClick={() => { setConfirmando(false); setApagarPagos(false); }}>
                Cancelar
              </button>
            </div>
          </form>
        )}
      </div>
    </details>
  );
}
