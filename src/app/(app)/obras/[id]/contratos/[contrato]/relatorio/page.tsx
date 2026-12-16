import Link from "next/link";
import { notFound } from "next/navigation";
import { hojeBr } from "@/lib/campos";
import { dataBr, porcento, reais } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { BotaoImprimir } from "../../../compras/[cot]/imprimir";
import { Assinatura } from "../../../compras/[cot]/pedido/folha";
import { ColunasMedicao } from "../../../graficos";
import { montarBoletim, resumoContrato, type ItemContrato, type Medicao } from "../../calculo";

const n2 = (n: number) => String(n).padStart(2, "0");
const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

async function carregar(contratoId: string, obraId: string) {
  const { supabase, empresaNome, empresaId } = await exigirEmpresa();
  const [{ data: contrato }, { data: itens }, { data: medicoes }, { data: quantidades }, { data: obra }, logos] = await Promise.all([
    supabase.from("contratos").select("id, numero, empreiteiro, objeto, retencao_pct, imposto_pct, nf_pct, inicio, apropriacao_id, status").eq("id", contratoId).eq("obra_id", obraId).maybeSingle(),
    supabase.from("contrato_itens").select("id, ordem, descricao, unidade, quantidade, preco_unitario, total, previsto").eq("contrato_id", contratoId).order("ordem"),
    supabase.from("contrato_medicoes").select("*").eq("contrato_id", contratoId).order("numero"),
    supabase.from("contrato_medicao_itens").select("medicao_id, item_id, quantidade, contrato_medicoes!inner(contrato_id)").eq("contrato_medicoes.contrato_id", contratoId),
    supabase.from("obras").select("nome, endereco").eq("id", obraId).maybeSingle(),
    carregarLogos(supabase, empresaId, obraId),
  ]);
  return { contrato, itens: (itens ?? []) as ItemContrato[], medicoes: (medicoes ?? []) as Medicao[], quantidades: (quantidades ?? []) as { medicao_id: string; item_id: string; quantidade: number }[], obra, logos, empresaNome };
}

// Nome do arquivo ao salvar em PDF: "Relatório de medição - Contrato 01 - Empreiteiro".
export async function generateMetadata({ params }: PageProps<"/obras/[id]/contratos/[contrato]/relatorio">) {
  const { id, contrato } = await params;
  const { supabase } = await exigirEmpresa();
  const { data: c } = await supabase.from("contratos").select("numero, empreiteiro").eq("id", contrato).eq("obra_id", id).maybeSingle();
  return { title: c ? `Relatório de medição - Contrato ${n2(c.numero)} - ${c.empreiteiro}` : "Relatório de medição" };
}

