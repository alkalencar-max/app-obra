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
  apropriacaoPadrao,
  grupoPadrao,
  hoje,
  precisaApropriacao,
  apropriacoesDosItens,
}: {
  obraId: string;
  contratoId: string;
  medicaoId: string;
  apropriacoes: Opcao[];
  apropriacaoPadrao: string;
  grupoPadrao: string;
  hoje: string;
  precisaApropriacao: boolean;
  apropriacoesDosItens: string[];
}) {
  const [estado, acao, salvando] = useActionState(gerarPagamento.bind(null, obraId, contratoId, medicaoId), {});
  if (estado.ok) return <p className="cartao text-sm text-emerald-700">✓ Lançado em A pagar.</p>;
  return (
    <form action={acao} className="cartao grid gap-3 sm:grid-cols-5 print:hidden">
      <h2 className="sm:col-span-5">Lançar no financeiro</h2>
      <p className="text-sm text-stone-600 sm:col-span-5">Salve a medição antes. O valor líquido entra em A pagar com o empreiteiro como fornecedor, no grupo serviços do empreiteiro, dividido pela etapa/apropriação de cada item.</p>
      <div>
        <label className="rotulo" htmlFor="vencimento">Vencimento</label>
        <input className="campo" type="date" id="vencimento" name="vencimento" defaultValue={hoje} required />
      </div>
      <div className="sm:col-span-4">
        {precisaApropriacao ? (
          <>
            <label className="rotulo" htmlFor="pg_apropriacao">Apropriação dos itens sem etapa</label>
            <select className="campo" id="pg_apropriacao" name="apropriacao_id" defaultValue={apropriacaoPadrao} required>
              <option value="" disabled>Escolha…</option>
              {apropriacoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
            </select>
          </>
        ) : (
          <>
            <span className="rotulo">Apropriação</span>
            <p className="text-sm text-stone-700">{apropriacoesDosItens.length > 1 ? "Dividida por etapa: " : ""}{apropriacoesDosItens.join(", ")}</p>
          </>
        )}
        <input type="hidden" name="grupo_id" value={grupoPadrao} />
      </div>
      <div className="flex items-center gap-3 sm:col-span-5">
        <button className="botao" disabled={salvando}>{salvando ? "Lançando…" : "Lançar em A pagar"}</button>
        {estado.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
      </div>
    </form>
  );
}
