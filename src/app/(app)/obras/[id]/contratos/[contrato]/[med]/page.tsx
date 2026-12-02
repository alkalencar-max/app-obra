import Link from "next/link";
import { notFound } from "next/navigation";
import { hojeBr } from "@/lib/campos";
import { dataBr } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { BotaoImprimir } from "../../../compras/[cot]/imprimir";
import { ASSINATURA } from "../../../compras/[cot]/pedido/folha";
import { excluirMedicao } from "../../acoes";
import { calcularMedicao } from "../../calculo";
import { Boletim } from "./boletim";
import { Pagamento } from "./pagamento";

// Nome do arquivo ao salvar em PDF: "BM13 - Empreiteiro".
export async function generateMetadata({ params }: PageProps<"/obras/[id]/contratos/[contrato]/[med]">) {
  const { contrato, med } = await params;
  const { supabase } = await exigirEmpresa();
  const [{ data: m }, { data: c }] = await Promise.all([
    supabase.from("contrato_medicoes").select("numero").eq("id", med).maybeSingle(),
    supabase.from("contratos").select("empreiteiro").eq("id", contrato).maybeSingle(),
  ]);
  return { title: m ? `BM${String(m.numero).padStart(2, "0")}${c?.empreiteiro ? ` - ${c.empreiteiro}` : ""}` : "Boletim de medição" };
}

export default async function MedicaoPagina({ params }: PageProps<"/obras/[id]/contratos/[contrato]/[med]">) {
  const { id, contrato: contratoId, med } = await params;
  const { supabase, empresaNome, empresaId } = await exigirEmpresa();

  const [r, { data: obra }, { data: apropriacoes }, { data: grupos }, { data: ultimoBm }, logos] = await Promise.all([
    calcularMedicao(supabase, contratoId, med),
    supabase.from("obras").select("nome, endereco").eq("id", id).single(),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
    supabase.from("grupos").select("id, nome").order("ordem").order("nome"),
    supabase.from("medicoes").select("numero").eq("obra_id", id).order("numero", { ascending: false }).limit(1).maybeSingle(),
    carregarLogos(supabase, empresaId, id),
  ]);
  if (!r) notFound();
  const { contrato, medicao } = r;
  const ultima = r.medicoes.at(-1)?.id === medicao.id;
  const travada = !!medicao.lancamento_id;
  const n = String(medicao.numero).padStart(2, "0");
  const empreiteiroGrupo = (grupos ?? []).find((g) => g.nome.includes("EMPREITEIRO"))?.id ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/obras/${id}/contratos/${contratoId}`} className="text-sm underline">← Contrato {String(contrato.numero).padStart(2, "0")}</Link>
        <span className="ml-auto" />
        <BotaoImprimir rotulo="Imprimir boletim / PDF" />
      </div>

      <CabecalhoLogos logos={logos} />
      <section className="cartao space-y-3">
        <div className="cartao-cab flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">Boletim de medição nº {n}</h2>
          <span className="text-sm">{medicao.periodo_inicio ? `${dataBr(medicao.periodo_inicio)} a ` : "até "}{dataBr(medicao.periodo_fim)}</span>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
          <div><dt className="inline text-stone-500">Contratante: </dt><dd className="inline font-medium">{empresaNome}</dd></div>
          <div><dt className="inline text-stone-500">Obra: </dt><dd className="inline font-medium">{obra?.nome}{obra?.endereco ? ` · ${obra.endereco}` : ""}</dd></div>
          <div><dt className="inline text-stone-500">Empreiteiro: </dt><dd className="inline font-medium">{contrato.empreiteiro}</dd></div>
          <div><dt className="inline text-stone-500">Contrato: </dt><dd className="inline font-medium">{String(contrato.numero).padStart(2, "0")} · {contrato.objeto}</dd></div>
        </dl>
        {travada && <p className="text-sm text-emerald-700 print:hidden">✓ Esta medição já foi lançada em A pagar, por isso não pode mais ser alterada.</p>}

        <Boletim
          obraId={id}
          contratoId={contratoId}
          medicaoId={medicao.id}
          linhas={r.linhas}
          retencaoPct={Number(contrato.retencao_pct)}
          impostoPct={Number(contrato.imposto_pct)}
          nfPct={Number(contrato.nf_pct ?? 100)}
          desconto={Number(medicao.desconto)}
          periodoInicio={medicao.periodo_inicio}
          periodoFim={medicao.periodo_fim}
          obs={medicao.obs}
          travada={travada}
        />
        {medicao.obs && <p className="hidden text-sm print:block">Obs.: {medicao.obs}</p>}

        <div className="hidden justify-center pt-14 text-center text-sm print:flex">
          <div className="w-72 border-t border-stone-500 pt-1">{ASSINATURA}</div>
        </div>
      </section>

      {!travada && (
        <Pagamento
          obraId={id}
          contratoId={contratoId}
          medicaoId={medicao.id}
          apropriacoes={apropriacoes ?? []}
          grupos={grupos ?? []}
          apropriacaoPadrao={contrato.apropriacao_id ?? ""}
          grupoPadrao={empreiteiroGrupo}
          bmPadrao={ultimoBm?.numero ?? 1}
          hoje={hojeBr()}
        />
      )}

      {ultima && !travada && (
        <form action={excluirMedicao.bind(null, id, contratoId, medicao.id)} className="print:hidden">
          <button className="text-sm text-stone-500 underline hover:text-red-600">Excluir esta medição</button>
        </form>
      )}
    </div>
  );
}
