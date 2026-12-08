"use client";

import readExcelFile from "read-excel-file/browser";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reais } from "@/lib/formato";
import { lerPlanilhaEmpreiteiro, norm, type Celula, type PlanilhaEmpreiteiro } from "@/lib/empreiteiro";
import { importarPlanilhaEmpreiteiro } from "./acoes";

// Importa a planilha de cotação do empreiteiro (.xlsx): a aba "Empreiteiro" preenchida por ele
// ou o "Mapa de Cotações" com vários empreiteiros. Os preços vão para a coluna de cada um.
export function ImportarPlanilha({ obraId, cotacaoId, aberto = false, titulo = "Importar planilha do empreiteiro (.xlsx)" }: { obraId: string; cotacaoId: string | null; aberto?: boolean; titulo?: string }) {
  const [lida, setLida] = useState<PlanilhaEmpreiteiro | null>(null);
  const [abas, setAbas] = useState<{ sheet: string; data: Celula[][] }[]>([]);
  const [aba, setAba] = useState("");
  const [msg, setMsg] = useState<{ ok?: boolean; texto: string } | null>(null);
  const [enviando, iniciar] = useTransition();
  const router = useRouter();

  function usar(lista: { sheet: string; data: Celula[][] }[], nome: string) {
    const a = lista.find((x) => x.sheet === nome);
    setAba(nome);
    setLida(a ? lerPlanilhaEmpreiteiro(a.data) : null);
  }

  async function abrir(arquivo: File | undefined) {
    setMsg(null);
    setLida(null);
    if (!arquivo) return;
    try {
      const lista = (await readExcelFile(arquivo)) as unknown as { sheet: string; data: Celula[][] }[];
      setAbas(lista);
      // Prefere a aba com mais preços: "Mapa de Cotações" ou a "Empreiteiro" preenchida.
      const melhor = lista
        .map((a) => ({ a, n: lerPlanilhaEmpreiteiro(a.data).itens.reduce((s, i) => s + i.precos.filter((p) => p != null).length, 0) }))
        .sort((x, y) => y.n - x.n || (norm(y.a.sheet).includes("EMPREITEIRO") ? 1 : 0) - (norm(x.a.sheet).includes("EMPREITEIRO") ? 1 : 0))[0];
      if (melhor) usar(lista, melhor.a.sheet);
    } catch (e) {
      setMsg({ texto: `Não consegui ler o arquivo: ${(e as Error).message}` });
    }
  }

  function importar() {
    if (!lida) return;
    iniciar(async () => {
      const r = await importarPlanilhaEmpreiteiro(obraId, cotacaoId, lida);
      if (r.erro) return setMsg({ texto: r.erro });
      setMsg({ ok: true, texto: `Importado: ${r.resumo}` });
      setLida(null);
      if (!cotacaoId && r.id) router.push(`/obras/${obraId}/empreiteiro/${r.id}`);
      else router.refresh();
    });
  }

  const totais = lida?.propostas.map((_, n) => lida.itens.reduce((s, i) => s + (i.precos[n] ?? 0) * i.quantidade, 0)) ?? [];

  return (
    <details className={cotacaoId ? "rounded-md border border-stone-200 p-3 print:hidden" : "cartao print:hidden"} open={aberto}>
      <summary className="cursor-pointer text-sm font-semibold">{titulo}</summary>
      <p className="mt-2 text-xs text-stone-500">
        Aceita a aba &quot;Empreiteiro&quot; preenchida por um empreiteiro ou a aba &quot;Mapa de Cotações&quot; com vários. {cotacaoId ? "Os preços entram na coluna de cada empreiteiro deste orçamento (os itens são casados pela descrição ou pela posição)." : "Cria o orçamento do empreiteiro com os itens e os preços da planilha."}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
        <input type="file" accept=".xlsx" onChange={(e) => abrir(e.target.files?.[0])} className="text-sm" />
        {abas.length > 1 && (
          <select className="campo w-auto py-1" value={aba} onChange={(e) => usar(abas, e.target.value)} aria-label="Aba da planilha">
            {abas.map((a) => <option key={a.sheet} value={a.sheet}>{a.sheet}</option>)}
          </select>
        )}
      </div>
      {lida && (
        <div className="mt-3 space-y-2 text-sm">
          {lida.avisos.map((a) => <p key={a} className="text-amber-700">{a}</p>)}
          <p>
            {lida.itens.length} itens{lida.obra ? ` · obra: ${lida.obra}` : ""}
          </p>
          <ul className="list-disc pl-5">
            {lida.propostas.map((p, n) => (
              <li key={n}>
                <b>{p.empreiteiro || "(sem nome)"}</b>: {reais(totais[n])}
                {[p.prazo, p.condicao, p.validade && `validade ${p.validade}`].filter(Boolean).length ? ` · ${[p.prazo, p.condicao, p.validade && `validade ${p.validade}`].filter(Boolean).join(" · ")}` : ""}
              </li>
            ))}
          </ul>
          <button type="button" className="botao" onClick={importar} disabled={enviando || !lida.itens.length}>{enviando ? "Importando..." : "Importar"}</button>
        </div>
      )}
      {msg && <p className={`mt-2 text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.texto}</p>}
    </details>
  );
}
