import Link from "next/link";
import { notFound } from "next/navigation";
import { hojeBr } from "@/lib/campos";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { Assinatura } from "../../../compras/[cot]/pedido/folha";
import { GradeCronograma } from "../../../cronograma/grade";
import { salvarCronogramaEmpreiteiro } from "../../acoes";
import { linhasExecucao, type Subitem } from "@/lib/empreiteiro";

const somaMes = (mes: string, n: number) => {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 10);
};

// Cronograma físico-financeiro do empreiteiro: % de cada item da planilha em cada mês, no preço do empreiteiro escolhido.
export default async function CronogramaEmpreiteiro({ params }: PageProps<"/obras/[id]/empreiteiro/[cot]/cronograma">) {
  const { id, cot } = await params;
  const { supabase, empresaId } = await exigirEmpresa();
  const { data: cotacao } = await supabase.from("cotacoes").select("numero, titulo, inicio, proposta_escolhida_id, abertura, obras(nome, endereco, inicio_planejado)").eq("id", cot).eq("obra_id", id).maybeSingle();
  if (!cotacao) notFound();
  const [{ data: itens }, { data: props }, { data: precos }, logos] = await Promise.all([
    supabase.from("cotacao_itens").select("id, descricao, unidade, quantidade, previsto, na_abertura, rateio").eq("cotacao_id", cot).order("ordem"),
    supabase.from("cotacao_propostas").select("id, fornecedores(nome)").eq("cotacao_id", cot).order("ordem"),
    supabase.from("cotacao_precos").select("proposta_id, item_id, valor_unitario").eq("cotacao_id", cot),
    carregarLogos(supabase, empresaId, id),
  ]);

  // Preço: o do empreiteiro escolhido; sem escolha, o da proposta de menor total completo.
  const totalDe = (pid: string) => (itens ?? []).reduce((s, i) => s + Number(precos?.find((p) => p.proposta_id === pid && p.item_id === i.id)?.valor_unitario ?? NaN) * Number(i.quantidade), 0);
  const completas = (props ?? []).filter((p) => Number.isFinite(totalDe(p.id)));
  const base = cotacao.proposta_escolhida_id ?? completas.sort((a, b) => totalDe(a.id) - totalDe(b.id))[0]?.id ?? null;
  const nomeBase = (props ?? []).find((p) => p.id === base)?.fornecedores as unknown as { nome: string } | null;
  const obra = cotacao.obras as unknown as { nome: string; endereco: string | null; inicio_planejado: string | null } | null;

  // Linhas: os subitens da abertura do m² (no lugar da área construída) e os demais itens.
  const precoBase = (iid: string) => {
    const v = precos?.find((p) => p.proposta_id === base && p.item_id === iid)?.valor_unitario;
    return v == null ? undefined : Number(v);
  };
  const execucao = linhasExecucao((itens ?? []).map((i) => ({ ...i, quantidade: Number(i.quantidade) })), precoBase, (cotacao.abertura ?? []) as Subitem[]);
  const nMeses = Math.max(1, ...execucao.map((l) => l.previsto?.length ?? 0));
  const inicio = (cotacao.inicio ?? obra?.inicio_planejado ?? hojeBr()).slice(0, 7) + "-01";
  const meses = Array.from({ length: execucao.some((l) => l.previsto?.length) ? Math.max(nMeses, 8) : 11 }, (_, k) => somaMes(inicio, k));
  const valores: Record<string, number> = {};
  for (const l of execucao) (l.previsto ?? []).forEach((f, k) => f && (valores[`${l.chave}|${meses[k]}`] = Number(f)));
  const linhas = execucao.map((l) => ({ id: l.chave, nome: l.descricao, orcado: base ? Math.round(l.preco * l.quantidade * 100) / 100 : 0 }));

  return (
    <div className="space-y-3 print:space-y-2">
      <style>{"@media print { @page { size: A4 landscape; margin: 8mm; } }"}</style>
      <CabecalhoLogos logos={logos} titulo="Cronograma físico-financeiro · empreiteiro" />
      <div className="flex flex-wrap items-center gap-2 text-sm print:hidden">
        <Link href={`/obras/${id}/empreiteiro/${cot}`} className="botao-secundario">← Voltar para COT{cotacao.numero}</Link>
        <span className="text-stone-600">
          {cotacao.titulo} · valores de <b>{nomeBase?.nome ?? "—"}</b>
          {!cotacao.proposta_escolhida_id && nomeBase ? " (menor preço; escolha o empreiteiro para fixar)" : ""}
        </span>
      </div>
      <GradeCronograma
        obraId={id}
        obra={[obra?.nome, obra?.endereco, nomeBase?.nome && `Empreiteiro: ${nomeBase.nome}`].filter(Boolean).join(" · ")}
        etapas={linhas}
        meses={meses}
        valores={valores}
        salvar={salvarCronogramaEmpreiteiro.bind(null, id, cot)}
        nomes={{ linha: "Item", plural: "itens" }}
        nota="Digite o % de cada linha do empreiteiro em cada mês (os subitens da abertura do m² e os demais itens). Cada item deve fechar 100%. O mês 1 é o mês de início escolhido acima. Ao salvar, o contrato de medição gerado desta cotação recebe o mesmo previsto (medição 1 = mês 1) e mostra o previsto x medido."
      />
      <Assinatura assinatura={logos.assinatura} className="hidden print:flex print:!pt-8" />
    </div>
  );
}
