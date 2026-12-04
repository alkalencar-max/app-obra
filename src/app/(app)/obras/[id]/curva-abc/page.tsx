import Link from "next/link";
import { hojeBr } from "@/lib/campos";
import { dataBr, porcento, reais } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { BotaoImprimir } from "../compras/[cot]/imprimir";
import { Assinatura } from "../compras/[cot]/pedido/folha";
import { curvaAbc, LIMITE_A, LIMITE_B, type Classe } from "./calculo";

const VISOES = [
  { valor: "etapa", nome: "Por etapa" },
  { valor: "item", nome: "Por item do orçamento" },
] as const;
type Visao = (typeof VISOES)[number]["valor"];

const COR: Record<Classe, string> = { A: "bg-[#f47230]", B: "bg-[#f2a600]", C: "bg-[#257de0]" };
const FUNDO: Record<Classe, string> = { A: "bg-orange-50", B: "bg-amber-50", C: "" };
const num = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

export async function generateMetadata({ params }: PageProps<"/obras/[id]/curva-abc">) {
  const { id } = await params;
  const { supabase } = await exigirEmpresa();
  const { data: o } = await supabase.from("obras").select("nome").eq("id", id).maybeSingle();
  return { title: o ? `Curva ABC - ${o.nome}` : "Curva ABC" };
}

