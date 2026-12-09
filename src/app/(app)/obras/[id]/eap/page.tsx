import Link from "next/link";
import { porcento, reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { excluirEtapa } from "../orcamento/acoes";
import { CompletarEapBase } from "../orcamento/eap-base";
import { NomeEtapa } from "../orcamento/nome-etapa";
import { NovaEtapa } from "../orcamento/nova-etapa";
import { OrdenarEtapas } from "../orcamento/ordenar-etapas";

export const metadata = { title: "EAP" };

// EAP: só a estrutura da obra (as etapas). É o único lugar onde as etapas são criadas, renomeadas, ordenadas e excluídas.
// Os itens (subitens) de cada etapa ficam no Orçamento.
export default async function Eap({ params }: PageProps<"/obras/[id]/eap">) {
  const { id } = await params;
  const { supabase, admin } = await exigirEmpresa();
  const [{ data: etapas }, { data: itens }, { data: crono }] = await Promise.all([
    supabase.from("etapas").select("id, nome, ordem, valor_orcado").eq("obra_id", id).order("ordem").order("nome"),
    supabase.from("orcamento_itens").select("etapa_id").eq("obra_id", id),
    supabase.from("cronograma").select("etapa_id").eq("obra_id", id).gt("percentual", 0),
  ]);
  const lista = etapas ?? [];
  const total = lista.reduce((s, e) => s + Number(e.valor_orcado), 0);
  const nItens = new Map<string, number>();
  for (const i of itens ?? []) nItens.set(i.etapa_id, (nItens.get(i.etapa_id) ?? 0) + 1);
  const nMeses = new Map<string, number>();
  for (const c of crono ?? []) nMeses.set(c.etapa_id, (nMeses.get(c.etapa_id) ?? 0) + 1);

  return (
    <div className="space-y-4">
      <section className="cartao space-y-1">
        <h2>EAP da obra</h2>
        <p className="text-sm text-stone-600">
          A estrutura da obra: as etapas, na ordem de execução. As etapas só são criadas, renomeadas, ordenadas e excluídas aqui. Os itens de cada etapa ficam no{" "}
          <Link href={`/obras/${id}/orcamento`} className="font-semibold underline">Orçamento</Link>, e todas as outras abas (cotações, lançamentos, medições, cronograma) usam estas mesmas etapas.
        </p>
        <p className="text-xs text-stone-500">{lista.length} etapas · orçamento {reais(total)}</p>
      </section>

      <OrdenarEtapas key={lista.map((e) => e.id).join()} obraId={id} ids={lista.map((e) => e.id as string)} nomes={lista.map((e) => e.nome as string)}>
        {lista.map((e, n) => {
          const itensEtapa = nItens.get(e.id) ?? 0;
          const meses = nMeses.get(e.id) ?? 0;
          return (
            <div key={e.id} id={`etapa-${e.id}`} className="cartao space-y-2 scroll-mt-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-semibold">{n + 1}. {e.nome}</span>
                <span className="flex flex-wrap items-center gap-3 text-xs text-stone-500">
                  <Link href={`/obras/${id}/orcamento#etapa-${e.id}`} className="underline decoration-stone-300">{itensEtapa} {itensEtapa === 1 ? "item" : "itens"} no orçamento</Link>
                  <span className={meses ? "" : "text-red-700"}>{meses ? `${meses} ${meses > 1 ? "meses" : "mês"} no cronograma` : "sem cronograma"}</span>
                  <span className="font-bold tabular-nums text-stone-900">{reais(e.valor_orcado)}</span>
                  <span>{total ? porcento(Number(e.valor_orcado) / total) : ""}</span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <NomeEtapa obraId={id} id={e.id} nome={e.nome} />
                {itensEtapa === 0 && (
                  <form action={excluirEtapa.bind(null, id)}>
                    <input type="hidden" name="id" value={e.id} />
                    <button className="botao-mini-perigo" title="Só etapa sem itens e sem lançamentos">Excluir etapa</button>
                  </form>
                )}
              </div>
            </div>
          );
        })}
      </OrdenarEtapas>
      <NovaEtapa obraId={id} />
      {admin && <CompletarEapBase obraId={id} />}
    </div>
  );
}
