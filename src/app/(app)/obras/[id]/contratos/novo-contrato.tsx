"use client";

import { useActionState } from "react";
import { criarContrato } from "./acoes";

type Opcao = { id: string; nome: string };

export function NovoContrato({ obraId, apropriacoes, empreiteiros }: { obraId: string; apropriacoes: Opcao[]; empreiteiros: string[] }) {
  const [estado, acao, salvando] = useActionState(criarContrato.bind(null, obraId), {});
  return (
    <form action={acao} className="cartao grid gap-3 sm:grid-cols-6">
      <h2 className="sm:col-span-6">Novo contrato de empreiteiro</h2>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="empreiteiro">Empreiteiro</label>
        <input className="campo" id="empreiteiro" name="empreiteiro" list="lista-empreiteiros" autoComplete="off" required />
        <datalist id="lista-empreiteiros">{empreiteiros.map((f) => <option key={f} value={f} />)}</datalist>
      </div>
      <div className="sm:col-span-4">
        <label className="rotulo" htmlFor="objeto">Objeto (serviço contratado)</label>
        <input className="campo" id="objeto" name="objeto" placeholder="ex.: MÃO DE OBRA DE ALVENARIA E REBOCO" required />
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="retencao_pct">Retenção / caução (%)</label>
        <input className="campo" id="retencao_pct" name="retencao_pct" inputMode="decimal" placeholder="0" />
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="apropriacao_id">Apropriação (para o financeiro)</label>
        <select className="campo" id="apropriacao_id" name="apropriacao_id" defaultValue="">
          <option value="">—</option>
          {apropriacoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
      </div>
      <div className="flex items-end gap-3 sm:col-span-2">
        <button className="botao" disabled={salvando}>{salvando ? "Criando…" : "Criar contrato"}</button>
        {estado.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
      </div>
    </form>
  );
}
