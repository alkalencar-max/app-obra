"use client";

import { useActionState, useState } from "react";
import { excluirObra, type EstadoExcluirObra } from "@/app/(app)/cadastros/acoes";

// Botão de excluir obra com confirmação (digitar o nome). Se a obra já tem dados, explica por que não dá e sugere arquivar.
export function ExcluirObra({ obraId, nome, vinculos, voltar }: { obraId: string; nome: string; vinculos: string[]; voltar: "cadastros" | "inicio" }) {
  const [estado, acao, excluindo] = useActionState<EstadoExcluirObra, FormData>(excluirObra.bind(null, obraId), {});
  const [aberto, setAberto] = useState(false);

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)} className="botao-mini-perigo">
        Excluir obra
      </button>
    );
  }

  if (vinculos.length) {
    return (
      <div className="w-full basis-full space-y-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-stone-800">
        <p className="font-semibold">{nome} não pode ser excluída</p>
        <p>
          Ela já tem {vinculos.join(", ")}. Excluir apagaria tudo isso junto. Para tirá-la da lista de obras ativas, mude a
          situação para <b>Concluída</b>: ela vai para &quot;Obras concluídas&quot; na tela inicial e os dados ficam guardados.
        </p>
        <button type="button" className="botao-secundario" onClick={() => setAberto(false)}>Entendi</button>
      </div>
    );
  }

  return (
    <form action={acao} className="w-full basis-full space-y-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm">
      <input type="hidden" name="voltar" value={voltar} />
      <p className="font-semibold text-red-800">Excluir a obra {nome}?</p>
      <p className="text-red-900">Ela ainda não tem lançamentos, compras, contratos nem orçamento com valor. Isso não pode ser desfeito.</p>
      <label className="block text-red-900" htmlFor={`confirmar-${obraId}`}>Para confirmar, digite o nome da obra:</label>
      <input id={`confirmar-${obraId}`} name="confirmacao" className="campo" autoComplete="off" placeholder={nome} required />
      {estado.erro && <p className="text-red-700">{estado.erro}</p>}
      <div className="flex flex-wrap gap-2">
        <button className="botao !bg-red-700 !text-white hover:!bg-red-800" disabled={excluindo}>{excluindo ? "Excluindo…" : "Sim, excluir"}</button>
        <button type="button" className="botao-secundario" onClick={() => setAberto(false)}>Cancelar</button>
      </div>
    </form>
  );
}
