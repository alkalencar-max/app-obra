"use client";

import { useActionState, useState } from "react";
import { renomearEtapa } from "./acoes";

// Botão "renomear" ao lado do nome da etapa; abre um campo para trocar o nome.
export function NomeEtapa({ obraId, id, nome }: { obraId: string; id: string; nome: string }) {
  const [editando, setEditando] = useState(false);
  const [estado, enviar, enviando] = useActionState(async (antes: unknown, form: FormData) => {
    const r = await renomearEtapa(obraId, antes, form);
    if (r.nome) setEditando(false);
    return r;
  }, {});

  if (!editando)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" onClick={() => setEditando(true)} className="text-amber-700 underline">✎ Renomear etapa</button>
        {estado.nome && <span className="text-emerald-700">✓ Nome salvo.</span>}
      </div>
    );

  return (
    <form action={enviar} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <input className="campo !w-auto min-w-64 flex-1 py-1" name="nome" defaultValue={nome} aria-label="Nome da etapa" autoFocus required />
      <button className="botao py-1 text-xs" disabled={enviando}>{enviando ? "Salvando..." : "Salvar nome"}</button>
      <button type="button" onClick={() => setEditando(false)} className="text-xs text-stone-500 underline">cancelar</button>
      {estado.erro && <p className="w-full text-sm text-red-600">{estado.erro}</p>}
    </form>
  );
}
