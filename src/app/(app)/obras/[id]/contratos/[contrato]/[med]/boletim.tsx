"use client";

import { useActionState, useState } from "react";
import { valorBr } from "@/lib/campos";
import { porcento, reais } from "@/lib/formato";
import { salvarMedicao } from "../../acoes";
import { valoresMedicao, type LinhaMedicao } from "../../calculo";

const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
const r2 = (v: number) => Math.round(v * 100) / 100;

// Boletim de medição: digita a quantidade executada no período e vê valor, acumulado e saldo na hora.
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
  const [qtd, setQtd] = useState<Record<string, string>>(() =>
    Object.fromEntries(linhas.map((l) => [l.id, l.periodo ? l.periodo.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 8 }) : ""])),
  );
  const [descontoTxt, setDescontoTxt] = useState(desconto ? desconto.toLocaleString("pt-BR", { minimumFractionDigits: 2, useGrouping: false }) : "");
  const fmt = (v: number) => (v ? String(Math.round(v * 10000) / 10000).replace(".", ",") : "");
  // Digitar o % preenche a quantidade (útil em item por verba, VB = 1).
  const mudarPct = (l: LinhaMedicao, pct: string) => {
    const p = valorBr(pct);
    setQtd((q) => ({ ...q, [l.id]: pct.trim() === "" ? "" : Number.isFinite(p) ? fmt((p / 100) * l.quantidade) : q[l.id] }));
  };
  const periodo = (id: string) => {
    const v = valorBr(qtd[id]);
    return Number.isFinite(v) ? v : 0;
  };

  const calc = linhas.map((l) => {
    const p = periodo(l.id);
    const acumulado = l.anterior + p;
    return { ...l, periodo: p, acumulado, saldo: l.quantidade - acumulado, valorPeriodo: r2(r2(acumulado * l.preco_unitario) - r2(l.anterior * l.preco_unitario)), valorAcumulado: r2(acumulado * l.preco_unitario) };
  });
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
        <table className="tabela min-w-[900px] text-sm print:min-w-0 print:text-[10px] print:[&_td]:px-1 print:[&_td]:py-0.5 print:[&_th]:px-1 print:[&_th]:text-[8px]">
          <thead>
            <tr>
              <th>Item</th>
              <th>Descrição</th>
              <th>Und.</th>
              <th className="text-right">Contratado</th>
              <th className="text-right">Preço unit.</th>
              <th className="text-right">Acum. anterior</th>
              <th className="text-right">Nesta medição</th>
              <th className="text-right print:hidden">% nesta</th>
              <th className="text-right">Acum. atual</th>
              <th className="text-right">%</th>
              <th className="text-right">Saldo</th>
              <th className="text-right">Valor medição</th>
            </tr>
          </thead>
          <tbody>
            {calc.map((l, n) => (
              <tr key={l.id} className={l.saldo < -0.00005 ? "bg-red-50" : ""}>
                <td>{n + 1}</td>
                <td>{l.descricao}</td>
                <td>{l.unidade}</td>
                <td className="text-right tabular-nums">{num(l.quantidade)}</td>
                <td className="text-right tabular-nums">{reais(l.preco_unitario)}</td>
                <td className="text-right tabular-nums">{num(l.anterior)}</td>
                <td className="text-right">
                  <input
                    className="w-24 rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-right tabular-nums print:w-12 print:border-0 print:bg-transparent print:p-0 print:outline-none"
                    name={`q_${l.id}`}
                    inputMode="decimal"
                    value={qtd[l.id]}
                    disabled={travada}
                    onChange={(e) => setQtd((q) => ({ ...q, [l.id]: e.target.value }))}
                    aria-label={`Quantidade nesta medição: ${l.descricao}`}
                  />
                </td>
                <td className="text-right print:hidden">
                  <input
                    className="w-16 rounded border border-stone-200 px-1 py-0.5 text-right tabular-nums"
                    inputMode="decimal"
                    value={l.quantidade > 0 && l.periodo ? fmt((l.periodo / l.quantidade) * 100) : ""}
                    placeholder="%"
                    disabled={travada}
                    onChange={(e) => mudarPct(l, e.target.value)}
                    aria-label={`Percentual nesta medição: ${l.descricao}`}
                  />
                </td>
                <td className="text-right tabular-nums">{num(l.acumulado)}</td>
                <td className="text-right tabular-nums">{l.quantidade > 0 ? porcento(l.acumulado / l.quantidade) : "—"}</td>
                <td className={`text-right tabular-nums ${l.saldo < -0.00005 ? "font-semibold text-red-600" : ""}`}>{num(l.saldo)}</td>
                <td className="text-right tabular-nums">{reais(l.valorPeriodo)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {calc.some((l) => l.saldo < -0.00005) && <p className="text-sm text-red-600 print:hidden">Atenção: há item medido acima da quantidade contratada (linha em vermelho).</p>}

      <div className="grid gap-2 sm:grid-cols-3 print:grid-cols-3 print:gap-1">
        <Linha rotulo="Valor do contrato" valor={reais(totalContrato)} />
        <Linha rotulo="Medido até a anterior" valor={reais(anterior)} />
        <Linha rotulo="Acumulado com esta" valor={`${reais(acumulado)} (${totalContrato > 0 ? porcento(acumulado / totalContrato) : "—"})`} />
        <Linha rotulo="Valor bruto desta medição" valor={reais(bruto)} forte />
        <Linha rotulo={`Retenção técnica (${retencaoPct.toLocaleString("pt-BR")}%)`} valor={`- ${reais(v.retencao)}`} />
        {nfPct < 100 && <Linha rotulo={`Valor da NF desta medição (${nfPct.toLocaleString("pt-BR")}%)`} valor={reais(v.nf)} />}
        <Linha rotulo={`Retenção de impostos (${impostoPct.toLocaleString("pt-BR")}%${nfPct < 100 ? " sobre a NF" : ""})`} valor={`- ${reais(v.imposto)}`} />
        <label className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 px-3 py-2 text-sm print:px-2 print:py-1 print:text-[9px]">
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
        <Linha rotulo="Valor líquido da medição" valor={reais(v.liquido)} forte />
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

function Linha({ rotulo, valor, forte, vazio }: { rotulo: string; valor: string; forte?: boolean; vazio?: boolean }) {
  if (vazio) return <div className="hidden sm:block print:block" />;
  return (
    <div className={`flex justify-between gap-2 rounded-lg border px-3 py-2 text-sm print:px-2 print:py-1 print:text-[9px] ${forte ? "border-amber-400 bg-amber-50 font-bold" : "border-stone-200"}`}>
      <span>{rotulo}</span>
      <span className="tabular-nums">{valor}</span>
    </div>
  );
}
