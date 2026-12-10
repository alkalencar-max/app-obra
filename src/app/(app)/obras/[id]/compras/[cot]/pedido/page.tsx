import Link from "next/link";
import { notFound } from "next/navigation";
import { hojeBr } from "@/lib/campos";
import { dataBr, reais } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { FaixaAprovacao } from "@/components/aprovacao";
import { estornarPagamento, marcarPago } from "../../../acoes";
import { estornarPedido, atualizarPedido, registrarRecebimento, salvarPixFornecedor } from "../../acoes";
import { BotaoImprimir } from "../imprimir";
import { FolhaPedido } from "./folha";
import { EditarOrdem } from "../../editar-ordem";
import { vinculosOrdem } from "../../vinculos-ordem";

type Pedido = {
  id: string;
  numero: number;
  data: string;
  total: number;
  status: "emitido" | "recebido" | "cancelado";
  condicao_pagamento: string | null;
  recebido_em: string | null;
  nota_fiscal: string | null;
  aprovado_em?: string | null;
  proposta_id: string;
  fornecedor_id: string;
  fornecedores: { nome: string; cnpj: string | null; telefone: string | null; chave_pix: string | null } | null;
  cotacoes: { titulo: string; data: string; apropriacao_id: string | null; grupo_id: string | null; obras: { nome: string; endereco: string | null } | null; apropriacoes: { nome: string; etapas: { nome: string } | null } | null; grupos: { nome: string } | null } | null;
};

// Nome do arquivo ao salvar em PDF: "Ped1 - Descrição".
export async function generateMetadata({ params }: PageProps<"/obras/[id]/compras/[cot]/pedido">) {
  const { cot } = await params;
  const { supabase } = await exigirEmpresa();
  const { data } = await supabase.from("pedidos").select("numero, cotacoes(titulo)").eq("cotacao_id", cot).maybeSingle();
  const titulo = (data?.cotacoes as unknown as { titulo: string } | null)?.titulo ?? "";
  return { title: data ? `Ped${data.numero} - ${titulo}` : "Pedido" };
}

