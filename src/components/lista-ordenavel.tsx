"use client";

import { useRef, useState } from "react";

// Lista de linhas (ex.: barras por etapa) com botões para ordenar pelo valor.
// Cada filho direto precisa de data-valor. Só muda a ordem visual (CSS order); o padrão é a ordem original.
export function ListaOrdenavel({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [modo, setModo] = useState<"padrao" | "desc" | "asc">("padrao");
  const aplicar = (m: typeof modo) => {
    setModo(m);
    const itens = [...(ref.current?.children ?? [])] as HTMLElement[];
    const ordenados = [...itens].sort((a, b) => (Number(b.dataset.valor) - Number(a.dataset.valor)) * (m === "asc" ? -1 : 1));
    itens.forEach((el) => (el.style.order = m === "padrao" ? "" : String(ordenados.indexOf(el))));
  };
  const botao = (m: typeof modo, rotulo: string) => (
    <button type="button" onClick={() => aplicar(m)} className={modo === m ? "font-semibold text-stone-900 underline decoration-amber-500 underline-offset-2" : "text-stone-500 hover:text-stone-800"}>
      {rotulo}
    </button>
  );
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 text-xs print:hidden">
        <span className="text-stone-500">Ordenar:</span>
        {botao("padrao", "ordem da obra")}
        {botao("desc", "maior → menor")}
        {botao("asc", "menor → maior")}
      </div>
      <div ref={ref} className={`flex flex-col ${className ?? ""}`}>{children}</div>
    </div>
  );
}
