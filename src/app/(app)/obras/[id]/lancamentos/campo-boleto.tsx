"use client";

import { useState } from "react";
import { formatarLinha, lerBoleto, type Boleto } from "@/lib/boleto";
import { dataBr, reais } from "@/lib/formato";

const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

// Campo da linha digitável: ao colar (ou ler com leitor de código de barras), confere os dígitos
// e devolve valor e vencimento para o formulário preencher.
export function CampoBoleto({ inicial, onLido }: { inicial?: string | null; onLido: (b: Boleto) => void }) {
  const [texto, setTexto] = useState(inicial ? formatarLinha(inicial) : "");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  function ler(valor: string) {
    setTexto(valor);
    const digitos = valor.replace(/\D/g, "");
    if (!digitos) return setAviso(null);
    if (digitos.length < 44) return setAviso(null);
    const r = lerBoleto(valor, hoje());
    if (!r.ok) return setAviso({ ok: false, texto: r.erro });
    setTexto(formatarLinha(r.boleto.linha));
    onLido(r.boleto);
    const partes = [r.boleto.valor != null ? reais(r.boleto.valor) : null, r.boleto.vencimento ? `vence ${dataBr(r.boleto.vencimento)}` : null].filter(Boolean);
    setAviso({ ok: true, texto: `Boleto lido${partes.length ? `: ${partes.join(", ")}` : ""}. Ficou como "a pagar".` });
  }

  return (
    <div className="w-full">
      <label className="rotulo" htmlFor="linha_digitavel">Boleto: linha digitável ou código de barras</label>
      <input
        className="campo font-mono text-sm"
        id="linha_digitavel"
        name="linha_digitavel"
        inputMode="numeric"
        autoComplete="off"
        placeholder="cole aqui a linha do boleto"
        value={texto}
        onChange={(e) => ler(e.target.value)}
      />
      {aviso && <p className={`mt-1 text-sm ${aviso.ok ? "text-emerald-700" : "text-amber-700"}`}>{aviso.texto}</p>}
    </div>
  );
}
