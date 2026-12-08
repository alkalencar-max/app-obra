"use client";

import { useActionState } from "react";
import { completarComEapBase } from "./acoes";

// Botão que completa o orçamento com a EAP base: cria as etapas que faltam e os itens padrão (marcados como preço base).
export function CompletarEapBase({ obraId }: { obraId: string }) {
  const [estado, enviar, enviando] = useActionState(completarComEapBase.bind(null, obraId), {});
  return (
    <form action={enviar} className="cartao flex flex-wrap items-center gap-3 border-dashed">
      <div className="min-w-56 flex-1">
        <p className="text-sm font-semibold">EAP base de orçamento</p>
        <p className="text-xs text-stone-500">Inclui as etapas e itens padrão que ainda faltam nesta obra, com as quantidades e preços da EAP base (destacados em azul até você editar). Nada do que já está no orçamento muda.</p>
      </div>
      <button className="botao-secundario" disabled={enviando}>{enviando ? "Aplicando..." : "Completar com a EAP base"}</button>
      {estado.erro && <p className="w-full text-sm text-red-600">{estado.erro}</p>}
      {estado.itens != null && <p className="w-full text-sm text-emerald-700">✓ {estado.etapas} etapa(s) e {estado.itens} item(ns) incluídos.</p>}
    </form>
  );
}