// Curva ABC (Pareto) do orçamento: o que pesa mais no custo, com % e % acumulado e classes A/B/C.
export default async function CurvaAbc({ params, searchParams }: PageProps<"/obras/[id]/curva-abc">) {
  const { id } = await params;
  const visao: Visao = (await searchParams).por === "item" ? "item" : "etapa";
  const { supabase, empresaId } = await exigirEmpresa();
  const [{ data: obra }, { data: etapas }, { data: itens }, logos] = await Promise.all([
    supabase.from("obras").select("nome, endereco").eq("id", id).maybeSingle(),
    supabase.from("etapas").select("id, nome, valor_orcado").eq("obra_id", id).order("ordem").order("nome"),
    supabase.from("orcamento_itens").select("etapa_id, descricao, unidade, quantidade, custo_unitario, total").eq("obra_id", id).order("ordem"),
    carregarLogos(supabase, empresaId, id),
  ]);
  const nomeEtapa = new Map((etapas ?? []).map((e) => [e.id as string, e.nome as string]));

  // Por item: soma o mesmo item (descrição + unidade) que aparece em mais de uma etapa.
  const grupos = new Map<string, { nome: string; unidade: string; quantidade: number; valor: number; etapas: Set<string> }>();
  for (const i of itens ?? []) {
    const chave = `${String(i.descricao).trim().toLowerCase()}|${(i.unidade ?? "").trim().toLowerCase()}`;
    const g = grupos.get(chave) ?? { nome: String(i.descricao).trim(), unidade: i.unidade ?? "", quantidade: 0, valor: 0, etapas: new Set<string>() };
    g.quantidade += Number(i.quantidade);
    g.valor += Number(i.total);
    g.etapas.add(nomeEtapa.get(i.etapa_id) ?? "");
    grupos.set(chave, g);
  }

  const linhas =
    visao === "etapa"
      ? curvaAbc((etapas ?? []).map((e) => ({ nome: e.nome as string, valor: Number(e.valor_orcado), detalhe: "", unidade: "", quantidade: 0 })))
      : curvaAbc([...grupos.values()].map((g) => ({ nome: g.nome, valor: g.valor, unidade: g.unidade, quantidade: g.quantidade, detalhe: g.etapas.size > 1 ? `${g.etapas.size} etapas` : [...g.etapas][0] })));
  const total = linhas.reduce((s, l) => s + l.valor, 0);
  const classes = (["A", "B", "C"] as Classe[]).map((c) => {
    const doGrupo = linhas.filter((l) => l.classe === c);
    const valor = doGrupo.reduce((s, l) => s + l.valor, 0);
    return { classe: c, qtd: doGrupo.length, valor, pct: total ? valor / total : 0, pctQtd: linhas.length ? doGrupo.length / linhas.length : 0 };
  });
  const maior = linhas[0]?.pct ?? 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Link href={`/obras/${id}/orcamento`} className="botao-mini-neutro">← Orçamento</Link>
        {VISOES.map((v) => (
          <Link
            key={v.valor}
            href={`/obras/${id}/curva-abc${v.valor === "item" ? "?por=item" : ""}`}
            aria-current={visao === v.valor ? "page" : undefined}
            className={visao === v.valor ? "botao-mini font-semibold" : "botao-mini-neutro"}
          >
            {v.nome}
          </Link>
        ))}
        <span className="ml-auto" />
        <BotaoImprimir rotulo="Imprimir curva ABC / PDF" />
      </div>

      <CabecalhoLogos logos={logos} titulo="Curva ABC do orçamento" />
      <section className="cartao space-y-4 print:border-0 print:p-0">
        <div className="cartao-cab flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-lg font-bold">Curva ABC · {visao === "etapa" ? "por etapa" : "por item do orçamento"}</h2>
          <span className="text-sm">Emitido em {dataBr(hojeBr())}</span>
        </div>
        <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
          <div><dt className="inline text-stone-500">Obra: </dt><dd className="inline font-medium">{obra?.nome}{obra?.endereco ? ` · ${obra.endereco}` : ""}</dd></div>
          <div><dt className="inline text-stone-500">Critério: </dt><dd className="inline font-medium">A até {porcento(LIMITE_A)} do custo acumulado, B até {porcento(LIMITE_B)}, C o restante</dd></div>
        </dl>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:grid-cols-4">
          <div className="kpi kpi-forte print:py-1">
            <p>Custo total orçado</p>
            <p>{reais(total)}</p>
            <p className="text-xs">{linhas.length} {visao === "etapa" ? "etapas" : "itens"} com valor</p>
          </div>
          {classes.map((c) => (
            <div key={c.classe} className={`kpi print:py-1 ${c.classe === "A" ? "border-l-[#f47230]" : c.classe === "B" ? "border-l-[#f2a600]" : "border-l-[#257de0]"}`}>
              <p>Classe {c.classe} · {c.qtd} {visao === "etapa" ? (c.qtd === 1 ? "etapa" : "etapas") : c.qtd === 1 ? "item" : "itens"} ({porcento(c.pctQtd)})</p>
              <p>{reais(c.valor)}</p>
              <p className="text-xs text-stone-500">{porcento(c.pct)} do custo</p>
            </div>
          ))}
        </div>
      </section>

      <section className="cartao overflow-x-auto print:overflow-visible print:border-0 print:p-0">
        {linhas.length ? (
          <table className="tabela tabela-cartoes min-w-[760px] text-sm print:min-w-0 print:text-[10px] print:[&_td]:px-1 print:[&_td]:py-0.5 print:[&_th]:px-1 print:[&_th]:text-[9px]">
            <thead>
              <tr>
                <th>Nº</th>
                <th>{visao === "etapa" ? "Etapa" : "Item"}</th>
                {visao === "item" && <th>Etapa</th>}
                {visao === "item" && <th className="text-right">Quant.</th>}
                {visao === "item" && <th>Und.</th>}
                <th className="text-right">Valor</th>
                <th className="text-right">%</th>
                <th className="w-[18%]"><span className="sr-only">Peso</span></th>
                <th className="text-right !bg-amber-500 !text-stone-950">% acumulado</th>
                <th className="text-center !bg-amber-500 !text-stone-950">Classe</th>
              </tr>
            </thead>
            <tbody>
              {linhas.map((l, k) => (
                <tr key={k} className={FUNDO[l.classe]}>
                  <td data-label="Nº">{k + 1}</td>
                  <td className="font-medium">{l.nome}</td>
                  {visao === "item" && <td data-label="Etapa" className="text-stone-600">{l.detalhe}</td>}
                  {visao === "item" && <td data-label="Quant." className="text-right tabular-nums">{num(l.quantidade ?? 0)}</td>}
                  {visao === "item" && <td data-label="Und.">{l.unidade}</td>}
                  <td data-label="Valor" className="text-right tabular-nums">{reais(l.valor)}</td>
                  <td data-label="%" className="text-right tabular-nums">{porcento(l.pct)}</td>
                  <td className="max-sm:hidden">
                    <div className={`h-2.5 rounded-sm ${COR[l.classe]} print:[print-color-adjust:exact]`} style={{ width: `${Math.max(2, (l.pct / maior) * 100)}%` }} />
                  </td>
                  <td data-label="% acumulado" className="text-right font-semibold tabular-nums">{porcento(l.acumulado)}</td>
                  <td data-label="Classe" className="text-center">
                    <span className={`inline-block w-6 rounded font-bold text-white ${COR[l.classe]} print:[print-color-adjust:exact]`}>{l.classe}</span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td colSpan={visao === "item" ? 5 : 2}>Total geral</td>
                <td data-label="Valor" className="text-right tabular-nums">{reais(total)}</td>
                <td data-label="%" className="text-right tabular-nums">{porcento(1)}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="text-sm text-stone-600">Cadastre ou importe o orçamento primeiro: a curva ABC ordena as etapas e itens pelo valor orçado.</p>
        )}
      </section>

      <Assinatura assinatura={logos.assinatura} className="hidden print:flex" />
    </div>
  );
}
