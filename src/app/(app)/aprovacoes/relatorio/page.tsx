import Link from "next/link";
import { propostaEscolhida } from "@/lib/melhor-proposta";
import { dataBr, reais } from "@/lib/formato";
import { hojeBr } from "@/lib/campos";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirAcessoAprovacoes } from "@/lib/sessao";
import { BotaoImprimir } from "@/app/(app)/obras/[id]/compras/[cot]/imprimir";
import type { ItemMapa, PropostaMapa } from "@/app/(app)/obras/[id]/compras/[cot]/mapa";
import { Assinatura } from "@/app/(app)/obras/[id]/compras/[cot]/pedido/folha";

export async function generateMetadata({ searchParams }: PageProps<"/aprovacoes/relatorio">) {
  const { obra } = await searchParams;
  const { supabase } = await exigirAcessoAprovacoes();
  const { data: o } = typeof obra === "string" ? await supabase.from("obras").select("nome").eq("id", obra).maybeSingle() : { data: null };
  return { title: o ? `Cotações para aprovação - ${o.nome}` : "Cotações para aprovação" };
}

type Um<T> = T | T[] | null;
const um = <T,>(v: Um<T>): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
const centavos = (v: number) => Math.round(v * 100) / 100;

// Relatório para o proprietário aprovar: resumo das cotações escolhidas (fornecedor indicado, condição,
// prazo e valores, com o total geral). Os mapas de cada cotação são enviados à parte.
export default async function RelatorioCotacoes({ searchParams }: PageProps<"/aprovacoes/relatorio">) {
  const { obra: obraParam, c } = await searchParams;
  const obraId = typeof obraParam === "string" ? obraParam : "";
  const ids = (Array.isArray(c) ? c : c ? [c] : []).filter(Boolean);
  const { supabase, empresaId, empresaNome, admin } = await exigirAcessoAprovacoes();

  const voltar = <Link href={`/aprovacoes${obraId ? `?obra=${obraId}` : ""}#relatorio`} className="botao-secundario">← Voltar para Aprovações</Link>;
  if (!obraId || ids.length === 0) {
    return (
      <div className="space-y-4">
        {voltar}
        <p className="cartao text-sm text-stone-600">Escolha a obra e marque pelo menos uma cotação para gerar o relatório.</p>
      </div>
    );
  }

  const [{ data: obra }, { data: cots }, { data: itens }, { data: props }, { data: precos }, logos] = await Promise.all([
    supabase.from("obras").select("nome, cliente, endereco").eq("id", obraId).maybeSingle(),
    supabase
      .from("cotacoes")
      .select("*, apropriacoes(nome, etapas(nome)), pedidos(id, status, proposta_id)")
      .eq("obra_id", obraId)
      .in("id", ids)
      .order("numero"),
    supabase.from("cotacao_itens").select("*").in("cotacao_id", ids).order("ordem"),
    supabase.from("cotacao_propostas").select("*, fornecedores(nome)").in("cotacao_id", ids).order("ordem"),
    supabase.from("cotacao_precos").select("*").in("cotacao_id", ids),
    carregarLogos(supabase, empresaId, obraId),
  ]);

  const cotacoes = (cots ?? []).map((cot) => {
    const empreiteiro = (cot as { tipo?: string }).tipo === "empreiteiro";
    const lista: ItemMapa[] = (itens ?? [])
      .filter((i) => i.cotacao_id === cot.id)
      .map((i) => ({
        id: i.id as string,
        descricao: i.descricao as string,
        quantidade: Number(i.quantidade),
        unidade: i.unidade as string | null,
        tipo: ((i as { tipo?: string }).tipo ?? "material") as string,
        ...(empreiteiro ? { construido: !!(i as { construido?: boolean }).construido, coeficiente: (i as { coeficiente?: number | null }).coeficiente ?? null } : {}),
      }));
    const propostas: PropostaMapa[] = (props ?? [])
      .filter((p) => p.cotacao_id === cot.id)
      .map((p) => ({
        id: p.id,
        fornecedor: (p.fornecedores as unknown as { nome: string } | null)?.nome ?? "",
        frete: Number(p.frete),
        descontoInicial: Number((p as { desconto_inicial?: number }).desconto_inicial ?? 0),
        desconto: Number(p.desconto),
        condicao: p.condicao_pagamento,
        prazo: p.prazo_entrega,
        obs: p.obs,
        precos: Object.fromEntries((precos ?? []).filter((x) => x.proposta_id === p.id).map((x) => [x.item_id, Number(x.valor_unitario)])),
      }));
    // Mesmas contas do mapa: soma dos itens + frete - desconto inicial = valor normal; menos o desconto = à vista/PIX.
    const totais = propostas.map((p) => {
      let soma = 0;
      let cotados = 0;
      for (const i of lista) {
        const u = p.precos[i.id];
        if (u != null) { soma += centavos(u * i.quantidade); cotados++; }
      }
      const subtotal = centavos(soma + p.frete - p.descontoInicial);
      return { soma, subtotal, total: centavos(subtotal - p.desconto), completo: cotados === lista.length };
    });
    const pedido = um(cot.pedidos as unknown as Um<{ id: string; status: string; proposta_id: string }>);
    // Indicado: o do pedido; no empreiteiro, o escolhido; na cotação de material, o marcado à mão no mapa
    // ou, sem marcação, o de menor preço à vista entre os que cotaram todos os itens (mesma regra do mapa).
    const salva = (cot as { proposta_escolhida_id?: string | null }).proposta_escolhida_id ?? null;
    const escolhida =
      pedido && pedido.status !== "cancelado"
        ? pedido.proposta_id
        : empreiteiro
          ? salva
          : propostaEscolhida(propostas.map((p, k) => ({ id: p.id, total: totais[k].soma > 0 ? totais[k].total : 0, completo: totais[k].completo })), salva).id;
    const n = escolhida ? propostas.findIndex((p) => p.id === escolhida) : -1;
    const apr = cot.apropriacoes as unknown as { nome: string; etapas: { nome: string } | null } | null;
    return {
      cot,
      empreiteiro,
      vencedor: n >= 0 ? { proposta: propostas[n], ...totais[n] } : null,
      cotados: totais.filter((t) => t.soma > 0).length,
      etapa: apr?.etapas?.nome ?? apr?.nome ?? null,
    };
  });

  const totalNormal = cotacoes.reduce((s, x) => s + (x.vencedor?.subtotal ?? 0), 0);
  const totalVista = cotacoes.reduce((s, x) => s + (x.vencedor?.total ?? 0), 0);
  const semVencedor = cotacoes.filter((x) => !x.vencedor).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        {voltar}
        <BotaoImprimir rotulo="Gerar PDF / Imprimir" />
      </div>

      <section className="cartao space-y-3 print:break-inside-avoid">
        <CabecalhoLogos logos={logos} titulo="Cotações para aprovação" />
        <div className="cartao-cab flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-lg font-bold">Resumo das cotações para aprovação</h1>
          <span className="text-sm">{dataBr(hojeBr())}</span>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
          <div><dt className="inline text-stone-500">Empresa: </dt><dd className="inline font-medium">{empresaNome}</dd></div>
          <div><dt className="inline text-stone-500">Obra: </dt><dd className="inline font-medium">{obra?.nome}</dd></div>
          {obra?.cliente && <div><dt className="inline text-stone-500">Proprietário: </dt><dd className="inline font-medium">{obra.cliente}</dd></div>}
          {obra?.endereco && <div><dt className="inline text-stone-500">Endereço: </dt><dd className="inline font-medium">{obra.endereco}</dd></div>}
        </dl>
        <p className="text-sm text-stone-600">
          Para cada cotação, o fornecedor indicado é o de menor preço à vista entre os que cotaram todos os itens, ou o escolhido no mapa.
        </p>
        <div className="overflow-x-auto">
          <table className="tabela tabela-cartoes min-w-[720px] print:min-w-0 print:text-[10px] print:[&_td]:px-1 print:[&_td]:py-0.5 print:[&_th]:px-1 print:[&_th]:text-[8px]">
            <thead>
              <tr>
                <th>Cotação</th>
                <th>Etapa</th>
                <th className="text-center">Fornec. consultados</th>
                <th>Fornecedor indicado</th>
                <th>Condição de pagamento</th>
                <th>Prazo de entrega</th>
                <th className="text-right">Valor normal</th>
                <th className="text-right">À vista / PIX</th>
              </tr>
            </thead>
            <tbody>
              {cotacoes.map((x) => (
                <tr key={x.cot.id}>
                  <td className="font-medium">COT{x.cot.numero} - {x.cot.titulo}</td>
                  <td data-label="Etapa">{x.etapa ?? "—"}</td>
                  <td data-label="Consultados" className="text-center tabular-nums">{x.cotados}</td>
                  <td data-label="Indicado" className="font-semibold text-emerald-800">{x.vencedor?.proposta.fornecedor ?? <span className="font-normal text-red-700">sem orçamento completo</span>}</td>
                  <td data-label="Condição" className="uppercase">{x.vencedor?.proposta.condicao || "—"}</td>
                  <td data-label={x.empreiteiro ? "Prazo de execução" : "Prazo"} className="uppercase">{x.vencedor?.proposta.prazo || "—"}</td>
                  <td data-label="Valor normal" className="text-right tabular-nums">{x.vencedor ? reais(x.vencedor.subtotal) : "—"}</td>
                  <td data-label="À vista / PIX" className="text-right font-semibold tabular-nums">{x.vencedor ? reais(x.vencedor.total) : "—"}</td>
                </tr>
              ))}
              <tr className="!bg-stone-300 text-base font-bold text-stone-900 print:text-[11px]">
                <td colSpan={6}>Total geral ({cotacoes.length} {cotacoes.length === 1 ? "cotação" : "cotações"})</td>
                <td data-label="Valor normal" className="text-right tabular-nums">{reais(totalNormal)}</td>
                <td data-label="À vista / PIX" className="text-right tabular-nums">{reais(totalVista)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {totalNormal > totalVista && (
          <p className="text-sm">Economia pagando à vista / PIX: <strong className="text-emerald-800">{reais(totalNormal - totalVista)}</strong></p>
        )}
        {semVencedor > 0 && <p className="text-sm text-red-700">{semVencedor === 1 ? "1 cotação ainda não tem" : `${semVencedor} cotações ainda não têm`} orçamento completo e fica{semVencedor === 1 ? "" : "m"} fora do total.</p>}
        <div className="grid gap-6 pt-2 sm:grid-cols-2 print:grid-cols-2">
          {/* Gerado por colaborador: sai com o nome do engenheiro, sem a imagem da assinatura. */}
          <Assinatura aprovado assinatura={admin ? logos.assinatura : { img: null, nome: logos.assinatura.nome }} />
          <div className="flex justify-center pt-14 text-center text-sm">
            <div className="w-72 border-t border-stone-500 pt-1">
              De acordo do proprietário{logos.cliente.nome ? `: ${logos.cliente.nome}` : ""}
              <span className="block text-xs text-stone-500">Data: ____/____/________</span>
            </div>
          </div>
        </div>
      </section>

    </div>
  );
}
