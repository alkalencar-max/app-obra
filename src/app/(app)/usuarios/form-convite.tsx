"use client";

import { useActionState } from "react";
import { convidar, type EstadoUsuarios } from "./acoes";

export function FormConvite({ areas }: { areas: { id: string; nome: string; detalhe: string }[] }) {
  const [estado, acao, enviando] = useActionState<EstadoUsuarios, FormData>(convidar, {});
  return (
    <form action={acao} className="space-y-3">
      <div className="max-w-md">
        <label className="rotulo" htmlFor="email">E-mail do colaborador</label>
        <input className="campo" id="email" name="email" type="email" required placeholder="nome@email.com" autoComplete="off" />
      </div>
      <fieldset>
        <legend className="rotulo">O que ele pode alterar</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {areas.map((a) => (
            <label key={a.id} className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="permissoes" value={a.id} defaultChecked={a.id === "orcamento" || a.id === "compras"} className="mt-1" />
              <span>{a.nome} <span className="text-xs text-stone-500">({a.detalhe})</span></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <button className="botao" disabled={enviando}>{enviando ? "Salvando..." : "Convidar"}</button>
        {estado.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
        {estado.ok && <span className="text-sm text-emerald-700">{estado.ok}</span>}
      </div>
    </form>
  );
}
