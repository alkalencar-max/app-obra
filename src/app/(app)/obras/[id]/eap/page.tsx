import Link from "next/link";
import { reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import type { Subitem } from "@/lib/empreiteiro";
import { salvarItem } from "../orcamento/acoes";
import { CompletarEapBase } from "../orcamento/eap-base";
import { NomeEtapa } from "../orcamento/nome-etapa";
import { NovaEtapa } from "../orcamento/nova-etapa";

export const metadata = { title: "EAP" };

const TIPOS = [
  { valor: "material", nome: "Material" },
  { valor: "servico", nome: "Serviço" },
  { valor: "equipamento", nome: "Equipamento" },
];
const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

// EAP: a lista única de etapas e itens da obra. Cada item é digitado uma vez e usado no Quantitativo, no Empreiteiro,
// no Orçamento, nas Compras, na Medição e no Cronograma. Esta tela mostra onde cada item está sendo usado.
export default async function Eap({ params }: PageProps<"/obras/[id]/eap">) {
  const { id } = await params;
  const { supabase } = await exigirEmpresa();
  const [{ data: etapas }, { data: itens }, { data: qtds }, { data: cots }, { data: cotItens }, { data: contItens }, { data: crono }] = await Promise.all([
    supabase.from("etapas").select("id, nome, ordem, valor_orcado").eq("obra_id", id).order("ordem").order("nome"),
    supabase.from("orcamento_itens").select("id, etapa_id, descricao, tipo, quantidade, unidade, total, cotacao_id, preco_cotacao_id").eq("obra_id", id).order("ordem"),
    supabase.from("quantitativo_linhas").select("orcamento_item_id, quantidade").eq("obra_id", id).not("orcamento_item_id", "is", null),
    supabase.from("cotacoes").select("id, numero, tipo, abertura").eq("obra_id", id).neq("status", "cancelada"),
    supabase.from("cotacao_itens").select("orcamento_item_id, cotacoes!inner(id, numero, tipo, obra_id)").eq("cotacoes.obra_id", id).not("orcamento_item_id", "is", null),
    supabase.from("contrato_itens").select("orcamento_item_id, contratos!inner(id, numero, obra_id)").eq("contratos.obra_id", id).not("orcamento_item_id", "is", null),
    supabase.from("cronograma").select("etapa_id, percentual").eq("obra_id", id).gt("percentual", 0),
  ]);

  type Uso = { rotulo: string; href: string; cor: string };
  const usos = new Map<string, Uso[]>();
  const usar = (item: string | null | undefined, u: Uso) => {
    if (!item) return;
    const lista = usos.get(item) ?? [];
    if (!lista.some((x) => x.rotulo === u.rotulo)) lista.push(u);
    usos.set(item, lista);
  };
  const qtdPorItem = new Map<string, { n: number; soma: number }>();
  for (const q of qtds ?? []) {
    const a = qtdPorItem.get(q.orcamento_item_id) ?? { n: 0, soma: 0 };
    qtdPorItem.set(q.orcamento_item_id, { n: a.n + 1, soma: a.soma + Number(q.quantidade) });
  }
  for (const [item, q] of qtdPorItem) usar(item, { rotulo: `Quantitativo (${q.n} ${q.n > 1 ? "linhas" : "linha"})`, href: `/obras/${id}/quantitativo`, cor: "bg-violet-100 text-violet-800" });
  for (const c of cots ?? []) {
    if (c.tipo !== "empreiteiro") continue;
    for (const s of (c.abertura ?? []) as Subitem[]) usar(s.item, { rotulo: `Empreiteiro COT${c.numero}`, href: `/obras/${id}/empreiteiro/${c.id}`, cor: "bg-amber-100 text-amber-800" });
  }
  for (const ci of cotItens ?? []) {
    const c = ci.cotacoes as unknown as { id: string; numero: number; tipo: string };
    usar(ci.orcamento_item_id, c.tipo === "empreiteiro"
      ? { rotulo: `Empreiteiro COT${c.numero}`, href: `/obras/${id}/empreiteiro/${c.id}`, cor: "bg-amber-100 text-amber-800" }
      : { rotulo: `Compras COT${c.numero}`, href: `/obras/${id}/compras/${c.id}`, cor: "bg-sky-100 text-sky-800" });
  }
  for (const ci of contItens ?? []) {
    const c = ci.contratos as unknown as { id: string; numero: number };
    usar(ci.orcamento_item_id, { rotulo: `Medição contrato ${c.numero}`, href: `/obras/${id}/contratos/${c.id}`, cor: "bg-emerald-100 text-emerald-800" });
  }
  const mesesEtapa = new Map<string, number>();
  for (const c of crono ?? []) mesesEtapa.set(c.etapa_id, (mesesEtapa.get(c.etapa_id) ?? 0) + 1);

  const lista = itens ?? [];
  const total = (etapas ?? []).reduce((s, e) => s + Number(e.valor_orcado), 0);
  const ligados = lista.filter((i) => usos.has(i.id)).length;

  return (
    <div className="space-y-4">
      <section className="cartao space-y-2">
        <h2>EAP da obra: a lista única de itens</h2>
        <p className="text-sm text-stone-600">
          Cada item é digitado <strong>uma vez só</strong>, aqui ou no Orçamento. Depois ele é usado em todas as abas: o <strong>Quantitativo</strong> mede a quantidade,
          o <strong>Empreiteiro</strong> põe o preço (pela abertura do m²), o <strong>Orçamento</strong> soma, a <strong>Medição</strong> do contrato mede o mesmo item e o
          <strong> Cronograma</strong> distribui a etapa nos meses. As etiquetas de cada item mostram onde ele está sendo usado.
        </p>
        <p className="text-xs text-stone-500">{etapas?.length ?? 0} etapas · {lista.length} itens · {ligados} itens já ligados a outras abas · orçamento {reais(total)}</p>
      </section>
      <CompletarEapBase obraId={id} />

      {(etapas ?? []).map((e, n) => {
        const doEtapa = lista.filter((i) => i.etapa_id === e.id);
        const meses = mesesEtapa.get(e.id) ?? 0;
        return (
          <details key={e.id} className="cartao group" open={doEtapa.length > 0}>
            <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2">
              <span className="font-semibold"><span className="mr-1 inline-block text-stone-400 transition group-open:rotate-90">▸</span>{n + 1}. {e.nome}</span>
              <span className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                <span>{doEtapa.length} itens</span>
                <Link href={`/obras/${id}/cronograma`} className={`rounded px-1 font-semibold ${meses ? "bg-stone-100 text-stone-700" : "bg-red-50 text-red-700"}`}>{meses ? `cronograma: ${meses} ${meses > 1 ? "meses" : "mês"}` : "sem cronograma"}</Link>
                <span className="font-bold tabular-nums text-stone-900">{reais(e.valor_orcado)}</span>
              </span>
            </summary>
            <div className="mt-2"><NomeEtapa obraId={id} id={e.id} nome={e.nome} /></div>
            <ul className="mt-2 divide-y divide-stone-100 text-sm">
              {doEtapa.map((i, k) => {
                const u = usos.get(i.id) ?? [];
                const linhaMo = !!i.cotacao_id;
                return (
                  <li key={i.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 py-1.5">
                    <span className="w-10 shrink-0 text-xs tabular-nums text-stone-400">{n + 1}.{k + 1}</span>
                    <span className="min-w-48 flex-1">
                      {i.descricao}
                      {linhaMo && <span className="ml-1 rounded bg-amber-50 px-1 text-[10px] text-amber-700" title="Linha criada pelo rateio do empreiteiro (sem vínculo com a EAP)">linha do empreiteiro sem vínculo</span>}
                    </span>
                    <span className="flex flex-wrap gap-1">
                      {u.map((x) => <Link key={x.rotulo} href={x.href} className={`rounded px-1 text-[10px] font-semibold ${x.cor}`}>{x.rotulo}</Link>)}
                      {i.preco_cotacao_id && !u.some((x) => x.rotulo.startsWith("Empreiteiro")) && <Link href={`/obras/${id}/empreiteiro/${i.preco_cotacao_id}`} className="rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">Empreiteiro</Link>}
                    </span>
                    <span className="w-28 text-right text-xs tabular-nums text-stone-500">{num(Number(i.quantidade))} {i.unidade ?? ""}</span>
                    <span className="w-28 text-right tabular-nums">{reais(i.total)}</span>
                  </li>
                );
              })}
            </ul>
            <form action={salvarItem.bind(null, id)} className="mt-2 grid grid-cols-2 items-center gap-1 rounded bg-stone-50 p-2 sm:grid-cols-[1fr_8rem_5rem_7rem]">
              <input type="hidden" name="etapa_id" value={e.id} />
              <input className="campo col-span-2 py-1 sm:col-span-1" name="descricao" placeholder={`Novo item em ${e.nome}`} aria-label="Descrição do novo item" required />
              <select className="campo py-1 text-xs" name="tipo" defaultValue="material" aria-label="Tipo">
                {TIPOS.map((t) => <option key={t.valor} value={t.valor}>{t.nome}</option>)}
              </select>
              <input className="campo py-1" name="unidade" placeholder="un" aria-label="Unidade" />
              <button className="botao py-1 text-xs">+ incluir item</button>
            </form>
          </details>
        );
      })}
      <NovaEtapa obraId={id} />
      <p className="text-xs text-stone-500">Quantidade e preço de cada item: no <Link href={`/obras/${id}/quantitativo`} className="underline">Quantitativo</Link> e no <Link href={`/obras/${id}/orcamento`} className="underline">Orçamento</Link>.</p>
    </div>
  );
}
