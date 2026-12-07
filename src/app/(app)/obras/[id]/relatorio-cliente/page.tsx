import Link from "next/link";
import { hojeBr } from "@/lib/campos";
import { dataBr, mesAno, porcento, reais } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { BotaoImprimir } from "../compras/[cot]/imprimir";
import { Assinatura } from "../compras/[cot]/pedido/folha";
import { Observacoes } from "./observacoes";
import { BarrasEtapas, COR, Legenda, Pizza } from "../graficos";

export async function generateMetadata({ params }: PageProps<"/obras/[id]/relatorio-cliente">) {
  const { id } = await params;
  const { supabase } = await exigirEmpresa();
  const { data: o } = await supabase.from("obras").select("nome").eq("id", id).maybeSingle();
  return { title: o ? `Relatório ao cliente - ${o.nome}` : "Relatório ao cliente" };
}

type Um<T> = T | T[] | null;
const um = <T,>(v: Um<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const mesDe = (iso: string) => `${iso.slice(0, 7)}-01`;
const somarMeses = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
};

// Relatório para o dono da obra: quanto já foi investido, quanto falta, onde foi o dinheiro,
// o que vem pela frente (parcelas e etapas) e o recado do engenheiro. Pensado para sair em PDF.
export default async function RelatorioCliente({ params, searchParams }: PageProps<"/obras/[id]/relatorio-cliente">) {
  const { id } = await params;
  const { mes: mesParam } = await searchParams;
  const { supabase, empresaId } = await exigirEmpresa();
  const hoje = hojeBr();

  const [{ data: obra }, { data: etapas }, { data: grupos }, { data: mensal }, { data: cronoMensal }, { data: crono }, { data: aPagarLista }, logos] = await Promise.all([
    supabase.from("obras").select("nome, endereco, cliente, area_m2, inicio_planejado, fim_planejado, fim_atualizado").eq("id", id).maybeSingle(),
    supabase.from("v_etapa_resumo").select("etapa_id, nome, ordem, orcado, pago, a_pagar").eq("obra_id", id).order("ordem"),
    supabase.from("v_grupo_resumo").select("grupo, pago").eq("obra_id", id).order("pago", { ascending: false }),
    supabase.from("v_realizado_mensal").select("mes, pago").eq("obra_id", id).order("mes"),
    supabase.from("v_cronograma_mensal").select("mes, previsto").eq("obra_id", id).order("mes"),
    supabase.from("cronograma").select("etapa_id, mes, percentual").eq("obra_id", id).gt("percentual", 0),
    supabase.from("lancamentos").select("valor, data, vencimento").eq("obra_id", id).eq("status", "a_pagar"),
    carregarLogos(supabase, empresaId, id),
  ]);

  const mesesComGasto = (mensal ?? []).map((m) => mesDe(m.mes as string));
  const mesAtual = mesDe(hoje);
  const opcoesMes = [...new Set([mesAtual, ...mesesComGasto])].sort().reverse();
  const mesRef = typeof mesParam === "string" && opcoesMes.includes(mesParam) ? mesParam : mesAtual;
  const fimMesRef = somarMeses(mesRef, 1);

  const { data: gastosMes } = await supabase
    .from("lancamentos")
    .select("data, valor, descricao, fornecedores(nome), apropriacoes(nome, etapas(nome))")
    .eq("obra_id", id)
    .eq("status", "pago")
    .gte("data", mesRef)
    .lt("data", fimMesRef)
    .order("valor", { ascending: false });

  const area = Number(obra?.area_m2 ?? 0);
  const linhas = (etapas ?? []).map((e) => ({ id: e.etapa_id as string | null, nome: e.nome as string, orcado: Number(e.orcado), pago: Number(e.pago), aPagar: Number(e.a_pagar) }));
  const orcado = linhas.reduce((s, e) => s + e.orcado, 0);
  const pago = linhas.reduce((s, e) => s + e.pago, 0);
  const aPagar = linhas.reduce((s, e) => s + e.aPagar, 0);
  const saldo = orcado - pago - aPagar;
  const noMes = (gastosMes ?? []).reduce((s, l) => s + Number(l.valor), 0);

  // Cronograma: previsto acumulado até o mês de referência, para comparar com o investido.
  const previstoAteMes = (cronoMensal ?? []).filter((c) => (c.mes as string) <= mesRef).reduce((s, c) => s + Number(c.previsto), 0);
  const temCronograma = (cronoMensal ?? []).length > 0;

  // Investimento mês a mês: últimos 12 meses até o mês de referência.
  const serie = Array.from({ length: 12 }, (_, k) => somarMeses(mesRef, k - 11)).map((m) => ({
    mes: m,
    valor: (mensal ?? []).filter((x) => mesDe(x.mes as string) === m).reduce((s, x) => s + Number(x.pago), 0),
  }));
  const primeiroComGasto = serie.findIndex((s) => s.valor > 0);
  const serieVisivel = primeiroComGasto > 0 ? serie.slice(primeiroComGasto) : serie;
  const maxSerie = Math.max(1, ...serieVisivel.map((s) => s.valor));
  const mesesComValor = serieVisivel.filter((s) => s.valor > 0);
  const mediaMensal = mesesComValor.length ? mesesComValor.reduce((s, x) => s + x.valor, 0) / mesesComValor.length : 0;

  // Previsão de desembolso: próximos 6 meses depois do mês de referência.
  // "Já contratado" = parcelas lançadas como a pagar; "Previsto no cronograma" quando houver.
  const proximos = Array.from({ length: 6 }, (_, k) => somarMeses(mesRef, k + 1));
  const venc = (l: { vencimento: string | null; data: string }) => mesDe(l.vencimento ?? l.data);
  const atrasado = (aPagarLista ?? []).filter((l) => venc(l as { vencimento: string | null; data: string }) <= mesRef).reduce((s, l) => s + Number(l.valor), 0);
  const desembolso = proximos.map((m) => ({
    mes: m,
    contratado: (aPagarLista ?? []).filter((l) => venc(l as { vencimento: string | null; data: string }) === m).reduce((s, l) => s + Number(l.valor), 0),
    previsto: (cronoMensal ?? []).filter((c) => mesDe(c.mes as string) === m).reduce((s, c) => s + Number(c.previsto), 0),
  }));
  const depois = (aPagarLista ?? []).filter((l) => venc(l as { vencimento: string | null; data: string }) > proximos.at(-1)!).reduce((s, l) => s + Number(l.valor), 0);

  // Próximas etapas: pelo cronograma (próximos 2 meses); sem cronograma, as etapas ainda sem gasto, na ordem do orçamento.
  const nomeEtapa = new Map(linhas.map((e) => [e.id, e.nome]));
  const janela = [somarMeses(mesRef, 1), somarMeses(mesRef, 2)];
  const proximasCrono = [...new Set((crono ?? []).filter((c) => janela.includes(mesDe(c.mes as string))).map((c) => c.etapa_id as string))]
    .map((eid) => linhas.find((l) => l.id === eid))
    .filter((l): l is (typeof linhas)[number] => !!l);
  const proximasEtapas = temCronograma ? proximasCrono : linhas.filter((l) => l.id && l.orcado > 0 && l.pago + l.aPagar === 0).slice(0, 6);

  const situacao = (e: (typeof linhas)[number]) => {
    const usado = e.pago + e.aPagar;
    if (!usado) return { nome: "Não iniciada", cor: "bg-stone-100 text-stone-600" };
    if (e.orcado && usado > e.orcado * 1.0001) return { nome: "Acima do orçado", cor: "bg-red-100 text-red-700" };
    return { nome: "Em andamento", cor: "bg-amber-100 text-amber-800" };
  };

  // Custos por grupo (material, mão de obra...) e por etapa, como no dashboard.
  const linhasGrupo = (grupos ?? []).map((g) => ({ nome: g.grupo as string, valor: Number(g.pago) })).filter((g) => g.valor);
  const etapasComValor = linhas.filter((e) => e.orcado || e.pago);

  const principais = (gastosMes ?? []).slice(0, 8);
  const termino = obra?.fim_atualizado || obra?.fim_planejado;

  return (
    <div className="space-y-5 print:space-y-3 print:text-[11px]">
      <div className="flex flex-wrap items-end gap-2 print:hidden">
        <Link href={`/obras/${id}`} className="botao-mini-neutro">← Dashboard</Link>
        <form className="flex flex-wrap items-end gap-2 text-sm">
          <label className="rotulo" htmlFor="mes">Mês de referência</label>
          <select id="mes" name="mes" defaultValue={mesRef} className="campo w-auto">
            {opcoesMes.map((m) => <option key={m} value={m}>{mesAno(m)}{m === mesAtual ? " (atual)" : ""}</option>)}
          </select>
          <button className="botao-secundario">Atualizar</button>
        </form>
        <span className="ml-auto" />
        <BotaoImprimir rotulo="Gerar PDF para o cliente" />
      </div>

      <CabecalhoLogos logos={logos} titulo="Relatório de acompanhamento" />

      <section className="cartao print:border-0 print:p-0 print:shadow-none">
        <div className="cartao-cab flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">Relatório ao cliente · {mesAno(mesRef)}</h2>
          <span className="text-sm">Emitido em {dataBr(hoje)}</span>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
          <Dado rotulo="Obra" valor={obra?.nome} />
          <Dado rotulo="Cliente" valor={obra?.cliente} />
          <Dado rotulo="Endereço" valor={obra?.endereco} />
          <Dado rotulo="Área construída" valor={area ? `${area.toLocaleString("pt-BR")} m²` : null} />
          <Dado rotulo="Início" valor={obra?.inicio_planejado ? dataBr(obra.inicio_planejado) : null} />
          <Dado rotulo="Término previsto" valor={termino ? dataBr(termino) : null} />
        </dl>
      </section>

      <section className="cartao print:break-inside-avoid">
        <h2>Resumo do investimento</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 print:grid-cols-3 print:gap-2">
          <div className="kpi kpi-forte">
            <p>Investido até agora</p>
            <p>{reais(pago)}</p>
            <p className="text-xs">{orcado ? `${porcento(pago / orcado)} do orçamento` : "sem orçamento cadastrado"}</p>
          </div>
          <Kpi rotulo="Orçamento da obra" valor={reais(orcado)} nota={area ? `${reais(orcado / area)} por m²` : undefined} cor="border-l-[#12283f]" />
          <Kpi rotulo={`Investido em ${mesAno(mesRef)}`} valor={reais(noMes)} nota={mediaMensal ? `média mensal ${reais(mediaMensal)}` : undefined} cor="border-l-[#c9a96e]" />
          <Kpi rotulo="Compromissos já contratados" valor={reais(aPagar)} nota="parcelas a vencer" cor="border-l-[#5e7d9c]" />
          <Kpi
            rotulo="Saldo para concluir"
            valor={reais(saldo)}
            nota={saldo < 0 ? "acima do orçamento" : "orçamento − investido − contratado"}
            cor={saldo < 0 ? "border-l-red-600" : "border-l-emerald-600"}
            valorCor={saldo < 0 ? "text-red-600" : undefined}
          />
          <Kpi rotulo="Custo atual por m²" valor={area ? reais(pago / area) : "—"} nota={area && orcado ? `orçado ${reais(orcado / area)}/m²` : undefined} cor="border-l-stone-400" />
        </div>
      </section>

      <section className="cartao print:break-inside-avoid">
        <h2>Avanço financeiro</h2>
        <div className="space-y-3">
          <Progresso rotulo="Investido (pago)" valor={pago} total={orcado} cor="bg-[#12283f]" />
          <Progresso rotulo="Investido + contratado" valor={pago + aPagar} total={orcado} cor="bg-[#5e7d9c]" />
          {temCronograma && <Progresso rotulo={`Previsto no cronograma até ${mesAno(mesRef)}`} valor={previstoAteMes} total={orcado} cor="bg-[#c9a96e]" />}
        </div>
        {temCronograma && (
          <p className="mt-3 text-sm text-stone-600">
            {pago <= previstoAteMes
              ? `O investido está ${reais(previstoAteMes - pago)} abaixo do previsto no cronograma até ${mesAno(mesRef)}.`
              : `O investido está ${reais(pago - previstoAteMes)} acima do previsto no cronograma até ${mesAno(mesRef)}.`}
          </p>
        )}
      </section>

      <section className="cartao print:break-inside-avoid">
        <h2>Investimento mês a mês</h2>
        <div className="flex h-40 items-end gap-1 border-b border-stone-300 print:h-28">
          {serieVisivel.map((s) => (
            <div key={s.mes} className="flex h-full flex-1 flex-col items-center justify-end gap-0.5">
              <span className="text-[9px] tabular-nums text-stone-500">{s.valor ? `${Math.round(s.valor / 1000).toLocaleString("pt-BR")} mil` : ""}</span>
              <div
                className={`w-full max-w-10 rounded-t print:[print-color-adjust:exact] ${s.mes === mesRef ? "bg-amber-500" : "bg-[#12283f]"}`}
                style={{ height: `${(s.valor / maxSerie) * 100}%` }}
              />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1">
          {serieVisivel.map((s) => (
            <span key={s.mes} className={`flex-1 text-center text-[10px] ${s.mes === mesRef ? "font-bold" : "text-stone-500"}`}>{mesAno(s.mes)}</span>
          ))}
        </div>
      </section>

      {etapasComValor.length > 0 && (
        <section className="cartao print:break-inside-avoid">
          <h2>Custos por etapa: orçado x investido</h2>
          <div className="mb-3 print:mb-2 print:[&_*]:[print-color-adjust:exact]">
            <Legenda
              itens={[
                { cor: COR.orcado, nome: "Orçado" },
                { cor: COR.realizado, nome: "Investido" },
                { cor: COR.estouro, nome: "Acima do orçado" },
              ]}
            />
          </div>
          <div className="print:[&_*]:[print-color-adjust:exact]">
            <BarrasEtapas etapas={etapasComValor} />
          </div>
        </section>
      )}

      {linhasGrupo.length > 0 && (
        <section className="cartao overflow-x-auto print:break-inside-avoid">
          <h2>Custos por grupo</h2>
          <div className="grid items-center gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] print:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] print:[&_*]:[print-color-adjust:exact]">
            <Pizza linhas={linhasGrupo} />
            <table className="tabela tabela-cartoes text-sm print:text-[10px] print:[&_td]:py-0.5">
              <thead>
                <tr>
                  <th>Grupo</th>
                  <th className="text-right">Investido</th>
                  <th className="text-right">R$/m²</th>
                  <th className="text-right">%</th>
                </tr>
              </thead>
              <tbody>
                {linhasGrupo.map((g) => (
                  <tr key={g.nome}>
                    <td className="font-medium">{g.nome}</td>
                    <td data-label="Investido" className="text-right tabular-nums">{reais(g.valor)}</td>
                    <td data-label="R$/m²" className="text-right tabular-nums">{area ? reais(g.valor / area) : "—"}</td>
                    <td data-label="%" className="text-right tabular-nums">{pago ? porcento(g.valor / pago) : ""}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td data-label="Investido" className="text-right tabular-nums">{reais(pago)}</td>
                  <td data-label="R$/m²" className="text-right tabular-nums">{area ? reais(pago / area) : "—"}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      <section className="cartao overflow-x-auto print:overflow-visible print:break-inside-auto">
        <h2>Situação por etapa</h2>
        <table className="tabela tabela-cartoes text-sm print:text-[10px] print:[&_td]:py-0.5">
          <thead>
            <tr>
              <th>Etapa</th>
              <th className="text-right">Orçado</th>
              <th className="text-right">Investido</th>
              <th className="text-right">Contratado</th>
              <th className="w-40">Consumo do orçamento</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {linhas.filter((e) => e.orcado || e.pago || e.aPagar).map((e) => {
              const consumo = e.orcado ? (e.pago + e.aPagar) / e.orcado : e.pago + e.aPagar ? 1 : 0;
              const s = situacao(e);
              return (
                <tr key={e.id ?? "sem-etapa"}>
                  <td className="font-medium">{e.nome}</td>
                  <td data-label="Orçado" className="text-right tabular-nums">{reais(e.orcado)}</td>
                  <td data-label="Investido" className="text-right tabular-nums">{reais(e.pago)}</td>
                  <td data-label="Contratado" className="text-right tabular-nums text-stone-600">{e.aPagar ? reais(e.aPagar) : "—"}</td>
                  <td data-label="Consumo">
                    <div className="flex items-center gap-2 max-sm:w-1/2">
                      <div className="h-1.5 flex-1 rounded bg-stone-100 print:[print-color-adjust:exact]">
                        <div className={`h-1.5 rounded print:[print-color-adjust:exact] ${consumo > 1 ? "bg-red-500" : "bg-amber-500"}`} style={{ width: `${Math.min(consumo, 1) * 100}%` }} />
                      </div>
                      <span className="w-12 text-right text-xs tabular-nums text-stone-500">{e.orcado ? porcento(consumo) : ""}</span>
                    </div>
                  </td>
                  <td data-label="Situação">
                    <span className={`inline-block whitespace-nowrap rounded px-1.5 py-0.5 text-xs font-semibold print:[print-color-adjust:exact] ${s.cor}`}>{s.nome}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>Total</td>
              <td data-label="Orçado" className="text-right tabular-nums">{reais(orcado)}</td>
              <td data-label="Investido" className="text-right tabular-nums">{reais(pago)}</td>
              <td data-label="Contratado" className="text-right tabular-nums">{reais(aPagar)}</td>
              <td data-label="Consumo" className="text-xs">{orcado ? porcento((pago + aPagar) / orcado) : ""}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </section>

      <div className="grid gap-5 lg:grid-cols-2 print:grid-cols-2 print:gap-3">
        <section className="cartao overflow-x-auto print:break-inside-avoid">
          <h2>Previsão de desembolso</h2>
          <table className="tabela text-sm print:text-[10px]">
            <thead>
              <tr>
                <th>Mês</th>
                <th className="text-right">Já contratado</th>
                {temCronograma && <th className="text-right">Previsto (cronograma)</th>}
              </tr>
            </thead>
            <tbody>
              {atrasado > 0 && (
                <tr>
                  <td>Até {mesAno(mesRef)}</td>
                  <td className="text-right tabular-nums">{reais(atrasado)}</td>
                  {temCronograma && <td />}
                </tr>
              )}
              {desembolso.map((d) => (
                <tr key={d.mes}>
                  <td>{mesAno(d.mes)}</td>
                  <td className="text-right tabular-nums">{d.contratado ? reais(d.contratado) : "—"}</td>
                  {temCronograma && <td className="text-right tabular-nums">{d.previsto ? reais(d.previsto) : "—"}</td>}
                </tr>
              ))}
              {depois > 0 && (
                <tr>
                  <td>Depois de {mesAno(proximos.at(-1)!)}</td>
                  <td className="text-right tabular-nums">{reais(depois)}</td>
                  {temCronograma && <td />}
                </tr>
              )}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-stone-500">“Já contratado” são parcelas de compras e serviços já fechados, pelo vencimento.</p>
        </section>

        <section className="cartao print:break-inside-avoid">
          <h2>Próximas etapas</h2>
          {proximasEtapas.length ? (
            <ul className="space-y-1.5 text-sm">
              {proximasEtapas.map((e) => (
                <li key={e.id ?? e.nome} className="flex items-baseline justify-between gap-3 border-b border-stone-100 pb-1">
                  <span className="font-medium">{nomeEtapa.get(e.id) ?? e.nome}</span>
                  <span className="tabular-nums text-stone-600">{reais(e.orcado)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-stone-600">Nenhuma etapa nova prevista para os próximos meses.</p>
          )}
          <p className="mt-2 text-xs text-stone-500">
            {temCronograma ? `Etapas com serviço previsto no cronograma em ${janela.map(mesAno).join(" e ")}.` : "Etapas do orçamento que ainda não começaram, na ordem de execução."}
          </p>
        </section>
      </div>

      <section className="cartao overflow-x-auto print:break-inside-avoid">
        <h2>Principais gastos de {mesAno(mesRef)}</h2>
        {principais.length ? (
          <table className="tabela tabela-cartoes text-sm print:text-[10px]">
            <thead>
              <tr>
                <th>Data</th>
                <th>Fornecedor</th>
                <th>Etapa</th>
                <th className="text-right">Valor</th>
              </tr>
            </thead>
            <tbody>
              {principais.map((l, k) => {
                const ap = um(l.apropriacoes as Um<{ nome: string; etapas: Um<{ nome: string }> }>);
                return (
                  <tr key={k}>
                    <td data-label="Data" className="tabular-nums">{dataBr(l.data as string)}</td>
                    <td data-label="Fornecedor">{um(l.fornecedores as Um<{ nome: string }>)?.nome ?? l.descricao}</td>
                    <td data-label="Etapa">{um(ap?.etapas ?? null)?.nome ?? ap?.nome ?? ""}</td>
                    <td data-label="Valor" className="text-right tabular-nums">{reais(l.valor)}</td>
                  </tr>
                );
              })}
            </tbody>
            {(gastosMes ?? []).length > principais.length && (
              <tfoot>
                <tr>
                  <td colSpan={3}>Total do mês ({(gastosMes ?? []).length} pagamentos)</td>
                  <td className="text-right tabular-nums">{reais(noMes)}</td>
                </tr>
              </tfoot>
            )}
          </table>
        ) : (
          <p className="text-sm text-stone-600">Nenhum pagamento em {mesAno(mesRef)}.</p>
        )}
      </section>

      <Observacoes obraId={id} />

      <Assinatura assinatura={logos.assinatura} className="hidden print:flex" />
    </div>
  );
}

function Dado({ rotulo, valor }: { rotulo: string; valor: string | null | undefined }) {
  if (!valor) return null;
  return (
    <div>
      <dt className="inline text-stone-500">{rotulo}: </dt>
      <dd className="inline font-medium">{valor}</dd>
    </div>
  );
}

function Kpi({ rotulo, valor, nota, cor, valorCor }: { rotulo: string; valor: string; nota?: string; cor: string; valorCor?: string }) {
  return (
    <div className={`kpi ${cor}`}>
      <p>{rotulo}</p>
      <p className={valorCor}>{valor}</p>
      {nota && <p className="text-xs text-stone-500">{nota}</p>}
    </div>
  );
}

function Progresso({ rotulo, valor, total, cor }: { rotulo: string; valor: number; total: number; cor: string }) {
  const p = total ? valor / total : 0;
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span>{rotulo}</span>
        <span className="font-semibold tabular-nums">{porcento(p)} · {reais(valor)}</span>
      </div>
      <div className="h-3 rounded bg-stone-100 print:[print-color-adjust:exact]">
        <div className={`h-3 rounded ${p > 1 ? "bg-red-500" : cor} print:[print-color-adjust:exact]`} style={{ width: `${Math.min(p, 1) * 100}%` }} />
      </div>
    </div>
  );
}
