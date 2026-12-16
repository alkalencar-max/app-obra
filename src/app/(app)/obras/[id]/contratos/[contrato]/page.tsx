import Link from "next/link";
import { notFound } from "next/navigation";
import { dataBr, porcento, reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { adicionarDoOrcamento, atualizarContrato, excluirItemContrato, novaMedicao, salvarItemContrato } from "../acoes";
import { EscolherOrcamento } from "../escolher-orcamento";
import { carregarOrcamento } from "../orcamento";
import { BarraInline, ColunasMedicao } from "../../graficos";
import { montarBoletim, resumoContrato, type ItemContrato, type Medicao } from "../calculo";
import { atualizarContratoPelaCotacao } from "../../empreiteiro/acoes";
import { PrevistoMedido } from "../previsto-medido";

const num = (v: number, casas = 4) => v.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: casas });
const grade = "grid grid-cols-3 items-center gap-1 px-1 py-2 sm:grid-cols-[2.5rem_1fr_4rem_6rem_7rem_7.5rem_5.5rem_5.5rem] items-center gap-1 px-2 py-1";

export default async function ContratoPagina({ params, searchParams }: PageProps<"/obras/[id]/contratos/[contrato]">) {
  const { id, contrato: contratoId } = await params;
  const { erro, ok } = await searchParams;
  const { supabase } = await exigirEmpresa();

  const [orcamento, { data: contrato }, { data: itens }, { data: medicoes }, { data: quantidades }, { data: apropriacoes }] = await Promise.all([
    carregarOrcamento(supabase, id),
    supabase.from("contratos").select("id, numero, empreiteiro, objeto, retencao_pct, imposto_pct, nf_pct, inicio, apropriacao_id, status").eq("id", contratoId).eq("obra_id", id).maybeSingle(),
    supabase.from("contrato_itens").select("id, ordem, descricao, unidade, quantidade, preco_unitario, total, previsto").eq("contrato_id", contratoId).order("ordem"),
    supabase.from("contrato_medicoes").select("*").eq("contrato_id", contratoId).order("numero"),
    supabase.from("contrato_medicao_itens").select("medicao_id, item_id, quantidade, contrato_medicoes!inner(contrato_id)").eq("contrato_medicoes.contrato_id", contratoId),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
  ]);
  if (!contrato) notFound();
  // Contrato gerado da cotação de mão de obra do empreiteiro (aba Empreiteiro).
  const { data: origem } = await supabase.from("cotacoes").select("id, numero").eq("contrato_id", contratoId).maybeSingle();

  const lista = (itens ?? []) as ItemContrato[];
  const meds = (medicoes ?? []) as Medicao[];
  const qtds = (quantidades ?? []) as { medicao_id: string; item_id: string; quantidade: number }[];
  const totalContrato = lista.reduce((s, i) => s + Number(i.total), 0);
  const painel = resumoContrato(contrato, lista, meds, qtds);
  const resumoMed = painel.porMedicao;
  const medido = painel.medido;
  const ret = Number(contrato.retencao_pct);
  // Quanto de cada item já foi medido (para a barrinha da planilha).
  const ultimoBoletim = meds.length ? montarBoletim(lista, meds, qtds, meds[meds.length - 1].id) : null;
  const pctItem = new Map((ultimoBoletim?.linhas ?? []).map((l) => [l.id, l.pctAcumulado]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Link href={`/obras/${id}/contratos`} className="botao-mini-neutro">← Contratos</Link>
        <span className="ml-auto" />
        {meds.length > 0 && <Link href={`/obras/${id}/contratos/${contratoId}/relatorio`} className="botao-secundario">📄 Relatório de medição</Link>}
      </div>

      {erro && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">{String(erro)}</p>}
      {ok && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{String(ok)}</p>}
      {origem && (
        <section className="cartao flex flex-wrap items-center gap-2 text-sm print:hidden">
          <span>Este contrato veio da planilha do empreiteiro <b>COT{origem.numero}</b>. Para mudar itens, quantidades, preços ou cronograma, edite a cotação e atualize aqui.</span>
          <Link href={`/obras/${id}/empreiteiro/${origem.id}`} className="botao-secundario">Editar a cotação</Link>
          <form action={atualizarContratoPelaCotacao.bind(null, id, origem.id, `/obras/${id}/contratos/${contratoId}`)}>
            <button className="botao-secundario">Atualizar contrato pela cotação</button>
          </form>
        </section>
      )}

      <section className="cartao space-y-3">
        <h2>Contrato {String(contrato.numero).padStart(2, "0")} · {contrato.empreiteiro}</h2>
        <p className="text-sm text-stone-600">{contrato.objeto}{contrato.inicio ? ` · início ${dataBr(contrato.inicio)}` : ""}</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Numero rotulo="Valor do contrato" valor={reais(totalContrato)} tom="border-l-stone-400" />
          <Numero rotulo="Total medido (bruto)" valor={reais(medido)} tom="border-l-[#12283f]" />
          <Numero rotulo="% executado" valor={totalContrato > 0 ? porcento(medido / totalContrato) : "—"} tom="border-l-[#12283f]" />
          <Numero rotulo="Saldo a medir" valor={reais(painel.saldo)} tom="border-l-[#c9a96e]" />
          <Numero rotulo={`Retenção técnica (${num(ret, 2)}%)`} valor={reais(painel.retencao)} tom="border-l-[#86693a]" />
          <Numero rotulo={`Impostos retidos (${num(Number(contrato.imposto_pct), 2)}%${Number(contrato.nf_pct ?? 100) < 100 ? ` sobre ${num(Number(contrato.nf_pct), 2)}% de NF` : ""})`} valor={reais(painel.imposto)} tom="border-l-[#86693a]" />
          <Numero rotulo="Outros descontos" valor={reais(painel.desconto)} tom="border-l-stone-400" />
          <Numero rotulo="Total líquido das medições" valor={reais(painel.liquido)} tom="kpi-forte" />
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-stone-100" title={`${porcento(painel.pct)} executado`}>
          <div className="h-2 rounded-full bg-[#12283f]" style={{ width: `${Math.min(100, painel.pct * 100)}%` }} />
        </div>
        {(resumoMed.length > 1 || painel.previstoMes.length > 0) && (
          <div className="grid gap-4 lg:grid-cols-2">
            {resumoMed.length > 0 && (
              <div>
                <h3 className="mb-1 text-sm font-semibold">Valor bruto por medição</h3>
                <ColunasMedicao medicoes={resumoMed.map((m) => ({ nome: `M${String(m.numero).padStart(2, "0")}`, valor: m.bruto }))} />
              </div>
            )}
            {painel.previstoMes.length > 0 && (
              <div>
                <h3 className="mb-1 text-sm font-semibold">Previsto x medido (acumulado)</h3>
                <PrevistoMedido previsto={painel.previstoMes} medido={resumoMed.map((m) => m.acumulado)} />
              </div>
            )}
          </div>
        )}
        <details>
          <summary className="cursor-pointer text-sm text-stone-600">Editar dados do contrato</summary>
          <form action={atualizarContrato.bind(null, id, contratoId)} className="mt-3 grid gap-3 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="empreiteiro">Empreiteiro</label>
              <input className="campo" id="empreiteiro" name="empreiteiro" defaultValue={contrato.empreiteiro} required />
            </div>
            <div className="sm:col-span-4">
              <label className="rotulo" htmlFor="objeto">Objeto</label>
              <input className="campo" id="objeto" name="objeto" defaultValue={contrato.objeto} required />
            </div>
            <div>
              <label className="rotulo" htmlFor="retencao_pct">Retenção técnica (%)</label>
              <input className="campo" id="retencao_pct" name="retencao_pct" inputMode="decimal" defaultValue={num(ret, 2)} />
            </div>
            <div>
              <label className="rotulo" htmlFor="imposto_pct">Retenção impostos (%)</label>
              <input className="campo" id="imposto_pct" name="imposto_pct" inputMode="decimal" defaultValue={num(Number(contrato.imposto_pct), 2)} />
            </div>
            <div>
              <label className="rotulo" htmlFor="nf_pct">% da medição em NF</label>
              <input className="campo" id="nf_pct" name="nf_pct" inputMode="decimal" defaultValue={num(Number(contrato.nf_pct ?? 100), 2)} />
            </div>
            <div>
              <label className="rotulo" htmlFor="inicio">Início</label>
              <input className="campo" id="inicio" name="inicio" type="date" defaultValue={contrato.inicio ?? ""} />
            </div>
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="apropriacao_id">Apropriação</label>
              <select className="campo" id="apropriacao_id" name="apropriacao_id" defaultValue={contrato.apropriacao_id ?? ""}>
                <option value="">—</option>
                {(apropriacoes ?? []).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="rotulo" htmlFor="status">Situação</label>
              <select className="campo" id="status" name="status" defaultValue={contrato.status}>
                <option value="ativo">Ativo</option>
                <option value="encerrado">Encerrado</option>
              </select>
            </div>
            <div className="flex items-end sm:col-span-2">
              <button className="botao">Salvar contrato</button>
            </div>
          </form>
        </details>
      </section>

      <section className="cartao overflow-x-auto">
        <h2>Planilha do contrato (itens e preços)</h2>
        <p className="mb-2 text-xs text-stone-500 sm:hidden">Em cada item: descrição, unidade, quantidade, preço unitário, total e % executado.</p>
        <div className="text-sm sm:min-w-[840px]">
          <div className={`${grade} border-b max-sm:hidden border-stone-200 text-xs font-semibold text-stone-600`}>
            <span>Item</span><span>Descrição</span><span>Und.</span><span className="text-right">Quant.</span><span className="text-right">Preço unit.</span><span className="text-right">Total</span><span className="text-right">Executado</span><span />
          </div>
          {lista.map((i, n) => (
            <form key={i.id} action={salvarItemContrato.bind(null, id, contratoId)} className={`${grade} border-b border-stone-100`}>
              <input type="hidden" name="id" value={i.id} />
              <span className="text-stone-500 max-sm:hidden">{n + 1}</span>
              <textarea className="col-span-3 rounded border border-transparent px-1 py-0.5 font-medium hover:border-stone-200 focus:border-amber-500 max-sm:border-stone-200 sm:col-span-1 sm:font-normal [field-sizing:content] resize-none leading-snug whitespace-pre-wrap break-words" name="descricao" defaultValue={i.descricao} rows={Math.max(1, Math.ceil(String(i.descricao).length / 48))} aria-label="Descrição" />
              <input className="rounded border border-transparent px-1 py-0.5 hover:border-stone-200 max-sm:border-stone-200" name="unidade" defaultValue={i.unidade ?? ""} aria-label="Unidade" />
              <input className="rounded border border-transparent px-1 py-0.5 text-right tabular-nums hover:border-stone-200 max-sm:border-stone-200" name="quantidade" defaultValue={num(Number(i.quantidade))} aria-label="Quantidade" />
              <input className="rounded border border-transparent px-1 py-0.5 text-right tabular-nums hover:border-stone-200 max-sm:border-stone-200" name="preco_unitario" defaultValue={Number(i.preco_unitario).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false })} aria-label="Preço unitário" />
              <span className="text-right tabular-nums">{reais(i.total)}</span>
              <span className="space-y-0.5 text-right text-xs tabular-nums">
                {porcento(pctItem.get(i.id) ?? 0)}
                <BarraInline valor={pctItem.get(i.id) ?? 0} max={1} />
              </span>
              <span className="flex justify-end gap-2 text-xs">
                <button className="botao-mini">salvar</button>
                <button formAction={excluirItemContrato.bind(null, id, contratoId)} className="botao-mini-perigo !px-2 !py-0.5" title="Excluir item">×</button>
              </span>
            </form>
          ))}
          <form action={salvarItemContrato.bind(null, id, contratoId)} className={`${grade} bg-stone-50`}>
            <span className="text-stone-400 max-sm:hidden">+</span>
            <input className="campo col-span-3 py-1 sm:col-span-1" name="descricao" placeholder="Novo item: ex.: ALVENARIA DE VEDAÇÃO" aria-label="Descrição do novo item" required />
            <input className="campo py-1" name="unidade" placeholder="m²" aria-label="Unidade" />
            <input className="campo py-1 text-right" name="quantidade" placeholder="qtd" aria-label="Quantidade" />
            <input className="campo py-1 text-right" name="preco_unitario" placeholder="R$" aria-label="Preço unitário" />
            <span />
            <span />
            <button className="botao py-1 text-xs">+ incluir</button>
          </form>
          <div className="flex justify-between gap-2 px-1 py-2 font-semibold sm:hidden">
            <span>Total do contrato</span>
            <span className="tabular-nums">{reais(totalContrato)} <span className="text-xs font-normal text-stone-500">({porcento(painel.pct)} executado)</span></span>
          </div>
          <div className={`${grade} font-semibold max-sm:hidden`}>
            <span /><span>Total do contrato</span><span /><span /><span /><span className="text-right tabular-nums">{reais(totalContrato)}</span><span className="text-right text-xs tabular-nums">{porcento(painel.pct)}</span><span />
          </div>
        </div>
      </section>

      {orcamento.some((e) => e.itens.length > 0) && (
        <details className="cartao" open={lista.length === 0}>
          <summary className="cursor-pointer font-semibold">Puxar itens do orçamento da obra</summary>
          <form action={adicionarDoOrcamento.bind(null, id, contratoId)} className="mt-3 space-y-3">
            <EscolherOrcamento etapas={orcamento} />
            <button className="botao">Incluir no contrato</button>
          </form>
        </details>
      )}

      <section className="cartao overflow-x-auto">
        <h2>Medições</h2>
        {resumoMed.length > 0 ? (
          <table className="tabela tabela-cartoes min-w-[720px]">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Período</th>
                <th className="text-right">Bruto</th>
                <th className="text-right">Retenção</th>
                <th className="text-right">Impostos</th>
                <th className="text-right">Descontos</th>
                <th className="text-right">Líquido</th>
                <th className="text-right">Acumulado</th>
                <th>Financeiro</th>
              </tr>
            </thead>
            <tbody>
              {resumoMed.map((m) => {
                return (
                  <tr key={m.id}>
                    <td><Link href={`/obras/${id}/contratos/${contratoId}/${m.id}`} className="font-medium underline">Medição {String(m.numero).padStart(2, "0")}</Link>{m.aprovado_em === null && <span className="ml-2 whitespace-nowrap rounded bg-amber-100 px-1.5 text-xs text-amber-900 print:hidden">aguardando aprovação</span>}</td>
                    <td data-label="Período">{m.periodo_inicio ? `${dataBr(m.periodo_inicio)} a ` : ""}{dataBr(m.periodo_fim)}</td>
                    <td data-label="Bruto" className="text-right tabular-nums">{reais(m.bruto)}</td>
                    <td data-label="Retenção" className="text-right tabular-nums">{reais(m.retencao)}</td>
                    <td data-label="Impostos" className="text-right tabular-nums">{reais(m.imposto)}</td>
                    <td data-label="Descontos" className="text-right tabular-nums">{reais(m.desconto)}</td>
                    <td data-label="Líquido" className="text-right font-medium tabular-nums">{reais(m.liquido)}</td>
                    <td data-label="Acumulado" className="text-right tabular-nums">{reais(m.acumulado)}</td>
                    <td data-label="Financeiro">{m.lancamento_id ? <span className="text-emerald-700">✓ em A pagar</span> : <span className="text-stone-400">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td colSpan={2}>Total</td>
                <td data-label="Bruto" className="text-right tabular-nums">{reais(painel.medido)}</td>
                <td data-label="Retenção" className="text-right tabular-nums">{reais(painel.retencao)}</td>
                <td data-label="Impostos" className="text-right tabular-nums">{reais(painel.imposto)}</td>
                <td data-label="Descontos" className="text-right tabular-nums">{reais(painel.desconto)}</td>
                <td data-label="Líquido" className="text-right tabular-nums">{reais(painel.liquido)}</td>
                <td />
                <td />
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="text-sm text-stone-600">Nenhuma medição ainda.{lista.length === 0 && " Cadastre os itens do contrato acima antes."}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {lista.length > 0 && (
            <form action={novaMedicao.bind(null, id, contratoId)}>
              <button className="botao">+ Nova medição</button>
            </form>
          )}
          {meds.length > 0 && <Link href={`/obras/${id}/contratos/${contratoId}/relatorio`} className="botao-secundario">📄 Gerar relatório de medição</Link>}
        </div>
      </section>
    </div>
  );
}

function Numero({ rotulo, valor, tom }: { rotulo: string; valor: string; tom: string }) {
  return (
    <div className={`kpi ${tom}`}>
      <p>{rotulo}</p>
      <p>{valor}</p>
    </div>
  );
}
