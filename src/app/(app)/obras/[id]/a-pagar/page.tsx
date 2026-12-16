import Link from "next/link";
import { hojeBr } from "@/lib/campos";
import { dataBr, reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { marcarPago } from "../acoes";
import { medicoesParaConfirmar } from "../contratos/para-confirmar";
import { ConciliarExtrato } from "./conciliar";
import { ConfirmarMedicao } from "./confirmar-medicao";
import { CopiarLinha } from "./copiar-linha";

type Conta = {
  id: string;
  data: string;
  vencimento: string | null;
  valor: number;
  descricao: string;
  linha_digitavel: string | null;
  fornecedores: { nome: string; chave_pix: string | null } | null;
  pedidos: { cotacao_id: string; status: string } | null;
};

// Contas a pagar da obra, por vencimento: vencidas, desta semana e depois.
export default async function APagar({ params }: PageProps<"/obras/[id]/a-pagar">) {
  const { id } = await params;
  const { supabase } = await exigirEmpresa();
  const { data } = await supabase
    .from("lancamentos")
    .select("id, data, vencimento, valor, descricao, linha_digitavel, fornecedores(nome, chave_pix), pedidos(cotacao_id, status)")
    .eq("obra_id", id)
    .eq("status", "a_pagar")
    .order("vencimento", { ascending: true, nullsFirst: false })
    .order("data");
  const contas = (data ?? []) as unknown as Conta[];

  // Medições de contrato aprovadas que ainda não foram para A pagar: confirmar aqui.
  const [medicoes, { data: apropriacoes }, { data: gruposLanc }] = await Promise.all([
    medicoesParaConfirmar(supabase, id),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
    supabase.from("grupos").select("id, nome").order("ordem").order("nome"),
  ]);
  const grupoEmpreiteiro = (gruposLanc ?? []).find((g) => g.nome.includes("EMPREITEIRO"))?.id ?? "";

  const hoje = hojeBr();
  const [a, m, d] = hoje.split("-").map(Number);
  const semana = new Date(Date.UTC(a, m - 1, d + 7)).toISOString().slice(0, 10);
  const venc = (c: Conta) => c.vencimento ?? c.data;
  const grupos = [
    { nome: "Vencidas", cor: "text-red-600", borda: "border-l-red-600", faixa: "border-b-red-500", lista: contas.filter((c) => venc(c) < hoje) },
    { nome: "Próximos 7 dias", cor: "text-amber-700", borda: "border-l-amber-500", faixa: "border-b-amber-500", lista: contas.filter((c) => venc(c) >= hoje && venc(c) <= semana) },
    { nome: "Depois", cor: "text-stone-700", borda: "border-l-stone-400", faixa: "border-b-stone-400", lista: contas.filter((c) => venc(c) > semana) },
  ];
  const total = contas.reduce((s, c) => s + Number(c.valor), 0);

  const secaoMedicoes = medicoes.length > 0 && (
    <section className="cartao overflow-x-auto border-l-4 border-l-amber-500">
      <h2 className="border-b-amber-500">Medições de contrato para confirmar</h2>
      <p className="mb-2 text-sm text-stone-600">
        Boletins aprovados que ainda não estão em A pagar ({reais(medicoes.reduce((s, m) => s + m.liquido, 0))}). Confirme o vencimento: o valor líquido entra em A pagar como serviços do empreiteiro, dividido pela etapa/apropriação de cada item do contrato, e depois de pago entra no custo total da obra.
      </p>
      <table className="tabela tabela-cartoes">
        <thead>
          <tr><th>Nº</th><th>Empreiteiro</th><th className="text-right">Líquido</th><th colSpan={3}></th></tr>
        </thead>
        <tbody>
          {medicoes.map((m) => (
            <ConfirmarMedicao key={m.id} obraId={id} m={m} apropriacoes={apropriacoes ?? []} grupoPadrao={grupoEmpreiteiro} hoje={hoje} />
          ))}
        </tbody>
      </table>
    </section>
  );

  if (contas.length === 0)
    return (
      <div className="space-y-4">
        {secaoMedicoes}
        <p className="cartao text-sm text-stone-600">Nada a pagar nesta obra. As parcelas aparecem aqui quando você gera um pedido em Compras ou confirma uma medição de contrato.</p>
      </div>
    );

  return (
    <div className="space-y-4">
      {secaoMedicoes}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {grupos.map((g) => (
          <div key={g.nome} className={`kpi ${g.borda}`}>
            <p>{g.nome}</p>
            <p className={g.lista.length ? g.cor : "text-stone-400"}>{reais(g.lista.reduce((s, c) => s + Number(c.valor), 0))}</p>
          </div>
        ))}
        <div className="kpi kpi-forte">
          <p>Total a pagar</p>
          <p>{reais(total)}</p>
        </div>
      </div>

      {grupos.filter((g) => g.lista.length).map((g) => (
        <section key={g.nome} className="cartao overflow-x-auto">
          <h2 className={g.faixa}>{g.nome}</h2>
          <table className="tabela tabela-cartoes">
            <thead>
              <tr>
                <th>Vencimento</th>
                <th>Fornecedor</th>
                <th>Descrição</th>
                <th className="text-right">Valor</th>
                <th>Entrega</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {g.lista.map((c) => (
                <tr key={c.id}>
                  <td data-label="Vencimento" className="whitespace-nowrap">{dataBr(venc(c))}</td>
                  <td>
                    {c.fornecedores?.nome}
                    {c.fornecedores?.chave_pix && <span className="block text-xs text-stone-500">PIX {c.fornecedores.chave_pix}</span>}
                  </td>
                  <td data-label="Descrição">
                    {c.pedidos ? <Link href={`/obras/${id}/compras/${c.pedidos.cotacao_id}/pedido`} className="underline decoration-stone-300">{c.descricao}</Link> : c.descricao}
                    {c.linha_digitavel && <CopiarLinha linha={c.linha_digitavel} />}
                  </td>
                  <td data-label="Valor" className="whitespace-nowrap text-right tabular-nums">{reais(c.valor)}</td>
                  <td data-label="Entrega" className="text-xs">{c.pedidos ? (c.pedidos.status === "recebido" ? <span className="text-emerald-700">✓ recebido</span> : <span className="text-stone-500">aguardando</span>) : ""}</td>
                  <td data-label="" className="text-right">
                    <form action={marcarPago.bind(null, id)} className="whitespace-nowrap">
                      <input type="hidden" name="id" value={c.id} />
                      <Link href={`/obras/${id}/lancamentos/${c.id}?voltar=a-pagar`} className="botao-mini-neutro mr-1">editar</Link>
                      <button className="botao-mini-ok">marcar pago</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
      <ConciliarExtrato
        obraId={id}
        contas={contas.map((c) => ({ id: c.id, valor: Number(c.valor), vencimento: venc(c), nome: [c.fornecedores?.nome, c.descricao].filter(Boolean).join(" · ") }))}
      />
    </div>
  );
}