export default async function PedidoPage({ params, searchParams }: PageProps<"/obras/[id]/compras/[cot]/pedido">) {
  const { id, cot } = await params;
  const { novo, erro } = await searchParams;
  const { supabase, empresaNome, empresaId, admin } = await exigirEmpresa();

  // "*" traz aprovado_em quando o banco já tem a aprovação (sem quebrar antes do SQL novo).
  const { data } = await supabase
    .from("pedidos")
    .select(
      "*, fornecedores(nome, cnpj, telefone, chave_pix), cotacoes(titulo, data, apropriacao_id, grupo_id, obras(nome, endereco), apropriacoes(nome, etapas(nome)), grupos(nome))",
    )
    .eq("cotacao_id", cot)
    .eq("obra_id", id)
    .maybeSingle();
  if (!data) notFound();
  const pedido = data as unknown as Pedido;

  const [{ data: proposta }, { data: itens }, { data: precos }, { data: parcelas }, { data: apropriacoes }, { data: grupos }] = await Promise.all([
    supabase.from("cotacao_propostas").select("*").eq("id", pedido.proposta_id).single(),
    supabase.from("cotacao_itens").select("id, descricao, quantidade, unidade").eq("cotacao_id", cot).order("ordem"),
    supabase.from("cotacao_precos").select("*").eq("proposta_id", pedido.proposta_id),
    supabase.from("lancamentos").select("id, vencimento, data, valor, status, descricao").eq("pedido_id", pedido.id).order("vencimento"),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
    supabase.from("grupos").select("id, nome").order("ordem").order("nome"),
  ]);

  const linhas = (itens ?? []).map((i) => {
    const unit = Number(precos?.find((p) => p.item_id === i.id)?.valor_unitario ?? 0);
    return { ...i, quantidade: Number(i.quantidade), unit, total: Math.round(unit * Number(i.quantidade) * 100) / 100 };
  });
  const soma = linhas.reduce((s, l) => s + l.total, 0);
  const frete = Number(proposta?.frete ?? 0);
  const descontoInicial = Number((proposta as { desconto_inicial?: number } | null)?.desconto_inicial ?? 0);
  const subtotal = Math.round((soma + frete - descontoInicial) * 100) / 100;
  // O pedido sai pelo total à vista/PIX ou pelo subtotal (condição normal); só mostra o desconto à vista se ele entrou.
  const desconto = Math.round((subtotal - Number(pedido.total)) * 100) / 100;
  const f = pedido.fornecedores;

  const [logos, vinculos] = await Promise.all([carregarLogos(supabase, empresaId, id), vinculosOrdem(supabase, pedido)]);

  // Pontos de atenção do pedido (só na tela): item sem preço, quantidade ou marca diferente do pedido.
  type PrecoLido = { item_id: string; descricao_fornecedor?: string | null; quantidade_fornecedor?: number | null };
  const observacoes = linhas.flatMap((l) => {
    const p = (precos ?? []).find((x) => x.item_id === l.id) as PrecoLido | undefined;
    const qtd = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });
    const o: string[] = [];
    if (!p) o.push(`${l.descricao}: o fornecedor não cotou este item (sai sem preço).`);
    if (p?.quantidade_fornecedor) o.push(`${l.descricao}: o fornecedor cotou ${qtd(Number(p.quantidade_fornecedor))} ${l.unidade ?? ""} (pedido: ${qtd(l.quantidade)}).`);
    if (p?.descricao_fornecedor) o.push(`${l.descricao}: o fornecedor cotou como "${p.descricao_fornecedor}". Confira marca/especificação.`);
    return o;
  });

  return (
    <div className="space-y-4">
      <CabecalhoLogos logos={logos} />
      {novo && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 print:hidden">Pedido gerado. As parcelas já estão no financeiro como a pagar.</p>}

      <div className="flex flex-wrap justify-end gap-2 print:hidden">
        <Link href={`/obras/${id}/compras`} className="botao-secundario mr-auto">← Voltar para cotações e pedidos</Link>
        <Link href={`/obras/${id}/compras/${cot}`} className="botao-secundario">Ver mapa de cotações</Link>
        <BotaoImprimir rotulo="Imprimir / salvar PDF" />
      </div>

      {erro && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800 print:hidden">{String(erro)}</p>}
      {admin && <div className="flex justify-end"><details className="print:hidden">
              <summary className="botao-secundario cursor-pointer list-none text-red-700">Estornar pedido</summary>
              <form action={estornarPedido.bind(null, id, cot, "pedido")} className="mt-2 max-w-xs rounded-md border border-red-200 bg-red-50 p-2 text-xs text-red-900">
                <p>Apaga o pedido e as parcelas a pagar. A cotação volta a ficar aberta para edição e aguardando aprovação.</p>
                <button className="botao mt-2 !bg-red-700">Confirmar estorno</button>
              </form>
            </details></div>}
      <FaixaAprovacao tabela="pedidos" id={pedido.id} obraId={id} aprovadoEm={pedido.aprovado_em} admin={admin} />

      {observacoes.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm print:hidden">
          <p className="mb-1 font-semibold text-amber-900">Observações para conferir <span className="text-xs font-normal text-amber-800">(só na tela, não saem no PDF)</span></p>
          <ul className="list-disc space-y-0.5 pl-5 text-amber-900">
            {observacoes.map((o, n) => <li key={n}>{o}</li>)}
          </ul>
        </div>
      )}

      <FolhaPedido
        d={{
          empresa: empresaNome,
          numero: pedido.numero,
          titulo: pedido.cotacoes?.titulo ?? "",
          data: dataBr(pedido.data),
          obra: pedido.cotacoes?.obras?.nome ?? "",
          etapa: pedido.cotacoes?.apropriacoes?.etapas?.nome ?? pedido.cotacoes?.apropriacoes?.nome ?? null,
          tipo: pedido.cotacoes?.grupos?.nome ?? null,
          endereco: pedido.cotacoes?.obras?.endereco ?? null,
          fornecedor: f,
          linhas,
          soma,
          frete,
          descontoInicial,
          subtotal,
          desconto,
          total: Number(pedido.total),
          condicao: pedido.condicao_pagamento,
          prazo: proposta?.prazo_entrega ?? null,
          obs: proposta?.obs ?? null,
          aprovado: pedido.aprovado_em !== null,
          assinatura: logos.assinatura,
        }}
      />

      <section className="cartao print:hidden">
        <h3 className="mb-2 font-semibold">PIX do fornecedor</h3>
        <form action={salvarPixFornecedor.bind(null, id, cot, pedido.fornecedor_id)} className="flex flex-wrap items-end gap-2">
          <div className="min-w-64 flex-1 sm:max-w-md">
            <label className="rotulo" htmlFor="chave_pix">Chave PIX de {f?.nome}</label>
            <input className="campo" id="chave_pix" name="chave_pix" defaultValue={f?.chave_pix ?? ""} placeholder="CNPJ, celular, e-mail ou chave aleatória" />
          </div>
          <button className="botao-secundario">Salvar PIX</button>
        </form>
        <p className="mt-1 text-xs text-stone-500">Fica salva no cadastro do fornecedor e aparece no pedido impresso, em A pagar e nos próximos pedidos.</p>
      </section>

      <section className="cartao print:hidden">
        <h3 className="mb-2 font-semibold">Recebimento na obra</h3>
        {pedido.status === "recebido" ? (
          <p className="text-sm text-emerald-700">✓ Recebido em {dataBr(pedido.recebido_em)}{pedido.nota_fiscal ? ` · NF ${pedido.nota_fiscal}` : ""}</p>
        ) : pedido.status === "cancelado" ? (
          <p className="text-sm text-stone-500">Pedido cancelado.</p>
        ) : (
          <form action={registrarRecebimento.bind(null, id, cot, pedido.id)} className="flex flex-wrap items-end gap-2">
            <div>
              <label className="rotulo" htmlFor="recebido_em">Data do recebimento</label>
              <input className="campo" id="recebido_em" name="recebido_em" type="date" defaultValue={hojeBr()} required />
            </div>
            <div>
              <label className="rotulo" htmlFor="nota_fiscal">Nº da nota fiscal</label>
              <input className="campo" id="nota_fiscal" name="nota_fiscal" placeholder="ex.: 12345" />
            </div>
            <button className="botao">Confirmar recebimento</button>
          </form>
        )}
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-stone-600">Editar dados do pedido</summary>
          <form action={atualizarPedido.bind(null, id, cot, pedido.id)} className="mt-3 grid gap-3 sm:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="ed_condicao">Condição de pagamento</label>
              <input className="campo" id="ed_condicao" name="condicao_pagamento" defaultValue={pedido.condicao_pagamento ?? ""} />
            </div>
            {pedido.status !== "cancelado" && (
              <div>
                <label className="rotulo" htmlFor="ed_recebido">Recebido em</label>
                <input className="campo" id="ed_recebido" name="recebido_em" type="date" defaultValue={pedido.recebido_em ?? ""} />
              </div>
            )}
            <div>
              <label className="rotulo" htmlFor="ed_nf">Nº da nota fiscal</label>
              <input className="campo" id="ed_nf" name="nota_fiscal" defaultValue={pedido.nota_fiscal ?? ""} />
            </div>
            <p className="text-xs text-stone-500 sm:col-span-4">Para mudar o valor ou o vencimento de uma parcela, use &quot;editar&quot; na aba A pagar ou em Lançamentos.</p>
            <div>
              <button className="botao-secundario">Salvar</button>
            </div>
          </form>
        </details>
      </section>

      <section className="cartao overflow-x-auto print:hidden">
        <h3 className="mb-2 font-semibold">Parcelas no financeiro</h3>
        <table className="tabela">
          <thead>
            <tr>
              <th>Vencimento</th>
              <th>Descrição</th>
              <th className="text-right">Valor</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {(parcelas ?? []).map((p) => (
              <tr key={p.id}>
                <td>{dataBr(p.vencimento)}</td>
                <td>{p.descricao}</td>
                <td className="text-right tabular-nums">{reais(p.valor)}</td>
                <td>
                  {p.status === "pago" ? (
                    <>
                      <span className="mr-2 text-xs text-emerald-700">✓ pago em {dataBr(p.data)}</span>
                      {admin && <details className="inline-block align-middle">
          <summary className="botao-mini-perigo mr-1 cursor-pointer list-none">estornar pagamento</summary>
          <form action={estornarPagamento.bind(null, id)} className="mt-1 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-900">
            <input type="hidden" name="id" value={p.id} />
            Volta para a pagar. <button className="botao-mini-perigo ml-1">confirmar</button>
          </form>
        </details>}
                    </>
                  ) : (
                    <form action={marcarPago.bind(null, id)} className="inline">
                      <input type="hidden" name="id" value={p.id} />
                      <span className="mr-2 text-xs text-amber-700">a pagar</span>
                      <button className="botao-mini-ok">marcar pago</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <EditarOrdem
        obraId={id}
        cotacaoId={cot}
        numero={pedido.numero}
        titulo={pedido.cotacoes?.titulo ?? ""}
        data={pedido.cotacoes?.data}
        apropriacaoId={pedido.cotacoes?.apropriacao_id ?? null}
        grupoId={pedido.cotacoes?.grupo_id ?? null}
        apropriacoes={apropriacoes ?? []}
        grupos={grupos ?? []}
        vinculos={vinculos}
      />
    </div>
  );
}
