"use client";

import { useState } from "react";

// Escolhe uma imagem de logo, reduz no navegador (até 480×240) e manda como data URL num campo escondido.
// Valor "" = sem logo (remove); campo ausente = não mexe.
export function CampoLogo({ nome, rotulo, atual, vazio = "sem logo" }: { nome: string; rotulo: string; atual: string | null; vazio?: string }) {
  const [valor, setValor] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const mostrar = valor ?? atual ?? "";

  async function escolher(arquivo: File | undefined) {
    setErro("");
    if (!arquivo) return;
    if (!arquivo.type.startsWith("image/")) return setErro("Escolha uma imagem (PNG, JPG ou SVG).");
    const url = URL.createObjectURL(arquivo);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const escala = Math.min(1, 480 / img.naturalWidth, 240 / img.naturalHeight);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * escala));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * escala));
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      setValor(canvas.toDataURL("image/png"));
    } catch {
      setErro("Não consegui ler essa imagem.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  return (
    <div>
      <span className="rotulo">{rotulo}</span>
      {valor !== null && <input type="hidden" name={nome} value={valor} />}
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-32 items-center justify-center rounded-md border border-dashed border-stone-300 bg-stone-50 p-1">
          {mostrar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={mostrar} alt={rotulo} className="max-h-full max-w-full object-contain" />
          ) : (
            <span className="text-xs text-stone-400">{vazio}</span>
          )}
        </div>
        <div className="flex flex-col gap-1 text-sm">
          <label className="cursor-pointer text-amber-700 underline">
            {mostrar ? "Trocar imagem" : "Escolher imagem"}
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => escolher(e.target.files?.[0])} />
          </label>
          {mostrar && (
            <button type="button" className="text-left text-stone-500 underline hover:text-red-600" onClick={() => setValor("")}>
              Remover
            </button>
          )}
        </div>
      </div>
      {valor !== null && valor !== (atual ?? "") && <p className="mt-1 text-xs text-amber-700">Clique em salvar para gravar a imagem.</p>}
      {erro && <p className="mt-1 text-xs text-red-600">{erro}</p>}
    </div>
  );
}
