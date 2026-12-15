"use client";

import Link from "next/link";
import { useActionState, useRef } from "react";
import { CampoBoleto } from "../campo-boleto";
import { bmDaData } from "@/lib/formato";
import { atualizarLancamento, type EstadoLancamento } from "../../acoes";

type Opcao = { id: string; nome: string };
export type LancamentoEdicao = {
  id: string;
  data: string;
  vencimento: string | null;
  linha_digitavel: string | null;
  valor: number;
  descricao: string;
  obs: string | null;
  status: "pago" | "a_pagar";
  apropriacao_id: string;
  grupo_id: string | null;
  fornecedor: string;
  medicao: number | null;
  pedido: boolean;
};

export function EditarLancamento({
  obraId,
  lancamento: l,
  apropriacoes,
  grupos,
  fornecedores,
  voltar,
  bmInicio,
}: {
  obraId: string;
  lancamento: LancamentoEdicao;
  apropriacoes: Opcao[];
  grupos: Opcao[];
  fornecedores: string[];
  voltar: string;
  bmInicio: string | null;
}) {
  const [estado, acao, salvando] = useActionState<EstadoLancamento, FormData>(atualizarLancamento.bind(null, obraId, l.id), {});
  const form = useRef<HTMLFormElement>(null);
  const preencher = (campo: string, valor: string) => {
    const el = form.current?.elements.namedItem(campo) as HTMLInputElement | null;
    if (el) el.value = valor;
  };
  const destino = voltar === "a-pagar" ? `/obras/${obraId}/a-pagar` : `/obras/${obraId}/lancamentos`;

  return (
    <form ref={form} action={acao} className="cartao grid gap-3 sm:grid-cols-6">
      <h2 className="sm:col-span-6">Editar lançamento</h2>
      <input type="hidden" name="voltar" value={voltar} />
      {l.pedido && (
        <p className="text-xs text-stone-500 sm:col-span-6">Esta é uma parcela de pedido de compra. Alterar aqui muda só o financeiro, não o pedido.</p>
      )}
      <div>
        <label className="rotulo" htmlFor="data">Data</label>
        <input className="campo" id="data" name="data" type="date" defaultValue={l.data} required onChange={(e) => e.target.value && preencher("medicao", String(bmDaData(e.target.value, bmInicio)))} />
      </div>
      <div>
        <label className="rotulo" htmlFor="vencimento">Vencimento</label>
        <input className="campo" id="vencimento" name="vencimento" type="date" defaultValue={l.vencimento ?? ""} />
      </div>
      <div>
        <label className="rotulo" htmlFor="valor">Valor (R$)</label>
        <input
          className="campo"
          id="valor"
          name="valor"
          inputMode="decimal"
          defaultValue={Number(l.valor).toLocaleString("pt-BR", { minimumFractionDigits: 2, useGrouping: false })}
          required
        />
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="fornecedor">Fornecedor</label>
        <input className="campo" id="fornecedor" name="fornecedor" list="lista-fornecedores" autoComplete="off" defaultValue={l.fornecedor} />
        <datalist id="lista-fornecedores">
          {fornecedores.map((f) => <option key={f} value={f} />)}
        </datalist>
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="descricao">Pedido / breve descrição</label>
        <input className="campo" id="descricao" name="descricao" defaultValue={l.descricao} />
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="apropriacao_id">Apropriação</label>
        <select className="campo" id="apropriacao_id" name="apropriacao_id" required defaultValue={l.apropriacao_id}>
          {apropriacoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="grupo_id">Grupo</label>
        <select className="campo" id="grupo_id" name="grupo_id" defaultValue={l.grupo_id ?? ""}>
          <option value="">—</option>
          {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="medicao" title="Boletim de medição: segue o mês da data">BM</label>
        <input className="campo" id="medicao" name="medicao" inputMode="numeric" defaultValue={l.medicao ?? ""} />
      </div>
      <div>
        <label className="rotulo" htmlFor="status">Situação</label>
        <select className="campo" id="status" name="status" defaultValue={l.status}>
          <option value="pago">Pago</option>
          <option value="a_pagar">A pagar</option>
        </select>
      </div>
      <div className="sm:col-span-6">
        <CampoBoleto
          inicial={l.linha_digitavel}
          onLido={(b) => {
            if (b.valor != null) preencher("valor", b.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, useGrouping: false }));
            if (b.vencimento) preencher("vencimento", b.vencimento);
          }}
        />
      </div>
      <div className="sm:col-span-5">
        <label className="rotulo" htmlFor="obs">Obs</label>
        <input className="campo" id="obs" name="obs" defaultValue={l.obs ?? ""} />
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-6">
        <button className="botao" disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
        <Link href={destino} className="botao-secundario">Cancelar</Link>
        {estado.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
      </div>
    </form>
  );
}
