"use client";

import { useState, useTransition } from "react";
import { salvarSituacaoObra } from "@/app/(app)/cadastros/acoes";
import { SITUACOES_OBRA } from "@/lib/formato";

// Situação da obra que salva sozinha ao escolher. Controlado: o formulário não "volta" para o valor antigo depois de salvar.
export function SituacaoObra({ obraId, nome, atual }: { obraId: string; nome: string; atual: string }) {
  const [valor, setValor] = useState(atual);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();

  function trocar(novo: string) {
    const antes = valor;
    setValor(novo);
    setAviso(null);
    const form = new FormData();
    form.set("id", obraId);
    form.set("status", novo);
    iniciar(async () => {
      try {
        await salvarSituacaoObra(form);
        setAviso({ ok: true, texto: "salvo ✓" });
      } catch {
        setValor(antes);
        setAviso({ ok: false, texto: "não salvou, tente de novo" });
      }
    });
  }

  return (
    <div className="flex items-center gap-2">
      <select value={valor} onChange={(e) => trocar(e.target.value)} disabled={salvando} aria-label={`Situação de ${nome}`} className="campo !w-auto !py-1">
        {SITUACOES_OBRA.map((s) => <option key={s.valor} value={s.valor}>{s.nome}</option>)}
      </select>
      <span className={`w-28 text-xs ${aviso?.ok === false ? "text-red-700" : "text-emerald-700"}`}>{salvando ? "salvando…" : aviso?.texto ?? ""}</span>
    </div>
  );
}
