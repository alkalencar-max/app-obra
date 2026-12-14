import Link from "next/link";
import { notFound } from "next/navigation";
import { dataBr } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { FaixaAprovacao } from "@/components/aprovacao";
import { cancelarCotacao, estornarPedido, excluirItemCotacao, importarNaCotacao, removerFornecedor, salvarItemCotacao, trocarFornecedor } from "../acoes";
import { ImportarItens } from "../importar-itens";
import { TIPOS_ITEM } from "@/lib/tipos-item";
import { BotaoImprimir } from "./imprimir";
import { GerarPedido, Mapa, type PropostaMapa } from "./mapa";
import { EditarOrdem } from "../editar-ordem";
import { vinculosOrdem } from "../vinculos-ordem";
import { melhorProposta, propostaEscolhida } from "@/lib/melhor-proposta";

// Nome do arquivo ao salvar em PDF: "Cot1 - Descrição".
export async function generateMetadata({ params }: PageProps<"/obras/[id]/compras/[cot]">) {
  const { cot } = await params;
  const { supabase } = await exigirEmpresa();
  const { data } = await supabase.from("cotacoes").select("numero, titulo").eq("id", cot).maybeSingle();
  return { title: data ? `Cot${data.numero} - ${data.titulo}` : "Cotação" };
}

