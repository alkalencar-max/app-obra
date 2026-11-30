import Link from "next/link";
import { notFound } from "next/navigation";
import { dataBr, porcento, reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { atualizarContrato, excluirItemContrato, novaMedicao, salvarItemContrato } from "../acoes";
import { montarBoletim, type ItemContrato, type Medicao } from "../calculo";

const num = (v: number, casas = 4) => v.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: casas });
const grade = "grid grid-cols-[2.5rem_1fr_4rem_6rem_7rem_7.5rem_5.5rem] items-center gap-1 px-2 py-1";

export default async function ContratoPagina({ params }: PageProps<"/obras/[id]/contratos/[contrato]">) {
  const { id, contrato: contratoId } = await params;
  const { supabase } = await exigirEmpresa();

  const [{ data: contrato }, { data: itens }, { data: medicoes }, { data: quantidades }, { data: apropriacoes }] = await Promise.all([
    supabase.from("contratos").select("id, numero, empreiteiro, objeto, retencao_pct, apropriacao_id, status").eq("id", contratoId).eq("obra_id", id).maybeSingle(),
    supabase.from("contrato_itens").select("id, ordem, descricao, unidade, quantidade, preco_unitario, total").eq("contrato_id", contratoId).order("ordem"),
    supabase.from("contrato_medicoes").select("id, numero, periodo_inicio, periodo_fim, obs, lancamento_id").eq("contrato_id", contratoId).order("numero"),
    supabase.from("contrato_medicao_itens").select("medicao_id, item_id, quantidade, contrato_medicoes!inner(contrato_id)").eq("contrato_medicoes.contrato_id", contratoId),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
  ]);
  if (!contrato) notFound();

  const lista = (itens ?? []) as ItemContrato[];
  const meds = (medicoes ?? []) as Medicao[];
  const qtds = (quantidades ?? []) as { medicao_id: string; item_id: string; quantidade: number }[];
  const totalContrato = lista.reduce((s, i) => s + Number(i.total), 0);
  const resumoMed = meds.map((m) => ({ ...m, ...montarBoletim(lista, meds, qtds, m.id) }));
  const medido = resumoMed.at(-1)?.acumulado ?? 0;
  const ret = Number(contrato.retencao_pct);

  return (
    <div className="space-y-6">
      <Link href={`/obras/${id}/contratos`} className="text-sm underline">← Contratos</Link>

      <section className="cartao space-y-3">
        <h2>Contrato {String(contrato.numero).padStart(2, "0")} · {contrato.empreiteiro}</h2>
        <div className="grid gap-2 sm:grid-cols-4">
          <Numero rotulo="Valor contratado" valor={reais(totalContrato)} />
          <Numero rotulo="Medido acumulado" valor={reais(medido)} />
          <Numero rotulo="% executado" valor={totalContrato > 0 ? porcento(medido / totalContrato) : "—"} />
          <Numero rotulo="Saldo a medir" valor={reais(totalContrato - medido)} />
        </div>
        <details>
          <summary className="cursor-pointer text-sm text-stone-600">Editar dados do contrato</summary>
          <form action={atualizarContrato.bind(null, id, contratoId)} className="mt-3 grid gap-3 sm:grid-cols-6">
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="empreiteiro">Empreiteiro</label>
              <input className="campo" id="empreiteiro" name="empreiteiro" defaultValue={contrato.empreiteiro} required />
            </div>
            <div className="sm:col-span-4">
              <label className="rotulo" htmlFor="objeto">Objeto</label>
              <input className="campo" id="objeto" name="objeto" defaultValue={contrato.objeto} required />
            </div>
            <div>
              <label className="rotulo" htmlFor="retencao_pct">Retenção (%)</label>
              <input className="campo" id="retencao_pct" name="retencao_pct" inputMode="decimal" defaultValue={num(ret, 2)} />
            </div>
            <div className="sm:col-span-2">
              <label className="rotulo" htmlFor="apropriacao_id">Apropriação</label>
              <select className="campo" id="apropriacao_id" name="apropriacao_id" defaultValue={contrato.apropriacao_id ?? ""}>
                <option value="">—</option>
                {(apropriacoes ?? []).map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            </div>
            <div>
              <label className="rotulo" htmlFor="status">Situação</label>
              <select className="campo" id="status" name="status" defaultValue={contrato.status}>
                <option value="ativo">Ativo</option>
                <option value="encerrado">Encerrado</option>
              </select>
            </div>
            <div className="flex items-end sm:col-span-2">
              <button className="botao">Salvar contrato</button>
            </div>
          </form>
        </details>
      </section>

      <section className="cartao overflow-x-auto">
        <h2>Planilha do contrato (itens e preços)</h2>
        <div className="min-w-[760px] text-sm">
          <div className={`${grade} border-b border-stone-200 text-xs font-semibold text-stone-600`}>
            <span>Item</span><span>Descrição</span><span>Und.</span><span className="text-right">Quant.</span><span className="text-right">Preço unit.</span><span className="text-right">Total</span><span />
          </div>
          {lista.map((i, n) => (
            <form key={i.id} action={salvarItemContrato.bind(null, id, contratoId)} className={`${grade} border-b border-stone-100`}>
              <input type="hidden" name="id" value={i.id} />
              <span className="text-stone-500">{n + 1}</span>
              <input className="rounded border border-transparent px-1 py-0.5 hover:border-stone-200 focus:border-amber-500" name="descricao" defaultValue={i.descricao} aria-label="Descrição" />
              <input className="rounded border border-transparent px-1 py-0.5 hover:border-stone-200" name="unidade" defaultValue={i.unidade ?? ""} aria-label="Unidade" />
              <input className="rounded border border-transparent px-1 py-0.5 text-right tabular-nums hover:border-stone-200" name="quantidade" defaultValue={num(Number(i.quantidade))} aria-label="Quantidade" />
              <input className="rounded border border-transparent px-1 py-0.5 text-right tabular-nums hover:border-stone-200" name="preco_unitario" defaultValue={Number(i.preco_unitario).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false })} aria-label="Preço unitário" />
              <span className="text-right tabular-nums">{reais(i.total)}</span>
              <span className="flex justify-end gap-2 text-xs">
                <button className="text-amber-700 underline">salvar</button>
                <button formAction={excluirItemContrato.bind(null, id, contratoId)} className="text-stone-400 hover:text-red-600" title="Excluir item">×</button>
              </span>
            </form>
          ))}
          <form action={salvarItemContrato.bind(null, id, contratoId)} className={`${grade} bg-stone-50`}>
            <span className="text-stone-400">+</span>
            <input className="campo py-1" name="descricao" placeholder="Novo item: ex.: ALVENARIA DE VEDAÇÃO" aria-label="Descrição do novo item" required />
            <input className="campo py-1" name="unidade" placeholder="m²" aria-label="Unidade" />
            <input className="campo py-1 text-right" name="quantidade" placeholder="qtd" aria-label="Quantidade" />
            <input className="campo py-1 text-right" name="preco_unitario" placeholder="R$" aria-label="Preço unitário" />
            <span />
            <button className="botao py-1 text-xs">+ incluir</button>
          </form>
          <div className={`${grade} font-semibold`}>
            <span /><span>Total do contrato</span><span /><span /><span /><span className="text-right tabular-nums">{reais(totalContrato)}</span><span />
          </div>
        </div>
      </section>

      <section className="cartao overflow-x-auto">
        <h2>Medições</h2>
        {resumoMed.length > 0 ? (
          <table className="tabela min-w-[720px]">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Período</th>
                <th className="text-right">Valor da medição</th>
                <th className="text-right">Retenção</th>
                <th className="text-right">Líquido</th>
                <th className="text-right">Acumulado</th>
                <th>Financeiro</th>
              </tr>
            </thead>
            <tbody>
              {resumoMed.map((m) => {
                const r = Math.round(m.bruto * ret) / 100;
                return (
                  <tr key={m.id}>
                    <td><Link href={`/obras/${id}/contratos/${contratoId}/${m.id}`} className="font-medium underline">Medição {String(m.numero).padStart(2, "0")}</Link></td>
                    <td>{m.periodo_inicio ? `${dataBr(m.periodo_inicio)} a ` : ""}{dataBr(m.periodo_fim)}</td>
                    <td className="text-right tabular-nums">{reais(m.bruto)}</td>
                    <td className="text-right tabular-nums">{reais(r)}</td>
                    <td className="text-right tabular-nums">{reais(m.bruto - r)}</td>
                    <td className="text-right tabular-nums">{reais(m.acumulado)}</td>
                    <td>{m.lancamento_id ? <span className="text-emerald-700">✓ em A pagar</span> : <span className="text-stone-400">—</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-stone-600">Nenhuma medição ainda.{lista.length === 0 && " Cadastre os itens do contrato acima antes."}</p>
        )}
        {lista.length > 0 && (
          <form action={novaMedicao.bind(null, id, contratoId)} className="mt-3">
            <button className="botao">+ Nova medição</button>
          </form>
        )}
      </section>
    </div>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2">
      <p className="text-xs text-stone-600">{rotulo}</p>
      <p className="text-lg font-bold tabular-nums">{valor}</p>
    </div>
  );
}
