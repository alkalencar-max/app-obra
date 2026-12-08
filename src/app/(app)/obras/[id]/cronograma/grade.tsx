"use client";

import { useMemo, useState, useTransition, type CSSProperties } from "react";
import { hojeBr } from "@/lib/campos";
import { dataBr, mesAno, reais } from "@/lib/formato";
import { BotaoImprimir } from "../compras/[cot]/imprimir";
import { salvarCronograma } from "./acoes";

type Etapa = { id: string; nome: string; orcado: number };

const somaMes = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
};
const pct = (s: string | undefined) => {
  if (!s) return 0;
  const v = Number(s.replace(",", "."));
  return Number.isFinite(v) ? v : 0;
};
const fmt = (v: number) => (v ? String(Math.round(v * 10000) / 10000).replace(".", ",") : "");
// Valor curto para caber na coluna do mês: 1,25 mi / 380 mil / 12,5 mil. O valor cheio fica no title.
const curto = (v: number) => {
  if (!v) return "";
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} mi`;
  if (Math.abs(v) >= 1e3) return `${(v / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: Math.abs(v) >= 1e5 ? 0 : 1 })} mil`;
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 0 });
};
// Fundo da célula do mês: quanto maior o %, mais forte o amarelo (efeito de barra de Gantt).
const cor = (v: number) => `rgba(245, 158, 11, ${(0.18 + 0.62 * Math.min(v, 100) / 100).toFixed(2)})`;
const fundo = (v: number) => (v > 0 ? { backgroundColor: cor(v) } : undefined);

// Grade do cronograma físico-financeiro: % do orçado de cada etapa em cada mês.
type Linha = { etapa_id: string; mes: string; percentual: number };
// salvar: outra grade com o mesmo formato (ex.: cronograma do empreiteiro, por item). nomes: rótulos da linha.
export function GradeCronograma({ obraId, obra, etapas, meses: mesesIniciais, valores: iniciais, salvar: salvarOutro, nomes = { linha: "Etapa", plural: "etapas" }, nota }: { obraId: string; obra: string; etapas: Etapa[]; meses: string[]; valores: Record<string, number>; salvar?: (linhas: Linha[], meses: string[]) => Promise<{ erro?: string }>; nomes?: { linha: string; plural: string }; nota?: string }) {
  const [meses, setMeses] = useState(mesesIniciais);
  const [valores, setValores] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(iniciais).map(([k, v]) => [k, fmt(v * 100)])));
  const [msg, setMsg] = useState<{ ok?: boolean; texto: string } | null>(null);
  const [alterado, setAlterado] = useState(false);
  const [salvando, iniciar] = useTransition();
  const chave = (e: string, m: string) => `${e}|${m}`;

  const muda = (k: string, v: string) => {
    setValores((o) => ({ ...o, [k]: v }));
    setAlterado(true);
    setMsg(null);
  };

  // Reparte o que falta para 100% da etapa igualmente entre os meses vazios que ficam entre o primeiro e o último preenchido.
  function repartir(e: Etapa) {
    const preenchidos = meses.filter((m) => pct(valores[chave(e.id, m)]) > 0);
    const de = preenchidos.length ? meses.indexOf(preenchidos[0]) : 0;
    const ate = preenchidos.length > 1 ? meses.indexOf(preenchidos.at(-1)!) : meses.length - 1;
    let alvo = meses.slice(de, ate + 1).filter((m) => !pct(valores[chave(e.id, m)]));
    // Sem mês vazio no meio: usa o mês seguinte ao último preenchido.
    if (!alvo.length && preenchidos.length && meses[ate + 1]) alvo = [meses[ate + 1]];
    const falta = 100 - preenchidos.reduce((s, m) => s + pct(valores[chave(e.id, m)]), 0);
    if (!alvo.length || falta <= 0) return;
    const cada = Math.floor((falta / alvo.length) * 100) / 100;
    setValores((o) => {
      const n = { ...o };
      alvo.forEach((m, i) => (n[chave(e.id, m)] = fmt(i === alvo.length - 1 ? falta - cada * (alvo.length - 1) : cada)));
      return n;
    });
    setAlterado(true);
  }

  const totais = useMemo(() => {
    const porMes = meses.map((m) => etapas.reduce((s, e) => s + (pct(valores[chave(e.id, m)]) / 100) * e.orcado, 0));
    const acumulado = porMes.map((_, i) => porMes.slice(0, i + 1).reduce((s, v) => s + v, 0));
    return { porMes, acumulado };
  }, [meses, etapas, valores]);
  const orcadoTotal = etapas.reduce((s, e) => s + e.orcado, 0);

  function salvar() {
    const linhas = etapas.flatMap((e) =>
      meses.map((m) => ({ etapa_id: e.id, mes: m, percentual: Math.round(pct(valores[chave(e.id, m)]) * 1e8) / 1e10 })).filter((l) => l.percentual > 0),
    );
    iniciar(async () => {
      const r = salvarOutro ? await salvarOutro(linhas, meses) : await salvarCronograma(obraId, linhas);
      if (r.erro) setMsg({ texto: r.erro });
      else {
        setMsg({ ok: true, texto: "Cronograma salvo." });
        setAlterado(false);
      }
    });
  }

  const somas = etapas.map((e) => meses.reduce((s, m) => s + pct(valores[chave(e.id, m)]), 0));
  const fechadas = somas.filter((s) => Math.abs(s - 100) < 0.01).length;
  const maiorMes = Math.max(0, ...totais.porMes);
  const pico = totais.porMes.indexOf(maiorMes);
  const mesAtual = `${hojeBr().slice(0, 7)}-01`;
  const periodo = meses.length ? `${mesAno(meses[0])} a ${mesAno(meses.at(-1)!)}` : "";

  return (
    <div className="space-y-3 print:space-y-2">
      <div className="cartao flex flex-wrap items-center gap-2 py-2 text-sm sm:py-2 print:hidden">
        <label className="rotulo mb-0" htmlFor="inicio">Início</label>
        <input
          id="inicio"
          type="month"
          className="campo w-auto py-1"
          value={meses[0]?.slice(0, 7) ?? ""}
          onChange={(e) => {
            if (!e.target.value) return;
            const novo = `${e.target.value}-01`;
            const dif = (Number(novo.slice(0, 4)) - Number(meses[0].slice(0, 4))) * 12 + Number(novo.slice(5, 7)) - Number(meses[0].slice(5, 7));
            // Desloca a grade inteira, mantendo os percentuais nas mesmas colunas.
            setValores((o) => Object.fromEntries(Object.entries(o).map(([k, v]) => { const [et, m] = k.split("|"); return [chave(et, somaMes(m, dif)), v]; })));
            setMeses((ms) => ms.map((m) => somaMes(m, dif)));
            setAlterado(true);
          }}
        />
        <span className="text-stone-500">{meses.length} meses</span>
        <button type="button" className="botao-mini-neutro" onClick={() => { setMeses((ms) => [...ms, somaMes(ms.at(-1)!, 1)]); setAlterado(true); }}>+ mês</button>
        <button type="button" className="botao-mini-neutro" disabled={meses.length <= 1} onClick={() => { setMeses((ms) => ms.slice(0, -1)); setAlterado(true); }}>− mês</button>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {alterado && <span className="text-xs text-amber-700">Há alterações não salvas.</span>}
          {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.texto}</span>}
          <BotaoImprimir rotulo="Gerar PDF" />
          <button type="button" className="botao" onClick={salvar} disabled={salvando}>{salvando ? "Salvando..." : "Salvar cronograma"}</button>
        </div>
      </div>

      <dl className="hidden grid-cols-3 gap-x-6 text-[11px] print:grid">
        <div><dt className="inline text-stone-500">Obra: </dt><dd className="inline font-medium">{obra}</dd></div>
        <div><dt className="inline text-stone-500">Período: </dt><dd className="inline font-medium">{periodo} ({meses.length} meses)</dd></div>
        <div className="text-right"><dt className="inline text-stone-500">Emitido em </dt><dd className="inline font-medium">{dataBr(hojeBr())}</dd></div>
      </dl>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:grid-cols-4 print:[&_.kpi>p:nth-child(3)]:hidden">
        <div className="kpi kpi-forte print:py-1">
          <p>Orçado total</p>
          <p>{reais(orcadoTotal)}</p>
          <p className="text-xs">{etapas.length} {nomes.plural}</p>
        </div>
        <div className="kpi border-l-stone-700 print:py-1">
          <p>Período</p>
          <p>{periodo}</p>
          <p className="text-xs text-stone-500">{meses.length} meses</p>
        </div>
        <div className={`kpi print:py-1 ${fechadas === etapas.length ? "border-l-emerald-500" : "border-l-amber-500"}`}>
          <p>{nomes.plural[0].toUpperCase() + nomes.plural.slice(1)} fechad{nomes.plural.endsWith("ns") ? "o" : "a"}s em 100%</p>
          <p>{fechadas} de {etapas.length}</p>
          <p className={`text-xs ${fechadas === etapas.length ? "text-emerald-700" : "text-amber-700"}`}>{fechadas === etapas.length ? "Cronograma completo" : `${etapas.length - fechadas} a ajustar`}</p>
        </div>
        <div className="kpi border-l-[#12283f] print:py-1">
          <p>Mês de maior desembolso</p>
          <p>{maiorMes ? reais(maiorMes) : "—"}</p>
          <p className="text-xs text-stone-500">{maiorMes ? `${mesAno(meses[pico])} · ${((maiorMes / (orcadoTotal || 1)) * 100).toFixed(1).replace(".", ",")}% do orçado` : "sem valores"}</p>
        </div>
      </div>

      <section className="cartao p-0 sm:p-0 max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none print:!break-inside-auto print:rounded-none print:border-0">
        <div className="cartao-cab !m-0 max-sm:rounded-xl print:hidden">
          <h2>Cronograma físico-financeiro</h2>
          <span className="flex items-center gap-3 text-xs font-normal text-stone-300">
            <span className="flex items-center gap-1"><span className="inline-block h-3 w-5 rounded-sm" style={fundo(25)} /> % baixo</span>
            <span className="flex items-center gap-1"><span className="inline-block h-3 w-5 rounded-sm" style={fundo(100)} /> % alto</span>
            <span className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm bg-sky-400" /> mês atual</span>
          </span>
        </div>
        <div className="overflow-x-auto print:overflow-visible">
          <table
            className="tabela-cartoes w-full table-fixed border-collapse text-xs print:!min-w-0 print:text-[8px]"
            style={{ minWidth: 300 + meses.length * 50 }}
          >
            <colgroup>
              <col className="w-[15.5rem] print:w-[13rem]" />
              <col className="w-[3.75rem] print:w-[2.6rem]" />
              {meses.map((m) => <col key={m} />)}
            </colgroup>
            <thead>
              <tr className="bg-stone-700 text-white">
                <th className="px-2 py-2 text-left text-[11px] font-semibold uppercase tracking-wide print:py-1 print:text-[8px]">{nomes.linha}</th>
                <th className="px-1 text-center text-[11px] font-semibold uppercase tracking-wide print:text-[8px]">Total</th>
                {meses.map((m) => (
                  <th key={m} className={`border-l border-stone-600 px-0.5 text-center text-[11px] font-semibold print:text-[8px] ${m === mesAtual ? "bg-sky-600" : ""}`}>
                    {mesAno(m)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {etapas.map((e, i) => {
                const soma = somas[i];
                const ok = Math.abs(soma - 100) < 0.01;
                return (
                  <tr key={e.id} className="group border-t border-stone-200 even:bg-stone-50 hover:bg-amber-50/60">
                    <td className="px-2 py-1 print:py-px">
                      <div className="flex items-center gap-1.5">
                        <span className="w-5 shrink-0 text-right text-[10px] font-semibold text-stone-400 tabular-nums">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <span className="block whitespace-normal break-words text-[11px] leading-tight font-semibold text-stone-800 print:text-[7px] print:leading-none" title={e.nome}>{e.nome}</span>
                          <span className="flex items-center gap-2 text-[10px] text-stone-500 tabular-nums print:text-[7px] print:leading-none">
                            {reais(e.orcado)}
                            {!ok && <button type="button" className="font-semibold text-amber-700 underline decoration-dotted hover:text-amber-900 print:hidden" onClick={() => repartir(e)}>repartir o que falta</button>}
                          </span>
                        </div>
                      </div>
                    </td>
                    <td data-label="Total %" className="px-1 text-center">
                      <span className={`inline-block min-w-[2.8rem] rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums print:min-w-0 print:px-1 print:text-[8px] ${ok ? "bg-emerald-100 text-emerald-800" : soma > 100 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                        {String(Math.round(soma * 10) / 10).replace(".", ",")}%
                      </span>
                    </td>
                    {meses.map((m) => {
                      const k = chave(e.id, m);
                      const v = pct(valores[k]);
                      return (
                        <td key={m} data-label={mesAno(m)} className={`cel-meia border-l border-stone-200 p-0 sm:bg-(--fundo) print:bg-(--fundo) ${m === mesAtual ? "border-x-sky-300" : ""}`} style={{ "--fundo": v > 0 ? cor(v) : "transparent" } as CSSProperties}>
                          <input
                            className={`w-full bg-transparent px-0.5 max-sm:rounded max-sm:border max-sm:border-stone-200 max-sm:bg-(--fundo) py-1.5 text-center tabular-nums outline-none placeholder:text-stone-300 focus:bg-white focus:ring-2 focus:ring-inset focus:ring-amber-500 print:py-0 ${v ? "font-semibold text-stone-900" : "text-stone-500"}`}
                            value={valores[k] ?? ""}
                            placeholder="·"
                            onChange={(ev) => muda(k, ev.target.value)}
                            inputMode="decimal"
                            aria-label={`${e.nome} ${mesAno(m)} %`}
                            title={v ? `${e.nome} · ${mesAno(m)}: ${fmt(v)}% = ${reais((v / 100) * e.orcado)}` : undefined}
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="border-t-2 border-stone-700 font-bold">
              <tr className="bg-amber-100">
                <td className="px-2 py-1.5 print:py-0.5">
                  <span className="block">Previsto no mês</span>
                  <span className="block text-[10px] font-normal text-stone-600 print:text-[7px]">{reais(orcadoTotal)} no total</span>
                </td>
                <td className="cel-vazia" />
                {totais.porMes.map((v, i) => (
                  <td key={i} data-label={mesAno(meses[i])} className="cel-meia border-l border-amber-200 px-0.5 py-1 text-center align-bottom tabular-nums print:py-0.5" title={v ? reais(v) : undefined}>
                    <div className="mx-auto mb-0.5 flex h-7 w-3/5 items-end max-sm:hidden print:h-4">
                      <div className={`w-full rounded-t-sm print:[print-color-adjust:exact] ${i === pico && v ? "bg-stone-800" : "bg-amber-500"}`} style={{ height: maiorMes ? `${Math.max(v ? 6 : 0, (v / maiorMes) * 100)}%` : 0 }} />
                    </div>
                    <span className="text-[11px] print:text-[7.5px]">{curto(v)}</span>
                  </td>
                ))}
              </tr>
              <tr className="bg-stone-800 text-white">
                <td className="px-2 py-1.5 print:py-0.5">Acumulado</td>
                <td className="cel-vazia" />
                {totais.acumulado.map((v, i) => {
                  const p = orcadoTotal ? (v / orcadoTotal) * 100 : 0;
                  return (
                    <td key={i} data-label={mesAno(meses[i])} className="cel-meia border-l border-stone-600 px-0.5 py-1 text-center tabular-nums print:py-0.5" title={reais(v)}>
                      <span className="text-[11px] text-amber-300 print:text-[7.5px]">{p ? `${p.toFixed(1).replace(".", ",")}%` : ""}</span>
                      <div className="mx-auto mt-0.5 h-1 w-4/5 overflow-hidden rounded-full bg-stone-600 max-sm:hidden">
                        <div className="h-full bg-amber-400 print:[print-color-adjust:exact]" style={{ width: `${Math.min(100, p)}%` }} />
                      </div>
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
      <p className="text-xs text-stone-500 print:hidden">{nota ?? "Digite o % do orçado de cada etapa em cada mês. Cada etapa deve fechar 100%. Passe o mouse numa célula para ver o valor em reais. O dashboard usa este cronograma na curva previsto x realizado."} &quot;Gerar PDF&quot; abre a impressão em A4 deitado: escolha &quot;Salvar como PDF&quot;.</p>
    </div>
  );
}
