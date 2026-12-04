import Link from "next/link";
import { porcento, reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { BarraInline } from "../graficos";
import { resumoContrato, type ItemContrato, type Medicao } from "./calculo";
import { ImportarContrato } from "./importar-contrato";
import { NovoContrato } from "./novo-contrato";
import { carregarOrcamento } from "./orcamento";

export default async function Contratos({ params, searchParams }: PageProps<"/obras/[id]/contratos">) {
  const { id } = await params;
  const { novo } = await searchParams;
  const { supabase } = await exigirEmpresa();

  const [orcamento, { data: contratos }, { data: itens }, { data: medicoes }, { data: quantidades }, { data: apropriacoes }, { data: fornecedores }] = await Promise.all([
    carregarOrcamento(supabase, id),
    supabase.from("contratos").select("id, numero, empreiteiro, objeto, retencao_pct, imposto_pct, nf_pct, status").eq("obra_id", id).order("numero"),
    supabase.from("contrato_itens").select("id, contrato_id, ordem, descricao, unidade, quantidade, preco_unitario, total, contratos!inner(obra_id)").eq("contratos.obra_id", id),
    supabase.from("contrato_medicoes").select("id, contrato_id, numero, periodo_inicio, periodo_fim, obs, desconto, lancamento_id, contratos!inner(obra_id)").eq("contratos.obra_id", id).order("numero"),
    supabase.from("contrato_medicao_itens").select("medicao_id, item_id, quantidade, contrato_medicoes!inner(contratos!inner(obra_id))").eq("contrato_medicoes.contratos.obra_id", id),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
    supabase.from("fornecedores").select("nome").order("nome"),
  ]);

  const lista = (contratos ?? []).map((c) => {
    const its = (itens ?? []).filter((i) => i.contrato_id === c.id) as unknown as ItemContrato[];
    const meds = (medicoes ?? []).filter((m) => m.contrato_id === c.id) as unknown as Medicao[];
    const ids = new Set(meds.map((m) => m.id));
    const qs = (quantidades ?? []).filter((q) => ids.has(q.medicao_id)) as { medicao_id: string; item_id: string; quantidade: number }[];
    return { ...c, nMedicoes: meds.length, ...resumoContrato(c, its, meds, qs) };
  });
  const ativos = lista.filter((c) => c.status !== "encerrado");
  const soma = (k: "total" | "medido" | "saldo" | "retencao" | "imposto" | "liquido") => lista.reduce((s, c) => s + c[k], 0);
  const total = soma("total");
  const abrirForm = novo !== undefined || lista.length === 0;
  const empreiteiros = (fornecedores ?? []).map((f) => f.nome);

  return (
    <div className="space-y-6">
      <p className="text-sm text-stone-600">
        Contratos com empreiteiros e os boletins de medição de cada um (executado no período, acumulado, saldo, retenções e líquido).
        É separado da medição de custo da obra (BM01, BM02…), que continua nos Lançamentos.
      </p>

      {lista.length > 0 && (
        <section className="cartao space-y-3">
          <h2>Painel das medições</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Cartao rotulo="Total contratado" valor={reais(total)} tom="border-l-stone-400" />
            <Cartao rotulo="Total medido (bruto)" valor={`${reais(soma("medido"))} · ${porcento(total ? soma("medido") / total : 0)}`} tom="border-l-[#12283f]" />
            <Cartao rotulo="Saldo a medir" valor={reais(soma("saldo"))} tom="border-l-[#c9a96e]" />
            <Cartao rotulo="Líquido das medições" valor={reais(soma("liquido"))} tom="kpi-forte" />
            <Cartao rotulo="Retenção técnica acumulada" valor={reais(soma("retencao"))} tom="border-l-[#86693a]" />
            <Cartao rotulo="Impostos retidos" valor={reais(soma("imposto"))} tom="border-l-[#86693a]" />
            <Cartao rotulo="Contratos ativos" valor={String(ativos.length)} tom="border-l-stone-400" />
            <Cartao rotulo="Medições feitas" valor={String(lista.reduce((s, c) => s + c.nMedicoes, 0))} tom="border-l-stone-400" />
          </div>
        </section>
      )}

      <ImportarContrato obraId={id} apropriacoes={apropriacoes ?? []} empreiteiros={empreiteiros} />
      {abrirForm ? (
        <NovoContrato obraId={id} apropriacoes={apropriacoes ?? []} empreiteiros={empreiteiros} orcamento={orcamento} />
      ) : (
        <Link href={`/obras/${id}/contratos?novo`} className="botao-secundario">+ Novo contrato (digitar à mão)</Link>
      )}

      {lista.length > 0 && (
        <section className="cartao overflow-x-auto">
          <h2>Contratos</h2>
          <table className="tabela tabela-cartoes min-w-[820px]">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Empreiteiro</th>
                <th>Objeto</th>
                <th className="text-right">Contratado</th>
                <th className="text-right">Medido</th>
                <th className="w-28">Executado</th>
                <th className="text-right">Saldo</th>
                <th className="text-right">Líquido</th>
                <th>Medições</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id} className={c.status === "encerrado" ? "text-stone-400" : ""}>
                  <td data-label="Nº">{String(c.numero).padStart(2, "0")}</td>
                  <td><Link href={`/obras/${id}/contratos/${c.id}`} className="font-medium underline">{c.empreiteiro}</Link></td>
                  <td data-label="Objeto">{c.objeto}{c.status === "encerrado" && " (encerrado)"}</td>
                  <td data-label="Contratado" className="text-right tabular-nums">{reais(c.total)}</td>
                  <td data-label="Medido" className="text-right tabular-nums">{reais(c.medido)}</td>
                  <td data-label="Executado" className="text-xs tabular-nums">{porcento(c.pct)}<BarraInline valor={c.pct} max={1} /></td>
                  <td data-label="Saldo" className="text-right tabular-nums">{reais(c.saldo)}</td>
                  <td data-label="Líquido" className="text-right tabular-nums">{reais(c.liquido)}</td>
                  <td data-label="Medições">{c.nMedicoes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function Cartao({ rotulo, valor, tom }: { rotulo: string; valor: string; tom: string }) {
  return (
    <div className={`kpi ${tom}`}>
      <p>{rotulo}</p>
      <p>{valor}</p>
    </div>
  );
}