export default async function CotacaoPage({ params, searchParams }: PageProps<"/obras/[id]/compras/[cot]">) {
  const { id, cot } = await params;
  const { erro, estornado } = await searchParams;
  const { supabase, empresaNome, empresaId, admin } = await exigirEmpresa();

  // "*" traz aprovado_em quando o banco já tem a aprovação (sem quebrar antes do SQL novo).
  const { data: cotacao } = await supabase
    .from("cotacoes")
    .select("*, obras(nome), apropriacoes(nome, etapas(nome)), grupos(nome), pedidos(id, status, proposta_id)")
    .eq("id", cot)
    .eq("obra_id", id)
    .maybeSingle();
  if (!cotacao) notFound();

  const [{ data: itens }, { data: props }, { data: precos }, { data: totais }, { data: apropriacoes }, { data: grupos }, { data: fornecedores }] =
    await Promise.all([
      supabase.from("cotacao_itens").select("*").eq("cotacao_id", cot).order("ordem"),
      supabase
        .from("cotacao_propostas")
        .select("*, fornecedores(nome)") // "*" para não quebrar se faltar alguma coluna nova no banco
        .eq("cotacao_id", cot)
        .order("ordem"),
      supabase.from("cotacao_precos").select("*").eq("cotacao_id", cot),
      supabase.from("v_proposta_total").select("*").eq("cotacao_id", cot),
      supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
      supabase.from("grupos").select("id, nome").order("ordem").order("nome"),
      supabase.from("fornecedores").select("nome").order("nome"),
    ]);

  const propostas: PropostaMapa[] = (props ?? []).map((p) => ({
    id: p.id,
    fornecedor: (p.fornecedores as unknown as { nome: string } | null)?.nome ?? "",
    frete: Number(p.frete),
    descontoInicial: Number((p as { desconto_inicial?: number }).desconto_inicial ?? 0),
    desconto: Number(p.desconto),
    condicao: p.condicao_pagamento,
    prazo: p.prazo_entrega,
    obs: p.obs,
    precos: Object.fromEntries((precos ?? []).filter((x) => x.proposta_id === p.id).map((x) => [x.item_id, Number(x.valor_unitario)])),
    cotou: Object.fromEntries(
      (precos ?? [])
        .filter((x) => x.proposta_id === p.id && (x.descricao_fornecedor || x.quantidade_fornecedor))
        .map((x) => [x.item_id, { descricao: x.descricao_fornecedor ?? null, quantidade: x.quantidade_fornecedor != null ? Number(x.quantidade_fornecedor) : null }]),
    ),
  }));
  const listaItens = (itens ?? []).map((i) => ({
    id: i.id as string,
    descricao: i.descricao as string,
    quantidade: Number(i.quantidade),
    unidade: i.unidade as string | null,
    tipo: ((i as { tipo?: string }).tipo ?? "material") as string,
  }));
  const opcoes = propostas
    .map((p) => {
      const t = totais?.find((x) => x.proposta_id === p.id);
      const faltam = listaItens.filter((i) => p.precos[i.id] == null).length;
      return { id: p.id, fornecedor: p.fornecedor, condicao: p.condicao, faltam, total: Number(t?.total ?? 0), subtotal: Number((t as { subtotal?: number } | undefined)?.subtotal ?? t?.total ?? 0) };
    })
    .filter((o) => o.total > 0);
  type PedidoRef = { id: string; status: string; proposta_id: string };
  const pedidoRel = cotacao.pedidos as unknown as PedidoRef | PedidoRef[] | null;
  const pedido = (Array.isArray(pedidoRel) ? pedidoRel[0] : pedidoRel) ?? null;
  const temPedido = !!pedido;
  const aberta = cotacao.status === "aberta";
  const obra = (cotacao.obras as unknown as { nome: string } | null)?.nome;
  const apr = cotacao.apropriacoes as unknown as { nome: string; etapas: { nome: string } | null } | null;
  const etapaTipo = { etapa: apr?.etapas?.nome ?? apr?.nome ?? null, tipo: (cotacao.grupos as unknown as { nome: string } | null)?.nome ?? null };

  const [logos, vinculos] = await Promise.all([carregarLogos(supabase, empresaId, id), vinculosOrdem(supabase, pedido)]);
  const aprovadoEm = (cotacao as { aprovado_em?: string | null }).aprovado_em;
  const ehEmpreiteiro = (cotacao as { tipo?: string }).tipo === "empreiteiro";
  const escolhidaSalva = (cotacao as { proposta_escolhida_id?: string | null }).proposta_escolhida_id ?? null;
  const escolhidaEmp = ehEmpreiteiro ? escolhidaSalva : null;
  // Material: o escolhido é o marcado à mão no mapa; sem marcação, o de melhor preço.
  const totaisOpcoes = opcoes.map((o) => ({ id: o.id, total: o.total, completo: o.faltam === 0 }));
  const melhorId = melhorProposta(totaisOpcoes);
  const indicada = propostaEscolhida(totaisOpcoes, escolhidaSalva).id;
  // Sem a coluna de aprovação no banco (undefined) tudo continua como antes.
  const aprovada = aprovadoEm !== null;

  return (
    <div className="space-y-4">
      <CabecalhoLogos logos={logos} />
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <Link href={`/obras/${id}/compras`} className="botao-secundario">← Voltar para cotações e pedidos</Link>
        <div className="flex flex-wrap gap-2 print:hidden">
          {temPedido && <Link href={`/obras/${id}/compras/${cot}/pedido`} className="botao">Ver pedido PED{cotacao.numero}</Link>}
          <BotaoImprimir />
          {admin && (temPedido || cotacao.status === "cancelada") && (
            <details className="print:hidden">
              <summary className="botao-secundario cursor-pointer list-none text-red-700">{temPedido ? "Estornar pedido" : "Reabrir cotação"}</summary>
              <form action={estornarPedido.bind(null, id, cot, "mapa")} className="mt-2 max-w-xs rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-900">
                <p>Apaga o pedido e as parcelas a pagar. A cotação volta a ficar aberta para edição e aguardando aprovação.</p>
                <button className="botao mt-2 !bg-red-700">Confirmar estorno</button>
              </form>
            </details>
          )}
          {aberta && (
            <form action={cancelarCotacao.bind(null, id, cot)}>
              <button className="botao-secundario text-stone-500">Cancelar cotação</button>
            </form>
          )}
        </div>
      </div>

      {erro && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800 print:hidden">{String(erro)}</p>}
      {estornado && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 print:hidden">Estornado. A cotação está aberta para edição e aguardando aprovação.</p>}
      <FaixaAprovacao tabela="cotacoes" id={cot} obraId={id} aprovadoEm={aprovadoEm} admin={admin} />

      <EditarOrdem
        obraId={id}
        cotacaoId={cot}
        numero={cotacao.numero}
        titulo={cotacao.titulo}
        data={cotacao.data}
        apropriacaoId={cotacao.apropriacao_id}
        grupoId={cotacao.grupo_id}
        apropriacoes={apropriacoes ?? []}
        grupos={grupos ?? []}
        vinculos={vinculos}
        abrirItens={listaItens.length === 0}
        itensBloqueados={aberta ? undefined : temPedido ? "O pedido já foi gerado: para mudar os itens, estorne o pedido (a cotação volta a ficar aberta)." : "A cotação está cancelada: reabra para mudar os itens."}
        itens={
          aberta ? (
            <div className="space-y-3">
              <div className="text-sm">
                {listaItens.map((i) => (
                  <form key={i.id} action={salvarItemCotacao.bind(null, id, cot)} className="grid grid-cols-[1fr_5rem_4rem_7rem_6rem] items-center gap-1 border-b border-stone-100 py-1">
                    <input type="hidden" name="id" value={i.id} />
                    <textarea className="rounded border border-transparent px-1 py-0.5 hover:border-stone-200 focus:border-amber-500 [field-sizing:content] resize-none leading-snug whitespace-pre-wrap break-words" name="descricao" defaultValue={i.descricao} rows={Math.max(1, Math.ceil(String(i.descricao).length / 48))} aria-label="Descrição" required />
                    <input className="rounded border border-transparent px-1 py-0.5 text-right tabular-nums hover:border-stone-200" name="quantidade" defaultValue={i.quantidade.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 4 })} aria-label="Quantidade" />
                    <input className="rounded border border-transparent px-1 py-0.5 hover:border-stone-200" name="unidade" defaultValue={i.unidade ?? ""} aria-label="Unidade" />
                    <select className="rounded border border-transparent bg-transparent px-1 py-0.5 text-xs hover:border-stone-200" name="tipo" defaultValue={i.tipo} aria-label="Categoria">
                      {TIPOS_ITEM.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                    </select>
                    <span className="flex justify-end gap-2 text-xs">
                      <button className="botao-mini">salvar</button>
                      <button formAction={excluirItemCotacao.bind(null, id, cot)} className="botao-mini-perigo !px-2 !py-0.5" title="Excluir item">×</button>
                    </span>
                  </form>
                ))}
                <form action={salvarItemCotacao.bind(null, id, cot)} className="mt-2 grid grid-cols-[1fr_5rem_4rem_7rem_6rem] items-center gap-1">
                  <input className="campo !py-1" name="descricao" placeholder="Novo item: descrição" aria-label="Descrição do novo item" required />
                  <input className="campo !py-1 text-right" name="quantidade" placeholder="qtd" aria-label="Quantidade" />
                  <input className="campo !py-1" name="unidade" placeholder="un" aria-label="Unidade" />
                  <select className="campo !py-1 text-xs" name="tipo" defaultValue="material" aria-label="Categoria">
                    {TIPOS_ITEM.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
                  </select>
                  <button className="botao !px-2 !py-1 text-xs">+ incluir</button>
                </form>
              </div>
              <ImportarItens existentes={listaItens.map((i) => ({ id: i.id, descricao: i.descricao }))} onIncluir={importarNaCotacao.bind(null, id, cot)} />
            </div>
          ) : undefined
        }
      />

      {propostas.length === 0 ? (
        <p className="cartao text-sm text-stone-600">Nenhum fornecedor ainda. Inclua o primeiro abaixo.</p>
      ) : null}
      <Mapa key={[...listaItens.map((i) => `${i.id}:${i.quantidade}:${i.tipo}`), ...propostas.map((p) => `${p.id}:${Object.values(p.precos).join("|")}`)].join(",")} obraId={id} cotacaoId={cot} cabecalho={{ empresa: empresaNome, data: dataBr(cotacao.data), obra: obra ?? "", titulo: `COT${cotacao.numero} - ${cotacao.titulo}`, ...etapaTipo }} itens={listaItens} propostas={propostas} editavel={aberta} escolhida={pedido && pedido.status !== "cancelado" ? pedido.proposta_id : escolhidaEmp} escolhaManual={ehEmpreiteiro ? null : escolhidaSalva} empreiteiro={ehEmpreiteiro} aprovado={aprovada} assinatura={logos.assinatura} />
      <datalist id="fornecedores-cot">
        {(fornecedores ?? []).map((f) => <option key={f.nome} value={f.nome} />)}
      </datalist>

      {aberta && propostas.length > 0 && (
        <section className="cartao space-y-2 print:hidden">
          <h3 className="text-sm font-semibold">Fornecedores da cotação</h3>
          <p className="text-xs text-stone-500">Para corrigir ou trocar o fornecedor de uma coluna, mude o nome e clique em salvar. Os preços continuam.</p>
          {propostas.map((p) => (
            <form key={p.id} action={trocarFornecedor.bind(null, id, cot)} className="flex flex-wrap items-center gap-2 text-sm">
              <input type="hidden" name="proposta_id" value={p.id} />
              <input className="campo w-64 !py-1 uppercase" name="nome" list="fornecedores-cot" autoComplete="off" defaultValue={p.fornecedor} aria-label="Fornecedor" required />
              <button className="botao-secundario !py-1 text-xs">salvar</button>
              <button formAction={removerFornecedor.bind(null, id, cot)} formNoValidate className="botao-mini-perigo">remover</button>
            </form>
          ))}
        </section>
      )}

      {aberta && !ehEmpreiteiro && (admin || aprovada) && (
        <GerarPedido obraId={id} cotacaoId={cot} opcoes={opcoes} indicada={indicada} melhor={melhorId} travada={!admin} semApropriacao={!cotacao.apropriacao_id} />
      )}
      {aberta && !ehEmpreiteiro && !admin && !aprovada && (
        <section className="cartao space-y-1 text-sm print:hidden">
          <h2 className="font-semibold">Gerar pedido de compra</h2>
          <p className="text-amber-800">O pedido só pode ser gerado depois que o administrador aprovar esta cotação. Escolha o fornecedor no mapa, salve e peça a aprovação.</p>
        </section>
      )}
      {ehEmpreiteiro && (
        <section className="cartao flex flex-wrap items-center gap-2 text-sm print:hidden">
          <span>Esta é a cotação de mão de obra do empreiteiro: a escolha do empreiteiro, o rateio por etapa, o contrato de medição e o cronograma ficam na aba Empreiteiro.</span>
          <Link href={`/obras/${id}/empreiteiro/${cot}`} className="botao">Abrir na aba Empreiteiro</Link>
        </section>
      )}
      {cotacao.status === "cancelada" && <p className="text-sm text-stone-500">Esta cotação foi cancelada.</p>}
    </div>
  );
}
