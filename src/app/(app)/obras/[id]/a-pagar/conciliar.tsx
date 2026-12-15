"use client";

import { useState, useTransition } from "react";
import { conciliar, lerOfx, type Baixa, type ContaAberta } from "@/lib/extrato-ofx";
import { dataBr, reais } from "@/lib/formato";
import { baixarPeloExtrato } from "../acoes";

type Conta = ContaAberta & { nome: string };

// Sobe o extrato OFX do banco e dá baixa nas contas a pagar que foram debitadas.
export function ConciliarExtrato({ obraId, contas }: { obraId: string; contas: Conta[] }) {
  const [baixas, setBaixas] = useState<Baixa[] | null>(null);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [resumo, setResumo] = useState("");
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [salvando, iniciar] = useTransition();
  const nome = new Map(contas.map((c) => [c.id, c]));

  async function abrir(arquivo: File) {
    setAviso(null);
    const movimentos = lerOfx(await arquivo.text());
    if (!movimentos.length) {
      setBaixas(null);
      return setAviso({ ok: false, texto: "Não achei lançamentos neste arquivo. Exporte o extrato no formato OFX (Money) pelo internet banking." });
    }
    const pares = conciliar(contas, movimentos);
    const debitos = movimentos.filter((m) => m.valor < 0).length;
    const datas = movimentos.map((m) => m.data).sort();
    setResumo(`Extrato de ${dataBr(datas[0])} a ${dataBr(datas.at(-1))}: ${debitos} débito${debitos === 1 ? "" : "s"}, ${pares.length} bate${pares.length === 1 ? "" : "m"} com contas a pagar.`);
    setBaixas(pares);
    setMarcadas(new Set(pares.map((p) => p.contaId)));
  }

  function confirmar() {
    const escolhidas = (baixas ?? []).filter((b) => marcadas.has(b.contaId)).map((b) => ({ id: b.contaId, data: b.movimento.data }));
    iniciar(async () => {
      const r = await baixarPeloExtrato(obraId, escolhidas);
      if (r.erro) setAviso({ ok: false, texto: r.erro });
      else {
        setAviso({ ok: true, texto: `${r.baixadas} conta${r.baixadas === 1 ? "" : "s"} baixada${r.baixadas === 1 ? "" : "s"} com a data do débito.` });
        setBaixas(null);
      }
    });
  }

  return (
    <section className="cartao space-y-3">
      <h2>Baixa automática pelo extrato</h2>
      <div className="flex flex-wrap items-center gap-3">
        <label className={`botao cursor-pointer ${salvando ? "pointer-events-none opacity-50" : ""}`}>
          📄 Enviar extrato OFX
          <input
            type="file"
            accept=".ofx,.OFX,application/x-ofx,text/plain"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) abrir(f);
              e.target.value = "";
            }}
          />
        </label>
        <span className="text-sm text-stone-600">Exporte o extrato da conta da obra em OFX e envie aqui: o app acha os boletos debitados (mesmo valor, perto do vencimento) e dá a baixa.</span>
      </div>
      {aviso && <p className={`text-sm ${aviso.ok ? "text-emerald-700" : "text-amber-700"}`}>{aviso.texto}</p>}
      {baixas && (
        <div className="space-y-2">
          <p className="text-sm">{resumo}</p>
          {baixas.length > 0 && (
            <>
              <table className="tabela tabela-cartoes">
                <thead>
                  <tr>
                    <th></th>
                    <th>Conta</th>
                    <th>Vencimento</th>
                    <th>Débito no banco</th>
                    <th className="text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {baixas.map((b) => {
                    const c = nome.get(b.contaId);
                    return (
                      <tr key={b.contaId}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label="dar baixa"
                            checked={marcadas.has(b.contaId)}
                            onChange={(e) => {
                              const n = new Set(marcadas);
                              if (e.target.checked) n.add(b.contaId);
                              else n.delete(b.contaId);
                              setMarcadas(n);
                            }}
                          />
                        </td>
                        <td data-label="Conta">{c?.nome}</td>
                        <td data-label="Vencimento" className="whitespace-nowrap">{dataBr(c?.vencimento)}</td>
                        <td data-label="Débito no banco">
                          <span className="whitespace-nowrap">{dataBr(b.movimento.data)}</span>
                          {b.movimento.descricao && <span className="block text-xs text-stone-500">{b.movimento.descricao}</span>}
                        </td>
                        <td data-label="Valor" className="whitespace-nowrap text-right tabular-nums">{reais(-b.movimento.valor)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <button className="botao" disabled={salvando || marcadas.size === 0} onClick={confirmar}>
                {salvando ? "Dando baixa…" : `Dar baixa em ${marcadas.size}`}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
