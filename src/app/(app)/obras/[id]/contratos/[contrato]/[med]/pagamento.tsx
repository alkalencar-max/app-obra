"use client";

import { useActionState } from "react";
import { gerarPagamento } from "../../acoes";

type Opcao = { id: string; nome: string };

// Joga o líquido da medição em "A pagar" (lançamento a pagar com o empreiteiro como fornecedor).
export function Pagamento({
  obraId,
  contratoId,
  medicaoId,
  apropriacoes,
  grupos,
  apropriacaoPadrao,
  grupoPadrao,
  bmPadrao,
  hoje,
}: {
  obraId: string;
  contratoId: string;
  medicaoId: string;
  apropriacoes: Opcao[];
  grupos: Opcao[];
  apropriacaoPadrao: string;
  grupoPadrao: string;
  bmPadrao: number;
  hoje: string;
}) {
  const [estado, acao, salvando] = useActionState(gerarPagamento.bind(null, obraId, contratoId, medicaoId), {});
  if (estado.ok) return <p className="cartao text-sm text-emerald-700">✓ Lançado em A pagar.</p>;
  return (
    <form action={acao} className="cartao grid gap-3 sm:grid-cols-5 print:hidden">
      <h2 className="sm:col-span-5">Lançar no financeiro</h2>
      <p className="text-sm text-stone-600 sm:col-span-5">Salve a medição antes. O valor líquido entra em A pagar com o empreiteiro como fornecedor.</p>
      <div>
        <label className="rotulo" htmlFor="vencimento">Vencimento</label>
        <input className="campo" type="date" id="vencimento" name="vencimento" defaultValue={hoje} required />
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="pg_apropriacao">Apropriação</label>
        <select className="campo" id="pg_apropriacao" name="apropriacao_id" defaultValue={apropriacaoPadrao} required>
          <option value="" disabled>Escolha…</option>
          {apropriacoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="pg_grupo">Grupo</label>
        <select className="campo" id="pg_grupo" name="grupo_id" defaultValue={grupoPadrao}>
          <option value="">—</option>
          {grupos.map((g) => <option key={g.id} value={g.id}>{g.nome}</option>)}
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="pg_bm">Nº medição de custo (BM)</label>
        <input className="campo" id="pg_bm" name="bm" inputMode="numeric" defaultValue={bmPadrao} />
      </div>
      <div className="flex items-center gap-3 sm:col-span-5">
        <button className="botao" disabled={salvando}>{salvando ? "Lançando…" : "Lançar em A pagar"}</button>
        {estado.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
      </div>
    </form>
  );
}
