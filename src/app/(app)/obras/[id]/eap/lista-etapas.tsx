"use client";

import { Children, useRef, useState, useTransition, type DragEvent, type ReactNode } from "react";
import { reordenarEtapas } from "../orcamento/acoes";

// Lista das etapas da EAP com três jeitos de mudar a ordem:
//   * o número da etapa: digite a nova posição e tecle Enter (ou saia do campo); as outras se ajustam;
//   * arrastar pela alça ⠿: uma linha amarela mostra exatamente onde a etapa vai cair (acima ou abaixo da etapa
//     sob o mouse, pela metade dela), e ela cai ali ao soltar, inclusive nos espaços entre as etapas;
//   * as setas ▲ ▼ (uma posição por clique).
export function ListaEtapas({ obraId, ids, nomes, children }: { obraId: string; ids: string[]; nomes: string[]; children: ReactNode }) {
  const cartoes = Children.toArray(children);
  const [ordem, setOrdem] = useState(() => ids.map((_, n) => n));
  const [arrastando, setArrastando] = useState<number | null>(null);
  // Ponto de inserção: 0 = antes da primeira etapa; ordem.length = depois da última.
  const [destino, setDestino] = useState<number | null>(null);
  const linhas = useRef<(HTMLDivElement | null)[]>([]);
  const [salvando, iniciar] = useTransition();
  const [aviso, setAviso] = useState<{ ok?: string; erro?: string }>({});

  function mover(de: number, para: number) {
    const alvo = Math.max(0, Math.min(ordem.length - 1, para));
    if (de === alvo) return;
    const antes = ordem;
    const nova = [...ordem];
    const [x] = nova.splice(de, 1);
    nova.splice(alvo, 0, x);
    setOrdem(nova);
    setAviso({});
    iniciar(async () => {
      const r = await reordenarEtapas(obraId, nova.map((n) => ids[n]));
      if (r.erro) {
        setAviso({ erro: `Não deu para salvar a ordem: ${r.erro}` });
        setOrdem(antes);
      } else setAviso({ ok: `${nomes[x]} agora é a etapa ${alvo + 1}.` });
    });
  }

  // Acha o ponto de inserção pela posição do mouse: acima ou abaixo da metade de cada linha.
  function pontoDeInsercao(y: number) {
    for (let pos = 0; pos < ordem.length; pos++) {
      const r = linhas.current[pos]?.getBoundingClientRect();
      if (r && y < r.top + r.height / 2) return pos;
    }
    return ordem.length;
  }

  function sobre(e: DragEvent) {
    if (arrastando === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDestino(pontoDeInsercao(e.clientY));
  }

  function soltar(e: DragEvent) {
    e.preventDefault();
    if (arrastando !== null && destino !== null) mover(arrastando, destino > arrastando ? destino - 1 : destino);
    setArrastando(null);
    setDestino(null);
  }

  // A linha amarela não aparece onde a etapa já está (acima ou logo abaixo dela mesma).
  const mostraLinha = (ponto: number) => arrastando !== null && destino === ponto && ponto !== arrastando && ponto !== arrastando + 1;
  const linha = (ponto: number) => (
    <div className={`h-1.5 rounded-full transition-colors ${mostraLinha(ponto) ? "bg-amber-500" : "bg-transparent"}`} aria-hidden />
  );

  return (
    <div className="space-y-1" onDragOver={sobre} onDrop={soltar}>
      <p className="text-xs text-stone-500">
        Para mudar a ordem: troque o <strong>número</strong> da etapa e tecle Enter, ou arraste pela alça <span className="font-bold">⠿</span> (a linha amarela mostra onde ela vai cair), ou use as setas ▲ ▼.
        {salvando && <span className="ml-2 text-amber-700">Salvando a ordem...</span>}
        {!salvando && aviso.ok && <span className="ml-2 text-emerald-700">✓ {aviso.ok}</span>}
      </p>
      {aviso.erro && <p className="text-sm text-red-600">{aviso.erro}</p>}
      {ordem.map((n, pos) => (
        <div key={ids[n]}>
          {linha(pos)}
          <div
            ref={(el) => {
              linhas.current[pos] = el;
            }}
            className={`flex items-start gap-2 rounded-xl ${arrastando === pos ? "opacity-40" : ""}`}
          >
            <div className="flex shrink-0 flex-col items-center gap-1 pt-3 text-stone-400">
              <input
                key={`${ids[n]}-${pos}`}
                className="w-12 rounded border border-stone-300 px-1 py-0.5 text-center text-sm font-semibold text-stone-900 tabular-nums"
                type="number"
                min={1}
                max={ordem.length}
                defaultValue={pos + 1}
                aria-label={`Número de ${nomes[n]} na EAP`}
                title="Digite a nova posição e tecle Enter"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    (e.target as HTMLInputElement).blur();
                  }
                }}
                onBlur={(e) => {
                  const v = Math.round(Number(e.target.value));
                  if (!Number.isFinite(v) || v < 1) e.target.value = String(pos + 1);
                  else if (v !== pos + 1) mover(pos, v - 1);
                }}
              />
              <button type="button" onClick={() => mover(pos, pos - 1)} disabled={pos === 0} className="leading-none hover:text-amber-700 disabled:opacity-30" aria-label={`Subir ${nomes[n]}`}>▲</button>
              <span
                draggable
                onDragStart={(e) => {
                  setArrastando(pos);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", ids[n]);
                  const linha = linhas.current[pos];
                  if (linha) e.dataTransfer.setDragImage(linha, 20, 20);
                }}
                onDragEnd={() => {
                  setArrastando(null);
                  setDestino(null);
                }}
                className="cursor-grab select-none text-lg leading-none hover:text-amber-700 active:cursor-grabbing"
                title="Arraste para mudar a ordem"
              >
                ⠿
              </span>
              <button type="button" onClick={() => mover(pos, pos + 1)} disabled={pos === ordem.length - 1} className="leading-none hover:text-amber-700 disabled:opacity-30" aria-label={`Descer ${nomes[n]}`}>▼</button>
            </div>
            <div className="min-w-0 flex-1">{cartoes[n]}</div>
          </div>
        </div>
      ))}
      {linha(ordem.length)}
    </div>
  );
}
