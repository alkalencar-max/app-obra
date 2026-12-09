import Link from "next/link";
import { Fragment } from "react";
import { porcento, reais } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { BotaoImprimir } from "../compras/[cot]/imprimir";
import { excluirItem, salvarItem } from "./acoes";
import { CompletarEapBase } from "./eap-base";
import { escolherEmpreiteiro } from "../empreiteiro/acoes";
import { ImportarOrcamento } from "./importar-orcamento";
import { NomeEtapa } from "./nome-etapa";
import { NovaEtapa } from "./nova-etapa";
import { OrdenarEtapas } from "./ordenar-etapas";

type Item = { id: string; etapa_id: string; descricao: string; tipo: string; quantidade: number; unidade: string | null; custo_unitario: number; total: number; preco_base: boolean; preco_cotacao_id: string | null };

const TIPOS = [
  { valor: "material", nome: "Material" },
  { valor: "servico", nome: "Serviço" },
  { valor: "equipamento", nome: "Equipamento" },
];
const nomeTipo = (t: string) => TIPOS.find((x) => x.valor === t)?.nome ?? t;

export default async function Orcamento({ params, searchParams }: PageProps<"/obras/[id]/orcamento">) {
  const { id } = await params;
  const { erro, ok } = await searchParams;
  const { supabase, empresaId, admin } = await exigirEmpresa();
  const [{ data: obra }, { data: etapas }, { data: itens }, logos] = await Promise.all([
    supabase.from("obras").select("area_m2").eq("id", id).single(),
    supabase.from("etapas").select("id, nome, ordem, valor_orcado").eq("obra_id", id).order("ordem").order("nome"),
    supabase.from("orcamento_itens").select("id, etapa_id, descricao, tipo, quantidade, unidade, custo_unitario, total, preco_base, preco_cotacao_id").eq("obra_id", id).order("ordem"),
    carregarLogos(supabase, empresaId, id),
  ]);
  // Itens com a quantidade vinda do Quantitativo (fonte única).
  const { data: qtds } = await supabase.from("quantitativo_linhas").select("orcamento_item_id").eq("obra_id", id).not("orcamento_item_id", "is", null);
  const doQuantitativo = new Set((qtds ?? []).map((q) => q.orcamento_item_id as string));
  const empreiteiro = await cotacoesEmpreiteiro(supabase, id);
  const lista = (itens ?? []) as Item[];
  const area = Number(obra?.area_m2 ?? 0);
  const total = (etapas ?? []).reduce((s, e) => s + Number(e.valor_orcado), 0);
  const porTipo = TIPOS.map((t) => ({ ...t, soma: lista.filter((i) => i.tipo === t.valor).reduce((s, i) => s + Number(i.total), 0) }));

  return (
    <div className="space-y-4">
      <CabecalhoLogos logos={logos} titulo="Orçamento" />
      <div className="flex flex-wrap justify-end gap-2 print:hidden">
        <Link href={`/obras/${id}/curva-abc`} className="botao-secundario">Curva ABC</Link>
        <BotaoImprimir />
      </div>
      <section className="grid grid-cols-2 gap-3 md:grid-cols-5 print:grid-cols-5 print:gap-2">
        <div className="kpi kpi-forte">
          <p>Orçamento total</p>
          <p>{reais(total)}</p>
        </div>
        <div className="kpi border-l-[#12283f]">
          <p>R$ / m²</p>
          <p>{area ? reais(total / area) : "informe a área"}</p>
        </div>
        {porTipo.map((t) => (
          <div key={t.valor} className="kpi">
            <p>{t.valor === "material" ? "Materiais" : `${t.nome}s`}</p>
            <p>{reais(t.soma)}</p>
            <p className="text-xs text-stone-500">{total ? porcento(t.soma / total) : ""}</p>
          </div>
        ))}
      </section>

      <ImpressaoOrcamento etapas={(etapas ?? []).map((e) => ({ id: e.id as string, nome: e.nome as string, valor: Number(e.valor_orcado) }))} itens={lista} total={total} />

      {/* Telas de edição: não saem no papel. */}
      <div className="space-y-4 print:hidden">
      {erro && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800">{String(erro)}</p>}
      {ok && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{String(ok)}</p>}
      {empreiteiro.map((c) => (
        <section key={c.id} className="cartao space-y-2">
          <h2>Mão de obra do empreiteiro</h2>
          <p className="text-sm">
            <Link href={`/obras/${id}/empreiteiro/${c.id}`} className="font-medium underline decoration-stone-300 hover:decoration-amber-500">COT{c.numero} · {c.titulo}</Link>
          </p>
          <form action={escolherEmpreiteiro.bind(null, id, c.id)} className="flex flex-wrap items-center gap-2 text-sm">
            <input type="hidden" name="voltar" value={`/obras/${id}/orcamento`} />
            <label className="rotulo mb-0" htmlFor={`prop-${c.id}`}>Preço de qual empreiteiro entra no orçamento</label>
            <select className="campo w-auto py-1" id={`prop-${c.id}`} name="proposta_id" defaultValue={c.escolhida ?? ""}>
              <option value="">nenhum (tirar do orçamento)</option>
              {c.propostas.map((p) => (
                <option key={p.id} value={p.id} disabled={p.faltam > 0}>
                  {p.nome} · {reais(p.total)}{p.faltam ? ` (faltam ${p.faltam} preços)` : ""}
                </option>
              ))}
            </select>
            <button className="botao py-1">{c.escolhida ? "Aplicar / reaplicar" : "Aplicar no orçamento"}</button>
          </form>
          <p className="text-xs text-stone-500">
            {c.escolhida ? `No orçamento: ${c.propostas.find((p) => p.id === c.escolhida)?.nome ?? ""}, ${reais(c.noOrcamento)} nos itens da EAP ligados (ou em linhas "MO ..." quando não há vínculo). ` : "Nenhum empreiteiro no orçamento ainda. "}
            Cada item vai para o item da EAP ligado na aba Empreiteiro (ou pelo rateio). Trocar de empreiteiro só troca os preços.
          </p>
        </section>
      ))}
      <ImportarOrcamento obraId={id} aberto={lista.length === 0} />
      {lista.some((i) => i.preco_base) && (
        <p className="cartao border-l-4 border-l-sky-400 bg-sky-50 text-sm text-sky-900">
          Itens em azul com a etiqueta <span className="rounded bg-sky-100 px-1 text-xs font-semibold text-sky-700">base</span> estão com o preço da EAP base ({lista.filter((i) => i.preco_base).length} itens, {reais(lista.filter((i) => i.preco_base).reduce((s, i) => s + Number(i.total), 0))}). Ao salvar o item com os valores desta obra, o destaque sai.
        </p>
      )}

      <OrdenarEtapas key={(etapas ?? []).map((e) => e.id).join()} obraId={id} ids={(etapas ?? []).map((e) => e.id as string)} nomes={(etapas ?? []).map((e) => e.nome as string)}>
      {(etapas ?? []).map((e) => {
        const doEtapa = lista.filter((i) => i.etapa_id === e.id);
        return (
          <details key={e.id} id={`etapa-${e.id}`} className="cartao group scroll-mt-4" open>
            <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold"><span className="mr-1 inline-block text-stone-400 transition group-open:rotate-90">▸</span>{e.nome}</span>
              <span className="text-sm tabular-nums">
                <span className="font-bold">{reais(e.valor_orcado)}</span>
                <span className="ml-2 text-xs text-stone-500">{doEtapa.length} itens{total ? ` · ${porcento(Number(e.valor_orcado) / total)}` : ""}</span>
              </span>
            </summary>
            <div className="mt-2">
              <NomeEtapa obraId={id} id={e.id} nome={e.nome} />
            </div>
            <p className="mt-3 text-xs text-stone-500 sm:hidden">Em cada item: descrição, tipo, quantidade, unidade, custo unitário e total.</p>
            <div className="mt-3 overflow-x-auto">
              <table className="tabela sm:min-w-[720px]">
                <thead className="max-sm:hidden">
                  <tr>
                    <th>Descrição</th>
                    <th>Tipo</th>
                    <th className="text-right">Quant.</th>
                    <th>Und.</th>
                    <th className="text-right">Custo unit.</th>
                    <th className="text-right">Total</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {doEtapa.map((i) => (
                    <tr key={i.id} className={i.preco_base ? "bg-sky-50" : undefined} title={i.preco_base ? "Preço base (EAP padrão): ainda não editado nesta obra" : undefined}>
                      <td colSpan={7} className={`p-0 ${i.preco_base ? "border-l-4 border-l-sky-400" : ""}`}>
                        <form action={salvarItem.bind(null, id)} className="grid grid-cols-3 items-center gap-1 px-1 py-2 sm:grid-cols-[1fr_7rem_5rem_4rem_6.5rem_7rem_5.5rem] sm:px-2 sm:py-1">
                          <input type="hidden" name="id" value={i.id} />
                          <textarea className="col-span-3 rounded border border-transparent px-1 py-0.5 font-medium hover:border-stone-200 focus:border-amber-500 max-sm:border-stone-200 sm:col-span-1 sm:font-normal [field-sizing:content] resize-none leading-snug whitespace-pre-wrap break-words" name="descricao" defaultValue={i.descricao} rows={Math.max(1, Math.ceil(String(i.descricao).length / 48))} aria-label="Descrição" />
                          <select className="rounded border border-transparent bg-transparent px-1 py-0.5 text-xs hover:border-stone-200" name="tipo" defaultValue={i.tipo} aria-label="Tipo">
                            {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.nome}</option>)}
                          </select>
                          <input className="rounded border border-transparent px-1 py-0.5 text-right tabular-nums hover:border-stone-200 max-sm:border-stone-200" name="quantidade" defaultValue={Number(i.quantidade).toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 4 })} aria-label="Quantidade" />
                          <input className="rounded border border-transparent px-1 py-0.5 hover:border-stone-200 max-sm:border-stone-200" name="unidade" defaultValue={i.unidade ?? ""} aria-label="Unidade" />
                          <input className="rounded border border-transparent px-1 py-0.5 text-right tabular-nums hover:border-stone-200 max-sm:border-stone-200" name="custo_unitario" defaultValue={Number(i.custo_unitario).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false })} aria-label="Custo unitário" />
                          <span className={`text-right tabular-nums ${i.preco_base ? "text-sky-700" : ""}`}>{reais(i.total)}{i.preco_base && <span className="ml-1 rounded bg-sky-100 px-1 text-[10px] font-semibold text-sky-700">base</span>}
                            {i.preco_cotacao_id && (() => {
                              const c = empreiteiro.find((x) => x.id === i.preco_cotacao_id);
                              const nome = c?.propostas.find((p) => p.id === c.escolhida)?.nome;
                              return <Link href={`/obras/${id}/empreiteiro/${i.preco_cotacao_id}`} className="ml-1 rounded bg-emerald-100 px-1 text-[10px] font-semibold text-emerald-800" title="Preço do empreiteiro escolhido na cotação">{nome ?? "empreiteiro"}</Link>;
                            })()}
                            {doQuantitativo.has(i.id) && <Link href={`/obras/${id}/quantitativo`} className="ml-1 rounded bg-violet-100 px-1 text-[10px] font-semibold text-violet-800" title="Quantidade vem do Quantitativo">qtd</Link>}</span>
                          <span className="flex justify-end gap-2 text-xs">
                            <button className="botao-mini">salvar</button>
                            <button formAction={excluirItem.bind(null, id)} className="botao-mini-perigo !px-2 !py-0.5" title="Excluir item">×</button>
                          </span>
                        </form>
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={7} className="p-0">
                      <form action={salvarItem.bind(null, id)} className="grid grid-cols-3 items-center gap-1 bg-stone-50 px-1 py-2 sm:grid-cols-[1fr_7rem_5rem_4rem_6.5rem_7rem_5.5rem] sm:px-2 sm:py-1">
                        <input type="hidden" name="etapa_id" value={e.id} />
                        <input className="campo col-span-3 py-1 sm:col-span-1" name="descricao" placeholder="Novo item: descrição (ex.: Cimento 50kg)" aria-label="Descrição do novo item" />
                        <select className="campo py-1 text-xs" name="tipo" defaultValue="material" aria-label="Tipo">
                          {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{nomeTipo(t.valor)}</option>)}
                        </select>
                        <input className="campo py-1 text-right" name="quantidade" placeholder="qtd" aria-label="Quantidade" />
                        <input className="campo py-1" name="unidade" placeholder="un" aria-label="Unidade" />
                        <input className="campo py-1 text-right" name="custo_unitario" placeholder="R$" aria-label="Custo unitário" />
                        <span />
                        <button className="botao py-1 text-xs">+ incluir item</button>
                      </form>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
      </OrdenarEtapas>
      <NovaEtapa obraId={id} />
      {admin && <CompletarEapBase obraId={id} />}
      {(etapas ?? []).length === 0 && <p className="cartao text-sm text-stone-600">Esta obra ainda não tem etapas. Crie a primeira acima ou importe a planilha de orçamento.</p>}
      </div>
    </div>
  );
}

const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

// Versão do orçamento para o papel/PDF: uma tabela só, com subtotal por etapa e total geral.
function ImpressaoOrcamento({ etapas, itens, total }: { etapas: { id: string; nome: string; valor: number }[]; itens: Item[]; total: number }) {
  return (
    <section className="cartao hidden print:block">
      <h2>Orçamento por etapa</h2>
      <table className="tabela text-xs">
        <thead>
          <tr>
            <th>Item</th>
            <th>Descrição</th>
            <th>Tipo</th>
            <th className="text-right">Quant.</th>
            <th>Und.</th>
            <th className="text-right">Custo unit.</th>
            <th className="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {etapas.map((e, n) => (
            <Fragment key={e.id}>
              <tr className="!bg-amber-50 font-bold">
                <td>{n + 1}</td>
                <td colSpan={5}>{e.nome}</td>
                <td className="text-right tabular-nums">{reais(e.valor)}</td>
              </tr>
              {itens
                .filter((i) => i.etapa_id === e.id)
                .map((i, k) => (
                  <tr key={i.id}>
                    <td className="text-stone-500">{n + 1}.{k + 1}</td>
                    <td>{i.descricao}</td>
                    <td>{nomeTipo(i.tipo)}</td>
                    <td className="text-right tabular-nums">{num(Number(i.quantidade))}</td>
                    <td>{i.unidade}</td>
                    <td className="text-right tabular-nums">{reais(i.custo_unitario)}</td>
                    <td className="text-right tabular-nums">{reais(i.total)}</td>
                  </tr>
                ))}
            </Fragment>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={6}>Total do orçamento</td>
            <td className="text-right tabular-nums">{reais(total)}</td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

// Cotações de mão de obra do empreiteiro da obra, com o total de cada empreiteiro e o que está no orçamento.
async function cotacoesEmpreiteiro(supabase: Awaited<ReturnType<typeof exigirEmpresa>>["supabase"], obraId: string) {
  const { data: cots } = await supabase
    .from("cotacoes")
    .select("id, numero, titulo, proposta_escolhida_id, cotacao_itens(id), cotacao_propostas(id, ordem, fornecedores(nome))")
    .eq("obra_id", obraId)
    .eq("tipo", "empreiteiro")
    .neq("status", "cancelada")
    .order("numero");
  if (!cots?.length) return [];
  const ids = cots.map((c) => c.id);
  const [{ data: totais }, { data: linhas }] = await Promise.all([
    supabase.from("v_proposta_total").select("proposta_id, total, itens_cotados").in("cotacao_id", ids),
    supabase.from("orcamento_itens").select("cotacao_id, preco_cotacao_id, total").or(`cotacao_id.in.(${ids.join(",")}),preco_cotacao_id.in.(${ids.join(",")})`),
  ]);
  return cots.map((c) => ({
    id: c.id as string,
    numero: c.numero as number,
    titulo: c.titulo as string,
    escolhida: c.proposta_escolhida_id as string | null,
    noOrcamento: (linhas ?? []).filter((l) => l.cotacao_id === c.id || l.preco_cotacao_id === c.id).reduce((s, l) => s + Number(l.total), 0),
    propostas: ((c.cotacao_propostas ?? []) as unknown as { id: string; ordem: number; fornecedores: { nome: string } | null }[])
      .sort((a, b) => a.ordem - b.ordem)
      .map((p) => {
        const t = totais?.find((x) => x.proposta_id === p.id);
        return { id: p.id, nome: p.fornecedores?.nome ?? "", total: Number(t?.total ?? 0), faltam: (c.cotacao_itens?.length ?? 0) - Number(t?.itens_cotados ?? 0) };
      }),
  }));
}
