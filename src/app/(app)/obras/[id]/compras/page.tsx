import Link from "next/link";
import { dataBr, reais } from "@/lib/formato";
import { garantirApropriacoes } from "@/lib/apropriacoes";
import { exigirEmpresa } from "@/lib/sessao";
import { NovaCotacao, type EtapaOrc } from "./nova-cotacao";

type Cotacao = {
  id: string;
  numero: number;
  titulo: string;
  data: string;
  status: "aberta" | "pedido" | "cancelada";
  aprovado_em?: string | null;
  tipo?: string;
  cotacao_propostas: { id: string }[];
  pedidos: Ped[] | Ped | null;
};
type Ped = { total: number; status: string; aprovado_em?: string | null; fornecedores: { nome: string } | null };

const SITUACAO: Record<string, { nome: string; cor: string }> = {
  aberta: { nome: "Cotando", cor: "bg-amber-100 text-amber-800" },
  emitido: { nome: "Pedido emitido", cor: "bg-sky-100 text-sky-800" },
  recebido: { nome: "Recebido", cor: "bg-emerald-100 text-emerald-800" },
  cancelada: { nome: "Cancelada", cor: "bg-stone-100 text-stone-500" },
  cancelado: { nome: "Cancelado", cor: "bg-stone-100 text-stone-500" },
};

export default async function Compras({ params, searchParams }: PageProps<"/obras/[id]/compras">) {
  const { id } = await params;
  const { nova, excluida } = await searchParams;
  const { supabase, empresaId, pode } = await exigirEmpresa();
  await garantirApropriacoes(supabase, empresaId, id);

  const [{ data }, { data: ultima }, { data: apropriacoes }, { data: grupos }, { data: fornecedores }, { data: etapasOrc }] = await Promise.all([
    supabase
      .from("cotacoes")
      .select("*, cotacao_propostas(id), pedidos(*, fornecedores(nome))")
      .eq("obra_id", id)
      .order("numero", { ascending: false }),
    supabase.from("cotacoes").select("numero").order("numero", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("apropriacoes").select("id, nome, etapa_id").eq("obra_id", id).order("nome"),
    supabase.from("grupos").select("id, nome").order("ordem").order("nome"),
    supabase.from("fornecedores").select("nome").order("nome"),
    supabase
      .from("etapas")
      .select("id, nome, orcamento_itens(id, descricao, quantidade, unidade, tipo, ordem)")
      .eq("obra_id", id)
      .order("ordem"),
  ]);
  const orcamento: EtapaOrc[] = (etapasOrc ?? []).map((e) => ({
    id: e.id,
    nome: e.nome,
    itens: ((e.orcamento_itens ?? []) as { id: string; descricao: string; quantidade: number; unidade: string | null; tipo: string; ordem: number }[])
      .sort((a, b) => a.ordem - b.ordem)
      .map((i) => ({ ...i, quantidade: Number(i.quantidade) })),
  }));
  const cotacoes = (data ?? []) as unknown as Cotacao[];
  const abrirForm = nova !== undefined || cotacoes.length === 0;

  return (
    <div className="space-y-6">
      {excluida && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">Ordem de compra nº {String(excluida)} excluída.</p>}
      {!pode("compras") ? null : abrirForm ? (
        <NovaCotacao
          obraId={id}
          proximoNumero={(ultima?.numero ?? 0) + 1}
          apropriacoes={apropriacoes ?? []}
          grupos={grupos ?? []}
          fornecedores={(fornecedores ?? []).map((f) => f.nome)}
          orcamento={orcamento}
        />
      ) : (
        <Link href={`/obras/${id}/compras?nova`} className="botao">+ Nova cotação</Link>
      )}

      {cotacoes.length > 0 && (
        <section className="cartao overflow-x-auto">
          <h2 className="mb-2 font-semibold">Cotações e pedidos</h2>
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Data</th>
                <th>Descrição</th>
                <th>Situação</th>
                <th>Fornecedor</th>
                <th className="text-right">Valor do pedido</th>
              </tr>
            </thead>
            <tbody>
              {cotacoes.map((c) => {
                const ped = Array.isArray(c.pedidos) ? c.pedidos[0] : c.pedidos;
                const sit = SITUACAO[ped?.status ?? c.status];
                // null = aguardando o administrador (undefined: banco ainda sem aprovação)
                const aguardando = ped ? ped.aprovado_em === null && ped.status !== "cancelado" : c.aprovado_em === null && c.status !== "cancelada";
                return (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap font-medium">
                      <Link href={`/obras/${id}/compras/${c.id}`} className="underline decoration-stone-300 hover:decoration-amber-500">
                        {ped ? `PED${c.numero}` : `COT${c.numero}`}
                      </Link>
                    </td>
                    <td data-label="Data" className="whitespace-nowrap">{dataBr(c.data)}</td>
                    <td data-label="Descrição">
                      {c.titulo}
                      {c.tipo === "empreiteiro" && (
                        <Link href={`/obras/${id}/empreiteiro/${c.id}`} className="ml-1 rounded bg-violet-100 px-2 py-0.5 text-xs text-violet-800">empreiteiro</Link>
                      )}
                    </td>
                    <td data-label="Situação" className="whitespace-nowrap">
                      <span className={`rounded px-2 py-0.5 text-xs ${sit.cor}`}>{sit.nome}</span>
                      {aguardando && <span className="ml-1 rounded bg-red-100 px-2 py-0.5 text-xs text-red-800">aguardando aprovação</span>}
                    </td>
                    <td data-label="Fornecedor">{ped?.fornecedores?.nome ?? <span className="text-xs text-stone-500">{c.cotacao_propostas.length} cotando</span>}</td>
                    <td data-label="Valor do pedido" className="text-right tabular-nums">{ped ? reais(ped.total) : ""}</td>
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