// Relatório de medição do contrato: resumo de todas as medições e o avanço de cada item, pronto para imprimir / PDF.
export default async function RelatorioContrato({ params }: PageProps<"/obras/[id]/contratos/[contrato]/relatorio">) {
  const { id, contrato: contratoId } = await params;
  const { contrato, itens, medicoes, quantidades, obra, logos, empresaNome } = await carregar(contratoId, id);
  if (!contrato) notFound();

  const painel = resumoContrato(contrato, itens, medicoes, quantidades);
  const ret = Number(contrato.retencao_pct);
  const imp = Number(contrato.imposto_pct);
  const nf = Number(contrato.nf_pct ?? 100);
  // Uma coluna por medição na planilha de itens (% medido em cada uma); com muitas medições, só o acumulado.
  const porMedicao = medicoes.length <= 10;
  const boletins = medicoes.map((m) => montarBoletim(itens, medicoes, quantidades, m.id));
  const final = boletins.at(-1);
  const linhas = itens.map((i, k) => {
    const qtd = Number(i.quantidade);
    const fim = final?.linhas[k];
    const valorMedido = fim?.valorAcumulado ?? 0;
    return {
      ...i,
      qtd,
      total: Number(i.total),
      pcts: boletins.map((b) => (qtd > 0 ? b.linhas[k].periodo / qtd : 0)),
      pctAcum: fim?.pctAcumulado ?? 0,
      valorMedido,
      saldo: Math.round((Number(i.total) - valorMedido) * 100) / 100,
    };
  });
  const paisagem = medicoes.length > 4;

  return (
    <div className="space-y-4">
      {paisagem && <style>{`@media print { @page { size: A4 landscape; margin: 10mm; } }`}</style>}
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <Link href={`/obras/${id}/contratos/${contratoId}`} className="botao-mini-neutro">← Contrato {n2(contrato.numero)}</Link>
        <span className="ml-auto" />
        <BotaoImprimir rotulo="Imprimir relatório / PDF" />
      </div>

      <CabecalhoLogos logos={logos} titulo="Relatório de medição do contrato" />
      <section className="cartao space-y-4 print:border-0 print:p-0">
        <div className="cartao-cab flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">Relatório de medição · Contrato {n2(contrato.numero)}</h2>
          <span className="text-sm">Emitido em {dataBr(hojeBr())}</span>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
          <div><dt className="inline text-stone-500">Contratante: </dt><dd className="inline font-medium">{empresaNome}</dd></div>
          <div><dt className="inline text-stone-500">Obra: </dt><dd className="inline font-medium">{obra?.nome}{obra?.endereco ? ` · ${obra.endereco}` : ""}</dd></div>
          <div><dt className="inline text-stone-500">Empreiteiro: </dt><dd className="inline font-medium">{contrato.empreiteiro}</dd></div>
          <div><dt className="inline text-stone-500">Objeto: </dt><dd className="inline font-medium">{contrato.objeto}</dd></div>
          {contrato.inicio && <div><dt className="inline text-stone-500">Início: </dt><dd className="inline font-medium">{dataBr(contrato.inicio)}</dd></div>}
          <div><dt className="inline text-stone-500">Medições: </dt><dd className="inline font-medium">{medicoes.length ? `${medicoes.length} (até ${dataBr(medicoes.at(-1)?.periodo_fim)})` : "nenhuma"}</dd></div>
        </dl>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:grid-cols-4">
          <Numero rotulo="Valor do contrato" valor={reais(painel.total)} tom="border-l-stone-400" />
          <Numero rotulo="Total medido (bruto)" valor={reais(painel.medido)} tom="border-l-[#12283f]" />
          <Numero rotulo="% executado" valor={porcento(painel.pct)} tom="border-l-[#12283f]" />
          <Numero rotulo="Saldo a medir" valor={reais(painel.saldo)} tom="border-l-[#c9a96e]" />
          <Numero rotulo={`Retenção técnica (${num(ret)}%)`} valor={reais(painel.retencao)} tom="border-l-[#86693a]" />
          <Numero rotulo={`Impostos retidos (${num(imp)}%${nf < 100 ? ` sobre ${num(nf)}% de NF` : ""})`} valor={reais(painel.imposto)} tom="border-l-[#86693a]" />
          <Numero rotulo="Outros descontos" valor={reais(painel.desconto)} tom="border-l-stone-400" />
          <Numero rotulo="Total líquido das medições" valor={reais(painel.liquido)} tom="kpi-forte" />
        </div>

        {painel.porMedicao.length > 0 && (
          <div>
            <h3 className="mb-1 text-sm font-semibold">Valor bruto por medição</h3>
            <ColunasMedicao medicoes={painel.porMedicao.map((m) => ({ nome: `M${n2(m.numero)}`, valor: m.bruto }))} />
          </div>
        )}
      </section>

      <section className="cartao overflow-x-auto print:overflow-visible print:border-0 print:p-0">
        <h3 className="mb-2 font-semibold">Resumo das medições</h3>
        {painel.porMedicao.length > 0 ? (
          <table className="tabela tabela-cartoes min-w-[760px] text-sm print:min-w-0 print:text-[10px] print:[&_td]:px-1 print:[&_td]:py-0.5 print:[&_th]:px-1 print:[&_th]:text-[9px]">
            <thead>
              <tr>
                <th>Nº</th>
                <th>Período</th>
                <th className="text-right">Bruto</th>
                <th className="text-right">Retenção</th>
                <th className="text-right">Impostos</th>
                <th className="text-right">Descontos</th>
                <th className="text-right">Líquido</th>
                <th className="text-right">Acumulado</th>
                <th className="text-right">% acum.</th>
                <th>Financeiro</th>
              </tr>
            </thead>
            <tbody>
              {painel.porMedicao.map((m) => (
                <tr key={m.id}>
                  <td><Link href={`/obras/${id}/contratos/${contratoId}/${m.id}`} className="font-medium underline print:no-underline">BM{n2(m.numero)}</Link></td>
                  <td data-label="Período">{m.periodo_inicio ? `${dataBr(m.periodo_inicio)} a ` : "até "}{dataBr(m.periodo_fim)}</td>
                  <td data-label="Bruto" className="text-right tabular-nums">{reais(m.bruto)}</td>
                  <td data-label="Retenção" className="text-right tabular-nums">{reais(m.retencao)}</td>
                  <td data-label="Impostos" className="text-right tabular-nums">{reais(m.imposto)}</td>
                  <td data-label="Descontos" className="text-right tabular-nums">{reais(m.desconto)}</td>
                  <td data-label="Líquido" className="text-right font-medium tabular-nums">{reais(m.liquido)}</td>
                  <td data-label="Acumulado" className="text-right tabular-nums">{reais(m.acumulado)}</td>
                  <td data-label="% acum." className="text-right tabular-nums">{painel.total > 0 ? porcento(m.acumulado / painel.total) : "—"}</td>
                  <td data-label="Financeiro">{m.lancamento_id ? "Lançada em A pagar" : "Em aberto"}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td colSpan={2}>Total</td>
                <td data-label="Bruto" className="text-right tabular-nums">{reais(painel.medido)}</td>
                <td data-label="Retenção" className="text-right tabular-nums">{reais(painel.retencao)}</td>
                <td data-label="Impostos" className="text-right tabular-nums">{reais(painel.imposto)}</td>
                <td data-label="Descontos" className="text-right tabular-nums">{reais(painel.desconto)}</td>
                <td data-label="Líquido" className="text-right tabular-nums">{reais(painel.liquido)}</td>
                <td />
                <td data-label="% acum." className="text-right tabular-nums">{porcento(painel.pct)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="text-sm text-stone-600">Nenhuma medição ainda.</p>
        )}
      </section>

      <section className="cartao overflow-x-auto print:overflow-visible print:border-0 print:p-0">
        <h3 className="mb-2 font-semibold">Avanço por item do contrato</h3>
        <table className="tabela tabela-cartoes min-w-[900px] text-sm print:min-w-0 print:text-[9px] print:[&_td]:px-1 print:[&_td]:py-0.5 print:[&_th]:px-1 print:[&_th]:text-[8px]">
          <thead>
            <tr>
              <th>Item</th>
              <th>Descrição</th>
              <th>Und.</th>
              <th className="text-right">Quant.</th>
              <th className="text-right">Valor do item</th>
              {porMedicao && medicoes.map((m) => <th key={m.id} className="text-right">M{n2(m.numero)}</th>)}
              <th className="text-right !bg-amber-500 !text-stone-950">% acum.</th>
              <th className="text-right !bg-amber-500 !text-stone-950">Valor medido</th>
              <th className="text-right">Saldo</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, k) => (
              <tr key={l.id} className={l.pctAcum >= 0.99995 ? "text-stone-500" : ""}>
                <td data-label="Item">{k + 1}</td>
                <td>{l.descricao}</td>
                <td data-label="Und.">{l.unidade}</td>
                <td data-label="Quant." className="text-right tabular-nums">{num(l.qtd)}</td>
                <td data-label="Valor do item" className="text-right tabular-nums">{reais(l.total)}</td>
                {porMedicao && l.pcts.map((p, j) => (
                  <td key={j} data-label={`M${n2(medicoes[j].numero)}`} className="text-right tabular-nums">{p ? porcento(p) : "—"}</td>
                ))}
                <td data-label="% acum." className="bg-amber-50 text-right font-semibold tabular-nums">{porcento(l.pctAcum)}</td>
                <td data-label="Valor medido" className="bg-amber-50 text-right font-semibold tabular-nums">{reais(l.valorMedido)}</td>
                <td data-label="Saldo" className="text-right tabular-nums">{reais(l.saldo)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td colSpan={4}>Total do contrato</td>
              <td data-label="Valor do item" className="text-right tabular-nums">{reais(painel.total)}</td>
              {porMedicao && painel.porMedicao.map((m) => (
                <td key={m.id} data-label={`M${n2(m.numero)}`} className="text-right tabular-nums">{painel.total > 0 ? porcento(m.bruto / painel.total) : "—"}</td>
              ))}
              <td data-label="% acum." className="text-right tabular-nums">{porcento(painel.pct)}</td>
              <td data-label="Valor medido" className="text-right tabular-nums">{reais(painel.medido)}</td>
              <td data-label="Saldo" className="text-right tabular-nums">{reais(painel.saldo)}</td>
            </tr>
          </tfoot>
        </table>
      </section>

      {/* Sai assinado só com todas as medições aprovadas pelo administrador. */}
      <Assinatura aprovado={medicoes.every((m) => m.aprovado_em !== null)} assinatura={logos.assinatura} className="hidden print:flex" />
    </div>
  );
}

function Numero({ rotulo, valor, tom }: { rotulo: string; valor: string; tom: string }) {
  return (
    <div className={`kpi ${tom} print:py-1`}>
      <p>{rotulo}</p>
      <p>{valor}</p>
    </div>
  );
}
