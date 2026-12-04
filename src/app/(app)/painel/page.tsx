import Link from "next/link";
import { carregarCaixa, divergenciaCaixa } from "@/lib/caixa";
import { porcento, reais, SITUACOES_OBRA } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { CartaoObra, Kpi } from "./cartoes";

// Painel geral: todas as obras que o usuário enxerga (o banco já filtra pela empresa dele) num só lugar.
export default async function PainelGeral({ searchParams }: PageProps<"/painel">) {
  const { situacao: sitParam } = await searchParams;
  const filtro = typeof sitParam === "string" && (sitParam === "todas" || SITUACOES_OBRA.some((s) => s.valor === sitParam)) ? sitParam : "ativas";
  const { supabase } = await exigirEmpresa();

  const [{ data: obras }, { data: etapas }, { data: cronograma }, { data: itensContrato }, { data: qtdMedidas }] = await Promise.all([
    supabase.from("obras").select("id, nome, cliente, endereco, area_m2, status").order("nome"),
    supabase.from("v_etapa_resumo").select("obra_id, orcado, pago, a_pagar"),
    supabase.from("v_cronograma_mensal").select("obra_id, mes, previsto"),
    supabase.from("contrato_itens").select("id, preco_unitario, total, contratos!inner(obra_id)"),
    supabase.from("contrato_medicao_itens").select("item_id, quantidade"),
  ]);

  const visiveis = (obras ?? []).filter((o) =>
    filtro === "todas" ? true : filtro === "ativas" ? o.status !== "concluida" : o.status === filtro,
  );
  // Concluídas ficam recolhidas no fim quando o filtro é "ativas".
  const concluidas = filtro === "ativas" ? (obras ?? []).filter((o) => o.status === "concluida") : [];
  const caixas = new Map(
    await Promise.all([...visiveis, ...concluidas].map(async (o) => [o.id, await carregarCaixa(supabase, o.id)] as const)),
  );

  // Medido nos contratos de empreiteiro: quantidade medida × preço unitário de cada item.
  const qtdPorItem = new Map<string, number>();
  for (const q of qtdMedidas ?? []) qtdPorItem.set(q.item_id, (qtdPorItem.get(q.item_id) ?? 0) + Number(q.quantidade));
  const contratosObra = new Map<string, { total: number; medido: number }>();
  for (const i of itensContrato ?? []) {
    const obraId = (i.contratos as unknown as { obra_id: string }).obra_id;
    const c = contratosObra.get(obraId) ?? { total: 0, medido: 0 };
    c.total += Number(i.total);
    c.medido += Math.round((qtdPorItem.get(i.id) ?? 0) * Number(i.preco_unitario) * 100) / 100;
    contratosObra.set(obraId, c);
  }

  const mesAtual = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 7) + "-01";
  const linha = (o: NonNullable<typeof obras>[number]) => {
    const es = (etapas ?? []).filter((e) => e.obra_id === o.id);
    const orcado = es.reduce((s, e) => s + Number(e.orcado), 0);
    const pago = es.reduce((s, e) => s + Number(e.pago), 0);
    const aPagar = es.reduce((s, e) => s + Number(e.a_pagar), 0);
    const previsto = (cronograma ?? []).filter((c) => c.obra_id === o.id && c.mes <= mesAtual).reduce((s, c) => s + Number(c.previsto), 0);
    const contratos = contratosObra.get(o.id);
    const caixa = caixas.get(o.id)!;
    return {
      ...o,
      area: Number(o.area_m2 ?? 0),
      orcado,
      pago,
      aPagar,
      previsto,
      fisico: contratos && contratos.total > 0 ? contratos.medido / contratos.total : null,
      caixa,
      ...divergenciaCaixa(caixa),
    };
  };
  const lista = visiveis.map(linha);
  const listaConcluidas = concluidas.map(linha);

  const soma = (k: "orcado" | "pago" | "aPagar" | "previsto") => lista.reduce((s, o) => s + o[k], 0);
  const areaTotal = lista.reduce((s, o) => s + o.area, 0);
  const pagoComArea = lista.filter((o) => o.area > 0).reduce((s, o) => s + o.pago, 0);
  const saldoCaixa = lista.reduce((s, o) => s + (o.caixa.disponivel ? o.caixa.saldoApp : 0), 0);
  const divergentes = lista.filter((o) => o.divergencia != null && !o.bate);
  const somaDivergencia = divergentes.reduce((s, o) => s + (o.divergencia ?? 0), 0);
  const semSaldo = lista.filter((o) => o.caixa.disponivel && !o.ultimo).length;

  const filtros = [{ valor: "ativas", nome: "Ativas" }, ...SITUACOES_OBRA, { valor: "todas", nome: "Todas" }];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="titulo-pagina">Painel geral das obras</h1>
        <nav className="flex flex-wrap gap-1.5 text-sm" aria-label="Filtrar por situação">
          {filtros.map((f) => (
            <Link
              key={f.valor}
              href={f.valor === "ativas" ? "/painel" : `/painel?situacao=${f.valor}`}
              className={`rounded-full border px-3 py-1 ${filtro === f.valor ? "border-stone-900 bg-stone-900 text-amber-300" : "border-stone-300 bg-white hover:border-amber-400"}`}
            >
              {f.nome}
            </Link>
          ))}
        </nav>
      </div>

      <section className="cartao">
        <h2>Totais ({lista.length} {lista.length === 1 ? "obra" : "obras"})</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Kpi rotulo="Custo total realizado" valor={reais(soma("pago"))} forte />
          <Kpi rotulo="Orçamento global" valor={reais(soma("orcado"))} tom="border-l-stone-400" />
          <Kpi
            rotulo="Saldo do orçamento"
            valor={reais(soma("orcado") - soma("pago"))}
            tom="border-l-stone-400"
            cor={soma("orcado") - soma("pago") < 0 ? "text-red-600" : undefined}
          />
          <Kpi rotulo="Avanço financeiro" valor={soma("orcado") ? porcento(soma("pago") / soma("orcado")) : "—"} tom="border-l-[#12283f]" />
          <Kpi rotulo="A pagar" valor={reais(soma("aPagar"))} tom="border-l-[#c9a96e]" />
          <Kpi rotulo="Saldo de caixa (app)" valor={reais(saldoCaixa)} tom="border-l-[#5e7d9c]" cor={saldoCaixa < 0 ? "text-red-600" : undefined} />
          <Kpi rotulo="R$/m² médio" valor={areaTotal ? reais(pagoComArea / areaTotal) : "—"} tom="border-l-[#5e7d9c]" />
          <Kpi
            rotulo="Divergência da prova real"
            valor={divergentes.length ? `${reais(somaDivergencia)}` : "nenhuma ✓"}
            tom={divergentes.length ? "border-l-red-600" : "border-l-[#5e7d9c]"}
            cor={divergentes.length ? "text-red-600" : "text-emerald-700"}
            extra={divergentes.length ? `${divergentes.length} ${divergentes.length === 1 ? "obra" : "obras"} não batem` : undefined}
          />
        </div>
        {semSaldo > 0 && (
          <p className="mt-3 text-xs text-stone-500">
            {semSaldo} {semSaldo === 1 ? "obra ainda não tem" : "obras ainda não têm"} saldo do banco informado: a prova real delas fica sem conferência.
          </p>
        )}
      </section>

      {lista.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{lista.map((o) => <CartaoObra key={o.id} o={o} />)}</div>
      ) : (
        <p className="cartao text-sm text-stone-600">Nenhuma obra nesta situação.</p>
      )}

      {listaConcluidas.length > 0 && (
        <details className="cartao">
          <summary className="cursor-pointer text-sm font-semibold">Obras concluídas ({listaConcluidas.length})</summary>
          <p className="mt-2 text-xs text-stone-500">Não entram nos totais acima. Use o filtro “Concluída” ou “Todas” para somá-las.</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{listaConcluidas.map((o) => <CartaoObra key={o.id} o={o} />)}</div>
        </details>
      )}
    </div>
  );
}
