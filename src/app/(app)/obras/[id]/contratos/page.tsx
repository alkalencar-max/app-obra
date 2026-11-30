import Link from "next/link";
import { porcento, reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { NovoContrato } from "./novo-contrato";

export default async function Contratos({ params, searchParams }: PageProps<"/obras/[id]/contratos">) {
  const { id } = await params;
  const { novo } = await searchParams;
  const { supabase } = await exigirEmpresa();

  const [{ data: contratos }, { data: itens }, { data: medidos }, { data: apropriacoes }, { data: fornecedores }] = await Promise.all([
    supabase.from("contratos").select("id, numero, empreiteiro, objeto, retencao_pct, status, contrato_medicoes(numero)").eq("obra_id", id).order("numero"),
    supabase.from("contrato_itens").select("id, contrato_id, preco_unitario, total, contratos!inner(obra_id)").eq("contratos.obra_id", id),
    supabase.from("contrato_medicao_itens").select("item_id, quantidade, contrato_medicoes!inner(contratos!inner(obra_id))").eq("contrato_medicoes.contratos.obra_id", id),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
    supabase.from("fornecedores").select("nome").order("nome"),
  ]);

  const precoItem = new Map((itens ?? []).map((i) => [i.id as string, { contrato: i.contrato_id as string, preco: Number(i.preco_unitario) }]));
  const totalDe = (c: string) => (itens ?? []).filter((i) => i.contrato_id === c).reduce((s, i) => s + Number(i.total), 0);
  const medidoDe = (c: string) =>
    (medidos ?? []).reduce((s, m) => {
      const it = precoItem.get(m.item_id as string);
      return it?.contrato === c ? s + Number(m.quantidade) * it.preco : s;
    }, 0);
  const lista = contratos ?? [];
  const abrirForm = novo !== undefined || lista.length === 0;

  return (
    <div className="space-y-6">
      <p className="text-sm text-stone-600">
        Aqui ficam os contratos com empreiteiros e os boletins de medição de cada um (o que foi executado no período, acumulado e saldo).
        É separado da medição de custo da obra (BM01, BM02…), que continua nos Lançamentos.
      </p>
      {abrirForm ? (
        <NovoContrato obraId={id} apropriacoes={apropriacoes ?? []} empreiteiros={(fornecedores ?? []).map((f) => f.nome)} />
      ) : (
        <Link href={`/obras/${id}/contratos?novo`} className="botao">+ Novo contrato</Link>
      )}

      {lista.length > 0 && (
        <section className="cartao overflow-x-auto">
          <h2>Contratos</h2>
          <table className="tabela min-w-[720px]">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Empreiteiro</th>
                <th>Objeto</th>
                <th className="text-right">Contratado</th>
                <th className="text-right">Medido</th>
                <th className="text-right">%</th>
                <th className="text-right">Saldo</th>
                <th>Medições</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => {
                const total = totalDe(c.id);
                const medido = medidoDe(c.id);
                return (
                  <tr key={c.id} className={c.status === "encerrado" ? "text-stone-400" : ""}>
                    <td>{String(c.numero).padStart(2, "0")}</td>
                    <td><Link href={`/obras/${id}/contratos/${c.id}`} className="font-medium underline">{c.empreiteiro}</Link></td>
                    <td>{c.objeto}{c.status === "encerrado" && " (encerrado)"}</td>
                    <td className="text-right tabular-nums">{reais(total)}</td>
                    <td className="text-right tabular-nums">{reais(medido)}</td>
                    <td className="text-right tabular-nums">{total > 0 ? porcento(medido / total) : "—"}</td>
                    <td className="text-right tabular-nums">{reais(total - medido)}</td>
                    <td>{(c.contrato_medicoes ?? []).length}</td>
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
