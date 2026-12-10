"use client";

import { useActionState, useState, type ReactNode } from "react";
import { reais } from "@/lib/formato";
import { excluirOrdem, renomearOrdem, salvarEtapaOrdem, type EstadoOrdem } from "./acoes-ordem";

export type VinculosOrdem = {
  temPedido: boolean;
  recebido: boolean;
  aPagar: { n: number; total: number };
  pagos: { n: number; total: number };
};

type Opcao = { id: string; nome: string };
type Painel = "nome" | "etapa" | "itens" | "excluir" | null;

// Barra "Editar" da cotação/pedido: um botão para cada coisa (nome e número, etapa, itens, excluir).
// Cada botão abre só o seu quadro, com Salvar e Fechar.
export function EditarOrdem({
  obraId,
  cotacaoId,
  numero,
  titulo,
  data,
  apropriacaoId,
  grupoId,
  apropriacoes,
  grupos,
  vinculos: v,
  itens,
  itensBloqueados,
  abrirItens = false,
}: {
  obraId: string;
  cotacaoId: string;
  numero: number;
  titulo: string;
  data?: string | null;
  apropriacaoId: string | null;
  grupoId: string | null;
  apropriacoes: Opcao[];
  grupos: Opcao[];
  vinculos: VinculosOrdem;
  itens?: ReactNode; // lista de itens editável (só cotação aberta)
  itensBloqueados?: string; // por que não dá para mexer nos itens agora
  abrirItens?: boolean; // cotação nova, sem itens: já abre o quadro de itens
}) {
  const [painel, setPainel] = useState<Painel>(abrirItens && itens ? "itens" : null);
  const sigla = v.temPedido ? "PED" : "COT";
  const etapaNome = apropriacoes.find((a) => a.id === apropriacaoId)?.nome;
  const grupoNome = grupos.find((g) => g.id === grupoId)?.nome;
  const alternar = (p: Exclude<Painel, null>) => setPainel((atual) => (atual === p ? null : p));
  const ativo = (p: Painel) => (painel === p ? " !border-stone-900 !bg-stone-900 !text-white" : "");

  return (
    <section className="cartao space-y-3 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm">
          <p className="font-semibold">
            Editar {sigla}{numero} - {titulo}
          </p>
          <p className="text-xs text-stone-600">
            Etapa: <b>{etapaNome ?? "sem etapa"}</b> · Grupo: <b>{grupoNome ?? "sem grupo"}</b>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={"botao-mini-neutro" + ativo("nome")} onClick={() => alternar("nome")}>
            ✎ Nome e número
          </button>
          <button type="button" className={"botao-mini" + ativo("etapa")} onClick={() => alternar("etapa")}>
            ⇄ Mudar etapa
          </button>
          {(itens || itensBloqueados) && (
            <button type="button" className={"botao-mini-neutro" + ativo("itens")} onClick={() => alternar("itens")}>
              ☰ Itens
            </button>
          )}
          <button type="button" className={"botao-mini-perigo" + (painel === "excluir" ? " !bg-red-700 !text-white" : "")} onClick={() => alternar("excluir")}>
            🗑 Excluir
          </button>
        </div>
      </div>

      {painel === "nome" && <PainelNome obraId={obraId} cotacaoId={cotacaoId} numero={numero} titulo={titulo} data={data} temPedido={v.temPedido} fechar={() => setPainel(null)} />}
      {painel === "etapa" && (
        <PainelEtapa
          obraId={obraId}
          cotacaoId={cotacaoId}
          apropriacaoId={apropriacaoId}
          grupoId={grupoId}
          apropriacoes={apropriacoes}
          grupos={grupos}
          temPedido={v.temPedido}
          fechar={() => setPainel(null)}
        />
      )}
      {painel === "itens" && (
        <div className="border-t border-stone-200 pt-3">
          {itens ?? <p className="text-sm text-stone-600">{itensBloqueados}</p>}
          <div className="mt-3 flex justify-end">
            <button type="button" className="botao-secundario !py-1 text-xs" onClick={() => setPainel(null)}>Fechar</button>
          </div>
        </div>
      )}
      {painel === "excluir" && <PainelExcluir obraId={obraId} cotacaoId={cotacaoId} numero={numero} titulo={titulo} sigla={sigla} v={v} fechar={() => setPainel(null)} />}
    </section>
  );
}

