import Link from "next/link";
import { notFound } from "next/navigation";
import { hojeBr } from "@/lib/campos";
import { dataBr } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { FaixaAprovacao } from "@/components/aprovacao";
import { BotaoImprimir } from "../../../compras/[cot]/imprimir";
import { Assinatura } from "../../../compras/[cot]/pedido/folha";
import { estornarMedicao, excluirMedicao } from "../../acoes";
import { calcularMedicao } from "../../calculo";
import { Boletim } from "./boletim";
import { Pagamento } from "./pagamento";
import { partesDaMedicao } from "../../rateio";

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
  const { supabase, empresaNome, empresaId, admin } = await exigirEmpresa();

  const [r, { data: obra }, { data: apropriacoes }, { data: grupos }, logos, { data: aprov }] = await Promise.all([
    calcularMedicao(supabase, contratoId, med),
    supabase.from("obras").select("nome, endereco").eq("id", id).single(),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
    supabase.from("grupos").select("id, nome").order("ordem").order("nome"),
    carregarLogos(supabase, empresaId, id),
    // "*": se o banco ainda não tiver a aprovação, aprovado_em fica undefined e tudo sai assinado como antes.
    supabase.from("contrato_medicoes").select("*").eq("id", med).maybeSingle(),
  ]);
  if (!r) notFound();
  const aprovadoEm = (aprov as { aprovado_em?: string | null } | null)?.aprovado_em;
  const aprovado = aprovadoEm !== null;
  const jaNoFinanceiro = (aprov as { ja_no_financeiro?: boolean } | null)?.ja_no_financeiro === true;
  const { contrato, medicao } = r;
  const partes = await partesDaMedicao(supabase, id, r.linhas);
  const nomeAprop = new Map((apropriacoes ?? []).map((a) => [a.id as string, a.nome as string]));
  const ultima = r.medicoes.at(-1)?.id === medicao.id;
  const travada = !!medicao.lancamento_id;
  const n = String(medicao.numero).padStart(2, "0");
  const empreiteiroGrupo = (grupos ?? []).find((g) => g.nome.includes("EMPREITEIRO"))?.id ?? "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/obras/${id}/contratos/${contratoId}`} className="botao-mini-neutro">← Contrato {String(contrato.numero).padStart(2, "0")}</Link>
        <span className="ml-auto" />
        <Link href={`/obras/${id}/contratos/${contratoId}/relatorio`} className="botao-secundario">📄 Relatório do contrato</Link>
        <BotaoImprimir rotulo="Imprimir boletim / PDF" />
      </div>

      <FaixaAprovacao tabela="contrato_medicoes" id={medicao.id} obraId={id} aprovadoEm={aprovadoEm} admin={admin} />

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

        <Assinatura aprovado={aprovado} assinatura={logos.assinatura} className="hidden print:flex" />
      </section>

      {!travada && !aprovado && !admin && (
        <p className="cartao text-sm text-stone-600 print:hidden">O lançamento em A pagar fica liberado depois que o administrador aprovar esta medição.</p>
      )}
      {jaNoFinanceiro && !travada && <p className="cartao text-sm text-stone-600 print:hidden">Marcada como já lançada no financeiro (por fora deste boletim).</p>}
      {!travada && !jaNoFinanceiro && (aprovado || admin) && (
        <Pagamento
          obraId={id}
          contratoId={contratoId}
          medicaoId={medicao.id}
          apropriacoes={apropriacoes ?? []}
          apropriacaoPadrao={contrato.apropriacao_id ?? ""}
          grupoPadrao={empreiteiroGrupo}
          hoje={hojeBr()}
          precisaApropriacao={partes.length === 0 || partes.some((p) => !p.apropriacaoId)}
          apropriacoesDosItens={partes.filter((p) => p.apropriacaoId).map((p) => nomeAprop.get(p.apropriacaoId!) ?? "?")}
        />
      )}

      {admin && (travada || jaNoFinanceiro) && (
        <form action={estornarMedicao.bind(null, id, contratoId, medicao.id)} className="flex flex-wrap items-center gap-3 print:hidden">
          <button className="botao-mini-perigo" title="Só o administrador">Estornar medição</button>
          <span className="text-xs text-stone-500">
            {travada
              ? "Tira o lançamento de A pagar (se ainda não foi pago), libera a medição para editar e volta a aguardar aprovação."
              : "Estava marcada como \"já está no financeiro\": volta a aguardar aprovação e, depois de aprovada, aparece de novo em A pagar para confirmar."}
          </span>
        </form>
      )}

      {ultima && !travada && (
        <form action={excluirMedicao.bind(null, id, contratoId, medicao.id)} className="print:hidden">
          <button className="botao-mini-perigo">Excluir esta medição</button>
        </form>
      )}
    </div>
  );
}
