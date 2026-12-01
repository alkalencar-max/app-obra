"use client";

import { Children, useState, useTransition, type ReactNode } from "react";
import { reordenarEtapas } from "./acoes";

// Lista das etapas do orçamento que dá para reorganizar: arrastando pela alça ⠿
// (no computador) ou pelas setas ▲ ▼ (no celular também).
export function OrdenarEtapas({ obraId, ids, nomes, children }: { obraId: string; ids: string[]; nomes: string[]; children: ReactNode }) {
  const cartoes = Children.toArray(children);
  const [ordem, setOrdem] = useState(() => ids.map((_, n) => n));
  const [arrastando, setArrastando] = useState<number | null>(null);
  const [sobre, setSobre] = useState<number | null>(null);
  const [alca, setAlca] = useState<number | null>(null);
  const [salvando, iniciar] = useTransition();
  const [erro, setErro] = useState("");

  function mover(de: number, para: number) {
    if (de === para || para < 0 || para >= ordem.length) return;
    const nova = [...ordem];
    const [x] = nova.splice(de, 1);
    nova.splice(para, 0, x);
    setOrdem(nova);
    setErro("");
    iniciar(async () => {
      const r = await reordenarEtapas(obraId, nova.map((n) => ids[n]));
      if (r.erro) {
        setErro(`Não deu para salvar a ordem: ${r.erro}`);
        setOrdem(ordem);
      }
    });
  }

  return (
    <div className="space-y-4">
      {ordem.length > 1 && (
        <p className="text-xs text-stone-500">
          Para mudar a ordem das etapas, arraste pela alça <span className="font-bold">⠿</span> ou use as setas ▲ ▼.
          {salvando && <span className="ml-2 text-amber-700">Salvando a ordem...</span>}
        </p>
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      {ordem.map((n, pos) => (
        <div
          key={ids[n]}
          draggable={alca === pos}
          onDragStart={(e) => {
            setArrastando(pos);
            e.dataTransfer.effectAllowed = "move";
          }}
          onDragOver={(e) => {
            if (arrastando === null) return;
            e.preventDefault();
            setSobre(pos);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (arrastando !== null) mover(arrastando, pos);
            setArrastando(null);
            setSobre(null);
          }}
          onDragEnd={() => {
            setArrastando(null);
            setSobre(null);
            setAlca(null);
          }}
          className={`flex items-start gap-2 rounded-xl ${arrastando === pos ? "opacity-40" : ""} ${sobre === pos && arrastando !== pos ? "ring-2 ring-amber-500" : ""}`}
        >
          <div className="flex shrink-0 flex-col items-center gap-1 pt-3 text-stone-400">
            <button type="button" onClick={() => mover(pos, pos - 1)} disabled={pos === 0} className="leading-none hover:text-amber-700 disabled:opacity-30" title={`Subir ${nomes[n]}`} aria-label={`Subir ${nomes[n]}`}>▲</button>
            <span
              onMouseDown={() => setAlca(pos)}
              onMouseUp={() => setAlca(null)}
              className="cursor-grab select-none text-lg leading-none hover:text-amber-700 active:cursor-grabbing"
              title="Arraste para mudar a ordem"
            >
              ⠿
            </span>
            <button type="button" onClick={() => mover(pos, pos + 1)} disabled={pos === ordem.length - 1} className="leading-none hover:text-amber-700 disabled:opacity-30" title={`Descer ${nomes[n]}`} aria-label={`Descer ${nomes[n]}`}>▼</button>
          </div>
          <div className="min-w-0 flex-1">{cartoes[n]}</div>
        </div>
      ))}
    </div>
  );
}