function Mensagem({ estado }: { estado: EstadoOrdem }) {
  if (estado.erro) return <p className="text-sm text-red-700 sm:col-span-6">{estado.erro}</p>;
  if (estado.ok) return <p className="text-sm text-emerald-700 sm:col-span-6">{estado.ok}</p>;
  return null;
}

function PainelNome({ obraId, cotacaoId, numero, titulo, data, temPedido, fechar }: { obraId: string; cotacaoId: string; numero: number; titulo: string; data?: string | null; temPedido: boolean; fechar: () => void }) {
  const [estado, acao, salvando] = useActionState<EstadoOrdem, FormData>(renomearOrdem.bind(null, obraId, cotacaoId), {});
  return (
    <form action={acao} className="grid gap-3 border-t border-stone-200 pt-3 text-sm sm:grid-cols-6">
      <div>
        <label className="rotulo" htmlFor="ordem_numero">Número</label>
        <input className="campo" id="ordem_numero" name="numero" type="number" min={1} step={1} defaultValue={numero} required />
      </div>
      <div className={data ? "sm:col-span-3" : "sm:col-span-5"}>
        <label className="rotulo" htmlFor="ordem_titulo">Nome</label>
        <input className="campo" id="ordem_titulo" name="titulo" defaultValue={titulo} required />
      </div>
      {data && (
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="ordem_data">Data da cotação</label>
          <input className="campo" id="ordem_data" name="data" type="date" defaultValue={data} />
        </div>
      )}
      {temPedido && (
        <p className="text-xs text-stone-500 sm:col-span-6">
          O número vale para a cotação e para o pedido. As parcelas no financeiro passam a mostrar o número e o nome novos.
        </p>
      )}
      <Mensagem estado={estado} />
      <div className="flex gap-2 sm:col-span-6">
        <button className="botao" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
        <button type="button" className="botao-secundario" onClick={fechar}>Fechar</button>
      </div>
    </form>
  );
}

function PainelEtapa({
  obraId,
  cotacaoId,
  apropriacaoId,
  grupoId,
  apropriacoes,
  grupos,
  temPedido,
  fechar,
}: {
  obraId: string;
  cotacaoId: string;
  apropriacaoId: string | null;
  grupoId: string | null;
  apropriacoes: Opcao[];
  grupos: Opcao[];
  temPedido: boolean;
  fechar: () => void;
}) {
  const [estado, acao, salvando] = useActionState<EstadoOrdem, FormData>(salvarEtapaOrdem.bind(null, obraId, cotacaoId), {});
  return (
    <form action={acao} className="grid gap-3 border-t border-stone-200 pt-3 text-sm sm:grid-cols-6">
      <div className="sm:col-span-4">
        <label className="rotulo" htmlFor="ordem_apropriacao">Etapa (apropriação: onde o gasto entra)</label>
        <select className="campo" id="ordem_apropriacao" name="apropriacao_id" defaultValue={apropriacaoId ?? ""} required={temPedido}>
          <option value="">escolha</option>
          {apropriacoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="ordem_grupo">Grupo</label>
        <select className="campo" id="ordem_grupo" name="grupo_id" defaultValue={grupoId ?? ""}>
          <option value="">sem grupo</option>
          {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
        </select>
      </div>
      {temPedido && (
        <p className="text-xs text-stone-500 sm:col-span-6">
          Pode mudar a qualquer momento. As parcelas deste pedido no financeiro (a pagar e já pagas) vão junto para a etapa nova.
        </p>
      )}
      <Mensagem estado={estado} />
      <div className="flex gap-2 sm:col-span-6">
        <button className="botao" disabled={salvando}>{salvando ? "Salvando…" : "Salvar etapa"}</button>
        <button type="button" className="botao-secundario" onClick={fechar}>Fechar</button>
      </div>
    </form>
  );
}

function PainelExcluir({ obraId, cotacaoId, numero, titulo, sigla, v, fechar }: { obraId: string; cotacaoId: string; numero: number; titulo: string; sigla: string; v: VinculosOrdem; fechar: () => void }) {
  const [apagarPagos, setApagarPagos] = useState(false);
  return (
    <form action={excluirOrdem.bind(null, obraId, cotacaoId)} className="space-y-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm">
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
        <button type="button" className="botao-secundario" onClick={() => { setApagarPagos(false); fechar(); }}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
