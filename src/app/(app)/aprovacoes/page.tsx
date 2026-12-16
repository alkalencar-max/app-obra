import Link from "next/link";
import { dataBr, reais } from "@/lib/formato";
import { exigirAcessoAprovacoes } from "@/lib/sessao";
import { aprovar, aprovarMedicoes } from "./acoes";
import { SelecionarCotacoes, type CotacaoRelatorio } from "./selecionar-cotacoes";

type Cot = { id: string; numero: number; titulo: string; data: string; obra_id: string; obras: { nome: string } | null };
type Med = { id: string; numero: number; periodo_inicio: string | null; periodo_fim: string | null; contrato_id: string; contratos: { numero: number; empreiteiro: string; objeto: string; obra_id: string; obras: { nome: string } | null } | null };
type Ped = { id: string; numero: number; data: string; total: number; obra_id: string; cotacao_id: string; obras: { nome: string } | null; fornecedores: { nome: string } | null; cotacoes: { titulo: string } | null };

// Tudo o que colaboradores fizeram e ainda espera a aprovação do administrador, em todas as obras.
export default async function Aprovacoes({ searchParams }: PageProps<"/aprovacoes">) {
  const { obra } = await searchParams;
  const obraId = typeof obra === "string" ? obra : "";
  const { supabase, admin, pode } = await exigirAcessoAprovacoes();
  const [{ data: cots, error }, { data: peds }, { data: meds }] = await Promise.all([
    supabase.from("cotacoes").select("id, numero, titulo, data, obra_id, obras(nome)").is("aprovado_em", null).neq("status", "cancelada").order("numero"),
    supabase.from("pedidos").select("id, numero, data, total, obra_id, cotacao_id, obras(nome), fornecedores(nome), cotacoes(titulo)").is("aprovado_em", null).neq("status", "cancelado").order("numero"),
    supabase.from("contrato_medicoes").select("id, numero, periodo_inicio, periodo_fim, contrato_id, contratos(numero, empreiteiro, objeto, obra_id, obras(nome))").is("aprovado_em", null).order("created_at"),
  ]);
  // Boletins agrupados por obra, contrato e número.
  const medicoes = ((meds ?? []) as unknown as Med[]).sort((a, b) =>
    (a.contratos?.obras?.nome ?? "").localeCompare(b.contratos?.obras?.nome ?? "") || (a.contratos?.numero ?? 0) - (b.contratos?.numero ?? 0) || a.numero - b.numero);
  const n2 = (n: number) => String(n).padStart(2, "0");
  const cotacoes = (cots ?? []) as unknown as Cot[];

  // Relatório para o proprietário: obras e, da obra escolhida, as cotações (menos as canceladas).
  const [{ data: obras }, { data: cotsObra }] = await Promise.all([
    supabase.from("obras").select("id, nome").order("nome"),
    obraId
      ? supabase.from("cotacoes").select("id, numero, titulo, data, status, aprovado_em, cotacao_propostas(id), pedidos(status)").eq("obra_id", obraId).neq("status", "cancelada").order("numero")
      : Promise.resolve({ data: [] as never[] }),
  ]);
  type Um<T> = T | T[] | null;
  const lista = (v: Um<{ status?: string; id?: string }>) => (Array.isArray(v) ? v : v ? [v] : []);
  const paraRelatorio: CotacaoRelatorio[] = (cotsObra ?? []).map((c) => {
    const ped = lista(c.pedidos as unknown as Um<{ status: string }>).find((p) => p.status !== "cancelado");
    return {
      id: c.id,
      numero: c.numero,
      titulo: c.titulo,
      data: c.data,
      fornecedores: lista(c.cotacao_propostas as unknown as Um<{ id: string }>).length,
      situacao: ped ? "Pedido gerado" : (c as { aprovado_em?: string | null }).aprovado_em === null ? "Aberta · aguardando aprovação" : "Aberta",
    };
  });
  const pedidos = (peds ?? []) as unknown as Ped[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">Aprovações</h1>
        <p className="text-sm text-stone-600">
          Cotações, pedidos de compra e boletins de medição dos contratos feitos por colaboradores. Só depois de aprovados eles saem no PDF com a assinatura Eng. Alencar Martins.
        </p>
      </div>

      {pode("compras") && <section id="relatorio" className="cartao space-y-2">
        <h2 className="font-semibold">Relatório de cotações para o cliente</h2>
        <p className="text-sm text-stone-600">
          Escolha a obra, marque as cotações e gere o resumo para o proprietário aprovar: fornecedor indicado, condição de pagamento, prazo, valores e total geral.
        </p>
        <SelecionarCotacoes obras={obras ?? []} obraId={obraId} cotacoes={paraRelatorio} />
      </section>}

      {error && <p className="cartao text-sm text-red-700">O banco ainda não tem a aprovação. Rode o SQL de usuários e aprovação no Supabase.</p>}

      {!error && cotacoes.length === 0 && pedidos.length === 0 && medicoes.length === 0 && <p className="cartao text-sm text-stone-600">Nada aguardando aprovação.</p>}

      {cotacoes.length > 0 && (
        <section className="cartao overflow-x-auto">
          <h2 className="mb-2 font-semibold">Mapas de cotação</h2>
          <table className="tabela tabela-cartoes">
            <thead>
              <tr><th>Nº</th><th>Data</th><th>Obra</th><th>Descrição</th><th></th></tr>
            </thead>
            <tbody>
              {cotacoes.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap font-medium">
                    <Link href={`/obras/${c.obra_id}/compras/${c.id}`} className="underline decoration-stone-300 hover:decoration-amber-500">COT{c.numero}</Link>
                  </td>
                  <td data-label="Data" className="whitespace-nowrap">{dataBr(c.data)}</td>
                  <td data-label="Obra">{c.obras?.nome}</td>
                  <td data-label="Descrição">{c.titulo}</td>
                  <td data-label="" className="whitespace-nowrap text-right">
                    <Link href={`/obras/${c.obra_id}/compras/${c.id}`} className="botao-mini-neutro mr-2">conferir</Link>
                    {admin && (
                      <form action={aprovar.bind(null, "cotacoes", c.id, c.obra_id)} className="inline">
                        <button className="botao !px-2 !py-1 text-xs">Aprovar</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {pedidos.length > 0 && (
        <section className="cartao overflow-x-auto">
          <h2 className="mb-2 font-semibold">Pedidos de compra</h2>
          <table className="tabela tabela-cartoes">
            <thead>
              <tr><th>Nº</th><th>Data</th><th>Obra</th><th>Descrição</th><th>Fornecedor</th><th className="text-right">Total</th><th></th></tr>
            </thead>
            <tbody>
              {pedidos.map((p) => (
                <tr key={p.id}>
                  <td className="whitespace-nowrap font-medium">
                    <Link href={`/obras/${p.obra_id}/compras/${p.cotacao_id}/pedido`} className="underline decoration-stone-300 hover:decoration-amber-500">PED{p.numero}</Link>
                  </td>
                  <td data-label="Data" className="whitespace-nowrap">{dataBr(p.data)}</td>
                  <td data-label="Obra">{p.obras?.nome}</td>
                  <td data-label="Descrição">{p.cotacoes?.titulo}</td>
                  <td data-label="Fornecedor">{p.fornecedores?.nome}</td>
                  <td data-label="Total" className="text-right tabular-nums">{reais(p.total)}</td>
                  <td data-label="" className="whitespace-nowrap text-right">
                    <Link href={`/obras/${p.obra_id}/compras/${p.cotacao_id}/pedido`} className="botao-mini-neutro mr-2">conferir</Link>
                    {admin && (
                      <form action={aprovar.bind(null, "pedidos", p.id, p.obra_id)} className="inline">
                        <button className="botao !px-2 !py-1 text-xs">Aprovar</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {medicoes.length > 0 && (
        <section className="cartao overflow-x-auto">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="mr-auto font-semibold">Boletins de medição (contratos)</h2>
            {admin && medicoes.length > 1 && (
              <form action={aprovarMedicoes.bind(null, medicoes.map((m) => m.id))}>
                <button className="botao !px-2 !py-1 text-xs">Aprovar todos ({medicoes.length})</button>
              </form>
            )}
          </div>
          <table className="tabela tabela-cartoes">
            <thead>
              <tr><th>Nº</th><th>Período</th><th>Obra</th><th>Contrato</th><th>Empreiteiro</th><th></th></tr>
            </thead>
            <tbody>
              {medicoes.map((m) => {
                const c = m.contratos;
                const url = `/obras/${c?.obra_id}/contratos/${m.contrato_id}/${m.id}`;
                return (
                  <tr key={m.id}>
                    <td className="whitespace-nowrap font-medium">
                      <Link href={url} className="underline decoration-stone-300 hover:decoration-amber-500">BM{n2(m.numero)}</Link>
                    </td>
                    <td data-label="Período" className="whitespace-nowrap">{m.periodo_inicio ? `${dataBr(m.periodo_inicio)} a ` : "até "}{dataBr(m.periodo_fim)}</td>
                    <td data-label="Obra">{c?.obras?.nome}</td>
                    <td data-label="Contrato">{c ? `${n2(c.numero)} · ${c.objeto}` : ""}</td>
                    <td data-label="Empreiteiro">{c?.empreiteiro}</td>
                    <td data-label="" className="whitespace-nowrap text-right">
                      <Link href={url} className="botao-mini-neutro mr-2">conferir</Link>
                      {admin && c && (
                        <form action={aprovar.bind(null, "contrato_medicoes", m.id, c.obra_id)} className="inline">
                          <button className="botao !px-2 !py-1 text-xs">Aprovar</button>
                        </form>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
