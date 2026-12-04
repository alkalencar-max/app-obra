"use client";

import { useEffect, useState } from "react";

// Recado do engenheiro ao cliente. Fica guardado neste aparelho (por obra) e sai impresso como texto.
export function Observacoes({ obraId }: { obraId: string }) {
  const chave = `relatorio-cliente-obs:${obraId}`;
  const [texto, setTexto] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- só lê o rascunho salvo no aparelho
    setTexto(localStorage.getItem(chave) ?? "");
  }, [chave]);
  return (
    <section className="cartao print:break-inside-avoid">
      <h2>Observações do engenheiro</h2>
      <textarea
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          localStorage.setItem(chave, e.target.value);
        }}
        rows={4}
        placeholder="Ex.: serviços concluídos no mês, decisões pendentes do cliente, próximos passos... (sai no PDF)"
        className="campo w-full print:hidden"
      />
      <p className="hidden whitespace-pre-wrap text-sm print:block">{texto || "Sem observações neste período."}</p>
    </section>
  );
}
