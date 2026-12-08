import Link from "next/link";
import { dataBr, reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { criarOrcamentoEmpreiteiro } from "./acoes";
import { ImportarPlanilha } from "./importar";

type Linha = { id: string; numero: number; titulo: string; data: string; proposta_escolhida_id: string | null; contrato_id: string | null; cotacao_propostas: { id: string; fornecedores: { nome: string } | null }[] };

// Aba Empreiteiro: orçamentos de mão de obra para o empreiteiro preencher (estrutura até reboco e contrapiso).
export default async function Empreiteiro({ params }: PageProps<"/obras/[id]/empreiteiro">) {
  const { id } = await params;
  const { supabase } = await exigirEmpresa();
  const { data } = await supabase
    .from("cotacoes")
    .select("id, numero, titulo, data, proposta_escolhida_id, contrato_id, cotacao_propostas(id, fornecedores(nome))")
    .eq("obra_id", id)
    .eq("tipo", "empreiteiro")
    .neq("status", "cancelada")
    .order("numero", { ascending: false });
  const lista = (data ?? []) as unknown as Linha[];
  const ids = lista.flatMap((c) => c.cotacao_propostas.map((p) => p.id));
  const { data: totais } = ids.length ? await supabase.from("v_proposta_total").select("proposta_id, total, cotacao_id").in("proposta_id", ids) : { data: [] };

  return (
    <div className="space-y-4">
      <section className="cartao space-y-2">
        <h2>Orçamento do empreiteiro</h2>
        <p className="text-sm text-stone-600">
          Planilha de mão de obra para o empreiteiro preencher (estrutura até reboco e contrapiso). Ela vira o mapa de cotação entre os empreiteiros, aparece também em Compras, e daqui você escolhe o empreiteiro para o Orçamento (já repartido por etapa), gera o contrato de medição e monta o cronograma físico-financeiro.
        </p>
        {lista.length === 0 && <p className="text-sm text-stone-500">Nenhum orçamento de empreiteiro nesta obra ainda.</p>}
        {lista.length > 0 && (
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Data</th>
                <th>Descrição</th>
                <th>Empreiteiros</th>
                <th className="text-right">Menor total</th>
                <th>Escolhido</th>
                <th className="print:hidden"></th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => {
                const t = (totais ?? []).filter((x) => x.cotacao_id === c.id && Number(x.total) > 0).map((x) => Number(x.total));
                const escolhido = c.cotacao_propostas.find((p) => p.id === c.proposta_escolhida_id);
                return (
                  <tr key={c.id}>
                    <td className="font-medium">
                      <Link href={`/obras/${id}/empreiteiro/${c.id}`} className="underline decoration-stone-300 hover:decoration-amber-500">COT{c.numero}</Link>
                    </td>
                    <td data-label="Data">{dataBr(c.data)}</td>
                    <td data-label="Descrição">
                      <Link href={`/obras/${id}/empreiteiro/${c.id}`}>{c.titulo}</Link>
                    </td>
                    <td data-label="Empreiteiros">{c.cotacao_propostas.map((p) => p.fornecedores?.nome).join(", ") || "—"}</td>
                    <td data-label="Menor total" className="text-right tabular-nums">{t.length ? reais(Math.min(...t)) : "—"}</td>
                    <td data-label="Escolhido">
                      {escolhido?.fornecedores?.nome ?? <span className="text-xs text-stone-500">não escolhido</span>}
                      {c.contrato_id && <span className="ml-1 rounded bg-sky-100 px-2 py-0.5 text-xs text-sky-800">com contrato</span>}
                    </td>
                    <td className="whitespace-nowrap print:hidden">
                      <Link href={`/obras/${id}/empreiteiro/${c.id}/cronograma`} className="botao-mini-neutro">Cronograma do empreiteiro</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <form action={criarOrcamentoEmpreiteiro.bind(null, id)} className="cartao flex flex-wrap items-end gap-2 print:hidden">
        <div className="min-w-64 flex-1">
          <label className="rotulo" htmlFor="titulo">Novo orçamento do empreiteiro pelo modelo</label>
          <input className="campo uppercase" id="titulo" name="titulo" defaultValue="MÃO DE OBRA EMPREITEIRO - ESTRUTURA ATÉ REBOCO E CONTRAPISO" />
        </div>
        <button className="botao">+ Criar pelo modelo</button>
        <p className="w-full text-xs text-stone-500">Cria os 13 itens da planilha base (área construída, piscina, contenções, cobertura, muros...) com quantidade 1 para você ajustar, o escopo incluso e não incluso, e o rateio de cada item pelas etapas.</p>
      </form>
      <ImportarPlanilha obraId={id} cotacaoId={null} aberto={lista.length === 0} />
    </div>
  );
}
