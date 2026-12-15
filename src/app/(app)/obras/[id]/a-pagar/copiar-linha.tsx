"use client";

import { useState } from "react";
import { formatarLinha } from "@/lib/boleto";

// Linha digitável do boleto com botão de copiar, para colar no app do banco.
export function CopiarLinha({ linha }: { linha: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      className="mt-1 block text-left font-mono text-xs text-stone-500 underline decoration-dotted"
      title="Copiar linha digitável"
      onClick={async () => {
        await navigator.clipboard.writeText(linha);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2000);
      }}
    >
      {copiado ? "✓ linha copiada" : `📋 ${formatarLinha(linha)}`}
    </button>
  );
}
