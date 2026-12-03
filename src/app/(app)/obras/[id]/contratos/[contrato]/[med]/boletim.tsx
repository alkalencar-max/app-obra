"use client";

import { useActionState, useState } from "react";
import { valorBr } from "@/lib/campos";
import { porcento, reais } from "@/lib/formato";
import { salvarMedicao } from "../../acoes";
import { valoresMedicao, type LinhaMedicao } from "../../calculo";

const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const r2 = (v: number) => Math.round(v * 100) / 100;

// Boletim de medição: digita o % executado no período de cada item e vê valor, acumulado e saldo na hora.
export function Boletim({
  obraId,
  contratoId,
  medicaoId,
  linhas,
  retencaoPct,
  impostoPct,
  nfPct,
  desconto,
  periodoInicio,
  periodoFim,
  obs,
  travada,
}: {
  obraId: string;
  contratoId: string;
  medicaoId: string;
  linhas: LinhaMedicao[];
  retencaoPct: number;
  impostoPct: number;
  nfPct: number;
  desconto: number;
  periodoInicio: string | null;
  periodoFim: string | null;
  obs: string | null;
  travada: boolean;
}) {
  const [estado, acao, salvando] = useActionState(salvarMedicao.bind(null, obraId, contratoId, medicaoId), {});
  // % nesta medição por item (texto digitado). Linha não mexida mantém a quantidade gravada, sem arredondar.
  const [pct, setPct] = useState<Record<string, string>>(() =>
    Object.fromEntries(linhas.map((l) => [l.id, l.periodo && l.quantidade > 0 ? ((l.periodo / l.quantidade) * 100).toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 4 }) : ""])),
  );
  const [editados, setEditados] = useState<Set<string>>(() => new Set());
  const [descontoTxt, setDescontoTxt] = useState(desconto ? desconto.toLocaleString("pt-BR", { minimumFractionDigits: 2, useGrouping: false }) : "");
  const mudarPct = (id: string, valor: string) => {
    setPct((m) => ({ ...m, [id]: valor }));
    setEditados((e) => new Set(e).add(id));
  };
  // Quantidade do período = % × quantidade contratada.
  const periodo = (l: LinhaMedicao) => {
    if (!editados.has(l.id)) return l.periodo;
    const v = valorBr(pct[l.id]);
    return Number.isFinite(v) ? Math.round((v / 100) * l.quantidade * 1e8) / 1e8 : 0;
  };

  const calc = linhas.map((l) => {
    const p = periodo(l);
    const acumulado = l.anterior + p;
    return { ...l, periodo: p, acumulado, saldo: l.quantidade - acumulado, valorPeriodo: r2(r2(acumulado * l.preco_unitario) - r2(l.anterior * l.preco_unitario)), valorAcumulado: r2(acumulado * l.preco_unitario) };
  });
  // Só marca excesso no item medido nesta medição; excesso antigo não aparece nas seguintes.
  const excede = (l: (typeof calc)[number]) => l.saldo < -0.00005 && l.periodo !== 0;
  const totalContrato = calc.reduce((s, l) => s + l.total, 0);
  const anterior = calc.reduce((s, l) => s + r2(l.anterior * l.preco_unitario), 0);
  const bruto = calc.reduce((s, l) => s + l.valorPeriodo, 0);
  const acumulado = anterior + bruto;
  const descontoNum = valorBr(descontoTxt);
  const v = valoresMedicao(bruto, retencaoPct, impostoPct, Number.isFinite(descontoNum) ? descontoNum : 0, nfPct);

  return (
    <form action={acao} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4 print:hidden">
        <div>
          <label className="rotulo" htmlFor="periodo_inicio">Período de</label>
          <input className="campo" type="date" id="periodo_inicio" name="periodo_inicio" defaultValue={periodoInicio ?? ""} disabled={travada} />
        </div>
        <div>
          <label className="rotulo" htmlFor="periodo_fim">até</label>
          <input className="campo" type="date" id="periodo_fim" name="periodo_fim" defaultValue={periodoFim ?? ""} disabled={travada} />
        </div>
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="obs">Observações</label>
          <input className="campo" id="obs" name="obs" defaultValue={obs ?? ""} disabled={travada} />
        </div>
      </div>

      <div className="overflow-x-auto print:overflow-visible">
        <table className="tabela tabela-cartoes min-w-[900px] text-sm print:min-w-0 print:text-[10px] print:[&_td]:px-1 print:[&_td]:py-0.5 print:[&_th]:px-1 print:[&_th]:text-[8px]">
          <thead>
            <tr>
              <th>Item</th>
              <th>Descrição</th>
              <th>Und.</th>
              <th className="text-right">Quant.</th>
              <th className="text-right">Valor do item</th>
              <th className="text-right">Acum. anterior</th>
              <th className="text-right !bg-amber-500 !text-stone-950">Nesta medição (%)</th>
              <th className="text-right">Acum. atual</th>
              <th className="text-right">Saldo</th>
              <th className="text-right !bg-amber-500 !text-stone-950">Valor medição</th>
            </tr>
          </thead>
          <tbody>
            {calc.map((l, n) => (
              <tr key={l.id} className={excede(l) ? "!bg-red-50" : l.periodo ? "!bg-amber-50 font-semibold" : "text-stone-500"}>
                <td data-label="Item">{n + 1}</td>
                <td>{l.descricao}</td>
                <td data-label="Und.">{l.unidade}</td>
                <td data-label="Quant." className="text-right tabular-nums">{num(l.quantidade)}</td>
                <td data-label="Valor do item" className="text-right tabular-nums">{reais(l.total)}</td>
                <td data-label="Acum. anterior" className="text-right tabular-nums">{l.quantidade > 0 ? porcento(l.anterior / l.quantidade) : "—"}</td>
                <td data-label="Nesta medição (%)" className={`text-right ${l.periodo ? "bg-amber-100" : ""}`}>
                  <input type="hidden" name={`q_${l.id}`} value={l.periodo ? l.periodo.toFixed(8).replace(".", ",") : ""} />
                  <span className="inline-flex items-center gap-1">
                    <input
                      className="w-20 rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-right tabular-nums print:w-12 print:border-0 print:bg-transparent print:p-0 print:outline-none"
                      inputMode="decimal"
                      value={pct[l.id]}
                      placeholder="0"
                      disabled={travada}
                      onChange={(e) => mudarPct(l.id, e.target.value)}
                      aria-label={`Percentual nesta medição: ${l.descricao}`}
                    />
                    %
                  </span>
                </td>
                <td data-label="Acum. atual" className="text-right tabular-nums">{l.quantidade > 0 ? porcento(l.acumulado / l.quantidade) : "—"}</td>
                <td data-label="Saldo" className={`text-right tabular-nums ${excede(l) ? "font-semibold text-red-600" : ""}`}>{reais(r2(l.total - l.valorAcumulado))}</td>
                <td data-label="Valor medição" className={`text-right tabular-nums ${l.periodo ? "bg-amber-100 font-bold text-stone-900" : ""}`}>{l.periodo ? reais(l.valorPeriodo) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {calc.some(excede) && <p className="text-sm text-red-600 print:hidden">Atenção: há item medido acima da quantidade contratada (linha em vermelho).</p>}

      <div className="grid gap-2 sm:grid-cols-3 print:grid-cols-3 print:gap-1">
        <Linha rotulo="Valor do contrato" valor={reais(totalContrato)} />
        <Linha rotulo="Medido até a anterior" valor={reais(anterior)} />
        <Linha rotulo="Acumulado com esta" valor={`${reais(acumulado)} (${totalContrato > 0 ? porcento(acumulado / totalContrato) : "—"})`} />
        <Linha rotulo="Valor bruto desta medição" valor={reais(bruto)} forte />
        <Linha rotulo={`Retenção técnica (${retencaoPct.toLocaleString("pt-BR")}%)`} valor={`- ${reais(v.retencao)}`} />
        {nfPct < 100 && <Linha rotulo={`Valor da NF desta medição (${nfPct.toLocaleString("pt-BR")}%)`} valor={reais(v.nf)} />}
        <Linha rotulo={`Retenção de impostos (${impostoPct.toLocaleString("pt-BR")}%${nfPct < 100 ? " sobre a NF" : ""})`} valor={`- ${reais(v.imposto)}`} />
        <label className="flex items-center justify-between gap-2 rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm print:px-2 print:py-1 print:text-[9px]">
          <span>Outros descontos / adiantamentos</span>
          <input
            name="desconto"
            className="w-28 rounded border border-stone-200 px-1 py-0.5 text-right tabular-nums print:hidden"
            inputMode="decimal"
            placeholder="0,00"
            value={descontoTxt}
            disabled={travada}
            onChange={(e) => setDescontoTxt(e.target.value)}
          />
          <span className="hidden tabular-nums print:inline">- {reais(v.desconto)}</span>
        </label>
        <Linha rotulo="" valor="" vazio />
        <Linha rotulo="Valor líquido da medição" valor={reais(v.liquido)} principal />
      </div>

      {!travada && (
        <div className="flex items-center gap-3 print:hidden">
          <button className="botao" disabled={salvando}>{salvando ? "Salvando…" : "Salvar medição"}</button>
          {estado.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
          {estado.ok && !estado.erro && <span className="text-sm text-emerald-700">Medição salva.</span>}
        </div>
      )}
    </form>
  );
}

function Linha({ rotulo, valor, forte, principal, vazio }: { rotulo: string; valor: string; forte?: boolean; principal?: boolean; vazio?: boolean }) {
  if (vazio) return <div className="hidden sm:block print:block" />;
  return (
    <div className={`flex justify-between gap-2 rounded-lg border px-3 py-2 print:px-2 print:py-1 ${principal ? "border-2 border-amber-500 bg-amber-50 text-base font-bold text-stone-900 print:whitespace-nowrap print:text-[10px]" : forte ? "border-amber-300 bg-amber-50 text-sm font-semibold print:text-[9px]" : "border-stone-300 bg-white text-sm print:text-[9px]"}`}>
      <span>{rotulo}</span>
      <span className="tabular-nums">{valor}</span>
    </div>
  );
}
