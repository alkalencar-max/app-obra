import Link from "next/link";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { BotaoImprimir } from "../compras/[cot]/imprimir";
import { excluirLinhaQuantitativo, salvarLinhaQuantitativo } from "./acoes";

export const metadata = { title: "Quantitativo" };

// Grupos sugeridos (como a aba "Quantitativo" da planilha).
const GRUPOS = ["ÁREAS CONSTRUÍDAS", "DEMAIS ELEMENTOS", "ESTRUTURA", "ALVENARIA E REVESTIMENTOS", "PISOS", "GERAL"];
const num = (v: number | null | undefined, casas = 2) => (v == null ? "" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas, useGrouping: false }));
const fmt = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

type Linha = {
  id: string; grupo: string; descricao: string; unidade: string | null; vezes: number; comprimento: number | null; largura: number | null; altura: number | null;
  desconto: number; quantidade: number; orcamento_item_id: string | null; cotacao_item_id: string | null; obs: string | null;
};

export default async function Quantitativo({ params }: PageProps<"/obras/[id]/quantitativo">) {
  const { id } = await params;
  const { supabase, empresaId } = await exigirEmpresa();
  const [{ data: obra }, { data: linhas }, { data: etapas }, { data: itens }, { data: cotItens }, logos] = await Promise.all([
    supabase.from("obras").select("area_m2").eq("id", id).single(),
    supabase.from("quantitativo_linhas").select("*").eq("obra_id", id).order("ordem"),
    supabase.from("etapas").select("id, nome").eq("obra_id", id).order("ordem"),
    supabase.from("orcamento_itens").select("id, etapa_id, descricao, unidade, quantidade").eq("obra_id", id).is("cotacao_id", null).order("ordem"),
    supabase.from("cotacao_itens").select("id, descricao, unidade, quantidade, construido, cotacoes!inner(id, numero, obra_id, tipo)").eq("cotacoes.obra_id", id).eq("cotacoes.tipo", "empreiteiro").order("ordem"),
    carregarLogos(supabase, empresaId, id),
  ]);
  const lista = (linhas ?? []) as Linha[];
  const grupos = [...new Set([...lista.map((l) => l.grupo)])];
  const nomeItem = new Map((itens ?? []).map((i) => [i.id as string, i]));
  const nomeCot = new Map((cotItens ?? []).map((i) => [i.id as string, i]));
  const etapaDe = new Map((etapas ?? []).map((e) => [e.id as string, e.nome as string]));

  // Soma por item ligado: é a quantidade que o item recebe.
  const porItem = new Map<string, number>();
  const porCot = new Map<string, number>();
  for (const l of lista) {
    if (l.orcamento_item_id) porItem.set(l.orcamento_item_id, (porItem.get(l.orcamento_item_id) ?? 0) + Number(l.quantidade));
    if (l.cotacao_item_id) porCot.set(l.cotacao_item_id, (porCot.get(l.cotacao_item_id) ?? 0) + Number(l.quantidade));
  }
  // Prova real: área construída do quantitativo x cabeçalho x itens "construído" do empreiteiro.
  const areaQtd = lista.filter((l) => /AREAS? CONSTRU/.test(l.grupo.normalize("NFD").replace(/[̀-ͯ]/g, ""))).reduce((s, l) => s + Number(l.quantidade), 0);
  const areaCab = Number(obra?.area_m2 ?? 0);
  const areaEmp = (cotItens ?? []).filter((i) => i.construido).reduce((s, i) => s + Number(i.quantidade), 0);

  const SelectItem = ({ valor }: { valor: string | null }) => (
    <select className={`w-full rounded border px-1 py-0.5 text-xs ${valor ? "border-emerald-300 bg-emerald-50" : "border-stone-200"}`} name="orcamento_item_id" defaultValue={valor ?? ""} aria-label="Item da EAP">
      <option value="">— item da EAP —</option>
      {(etapas ?? []).map((e) => (
        <optgroup key={e.id} label={e.nome}>
          {(itens ?? []).filter((i) => i.etapa_id === e.id).map((i) => <option key={i.id} value={i.id}>{i.descricao}</option>)}
        </optgroup>
      ))}
    </select>
  );
  const SelectCot = ({ valor }: { valor: string | null }) => (
    <select className={`w-full rounded border px-1 py-0.5 text-xs ${valor ? "border-amber-300 bg-amber-50" : "border-stone-200"}`} name="cotacao_item_id" defaultValue={valor ?? ""} aria-label="Item do empreiteiro">
      <option value="">— item do empreiteiro —</option>
      {(cotItens ?? []).map((i) => <option key={i.id} value={i.id}>COT{(i.cotacoes as unknown as { numero: number }).numero} · {i.descricao}</option>)}
    </select>
  );
  const colunas = "md:grid-cols-[1fr_3.5rem_4.5rem_4.5rem_4.5rem_4.5rem_5rem_3.5rem_11rem_11rem_4.5rem]";
  const Campo = ({ nome, valor, rotulo }: { nome: string; valor: string; rotulo: string }) => (
    <input className="rounded border border-stone-200 px-1 py-0.5 text-right tabular-nums" name={nome} defaultValue={valor} aria-label={rotulo} placeholder={rotulo.slice(0, 4).toLowerCase()} />
  );

  return (
    <div className="space-y-4">
      <CabecalhoLogos logos={logos} titulo="Quantitativo" />
      <div className="flex justify-end print:hidden"><BotaoImprimir /></div>
      <section className="cartao space-y-2 print:hidden">
        <h2>Quantitativo da obra</h2>
        <p className="text-sm text-stone-600">
          Meça aqui uma vez. Cada linha é <strong>vezes × comprimento × largura × altura − desconto</strong> (preencha só as medidas que fazem sentido: área = comprimento × largura; parede = comprimento × altura − vãos).
          Ligue a linha a um <strong>item da EAP</strong> e a quantidade dele no Orçamento passa a ser a soma das linhas ligadas. Ligue a um <strong>item do empreiteiro</strong> (ex.: área construída do térreo) e a cotação e o orçamento do empreiteiro escolhido são atualizados.
        </p>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="kpi"><p>Área construída no quantitativo</p><p>{fmt(areaQtd)} m²</p></div>
        <div className={`kpi ${areaCab && Math.abs(areaCab - areaQtd) > 0.01 ? "border-l-red-500" : ""}`}><p>Área no cabeçalho</p><p>{fmt(areaCab)} m²</p><p className="text-xs text-stone-500">{areaCab ? `diferença ${fmt(areaQtd - areaCab)} m²` : "informe no Cabeçalho"}</p></div>
        <div className={`kpi ${areaEmp && Math.abs(areaEmp - areaQtd) > 0.01 ? "border-l-red-500" : ""}`}><p>Área construída do empreiteiro</p><p>{fmt(areaEmp)} m²</p><p className="text-xs text-stone-500">prova real: diferença {fmt(areaQtd - areaEmp)} m²</p></div>
      </section>

      {[...grupos, ...(grupos.length ? [] : ["ÁREAS CONSTRUÍDAS"])].map((g) => {
        const doGrupo = lista.filter((l) => l.grupo === g);
        return (
          <section key={g} className="cartao space-y-1 text-sm">
            <h2 className="flex items-baseline justify-between">{g}<span className="text-xs font-normal text-stone-500">{doGrupo.length} linhas</span></h2>
            <div className={`grid gap-1 text-xs font-semibold text-stone-500 max-md:hidden ${colunas}`}>
              <span>Descrição</span><span className="text-right">Vezes</span><span className="text-right">Comp.</span><span className="text-right">Larg.</span><span className="text-right">Alt.</span><span className="text-right">Desconto</span><span className="text-right">Quant.</span><span>Und.</span><span>Item da EAP</span><span>Item do empreiteiro</span><span />
            </div>
            {doGrupo.map((l) => (
              <form key={l.id} action={salvarLinhaQuantitativo.bind(null, id)} className={`grid grid-cols-4 items-center gap-1 border-b border-stone-100 py-1 ${colunas}`}>
                <input type="hidden" name="id" value={l.id} />
                <input type="hidden" name="grupo" value={l.grupo} />
                <input className="col-span-4 rounded border border-stone-200 px-1 py-0.5 md:col-span-1" name="descricao" defaultValue={l.descricao} aria-label="Descrição" required />
                <Campo nome="vezes" valor={num(l.vezes, 4)} rotulo="Vezes" />
                <Campo nome="comprimento" valor={num(l.comprimento, 4)} rotulo="Comprimento" />
                <Campo nome="largura" valor={num(l.largura, 4)} rotulo="Largura" />
                <Campo nome="altura" valor={num(l.altura, 4)} rotulo="Altura" />
                <Campo nome="desconto" valor={l.desconto ? num(l.desconto, 4) : ""} rotulo="Desconto (vãos)" />
                <span className="text-right font-semibold tabular-nums">{fmt(Number(l.quantidade))}</span>
                <input className="rounded border border-stone-200 px-1 py-0.5" name="unidade" defaultValue={l.unidade ?? ""} aria-label="Unidade" />
                <span className="col-span-2 md:col-span-1"><SelectItem valor={l.orcamento_item_id} /></span>
                <span className="col-span-2 md:col-span-1"><SelectCot valor={l.cotacao_item_id} /></span>
                <span className="flex justify-end gap-1">
                  <button className="botao-mini">salvar</button>
                  <button formAction={excluirLinhaQuantitativo.bind(null, id)} formNoValidate className="botao-mini-perigo !px-2 !py-0.5" title="Excluir linha">×</button>
                </span>
              </form>
            ))}
            <form action={salvarLinhaQuantitativo.bind(null, id)} className={`grid grid-cols-4 items-center gap-1 rounded bg-stone-50 p-1 print:hidden ${colunas}`}>
              <input type="hidden" name="grupo" value={g} />
              <input className="campo col-span-4 !py-1 md:col-span-1" name="descricao" placeholder="Nova linha (ex.: Sala - parede norte)" aria-label="Descrição" required />
              <Campo nome="vezes" valor="1" rotulo="Vezes" />
              <Campo nome="comprimento" valor="" rotulo="Comprimento" />
              <Campo nome="largura" valor="" rotulo="Largura" />
              <Campo nome="altura" valor="" rotulo="Altura" />
              <Campo nome="desconto" valor="" rotulo="Desconto (vãos)" />
              <span />
              <input className="rounded border border-stone-200 px-1 py-0.5" name="unidade" placeholder="m²" aria-label="Unidade" />
              <span className="col-span-2 md:col-span-1"><SelectItem valor={null} /></span>
              <span className="col-span-2 md:col-span-1"><SelectCot valor={null} /></span>
              <button className="botao !px-2 !py-1 text-xs">+ incluir</button>
            </form>
          </section>
        );
      })}

      <form action={salvarLinhaQuantitativo.bind(null, id)} className="cartao flex flex-wrap items-center gap-2 text-sm print:hidden">
        <span className="font-semibold">Novo grupo:</span>
        <input className="campo !w-56 !py-1 uppercase" name="grupo" list="grupos-qtd" placeholder="Ex.: PISOS" aria-label="Grupo" required />
        <datalist id="grupos-qtd">{GRUPOS.filter((g) => !grupos.includes(g)).map((g) => <option key={g} value={g} />)}</datalist>
        <input className="campo !w-64 !py-1" name="descricao" placeholder="Primeira linha do grupo" aria-label="Descrição" required />
        <input type="hidden" name="vezes" value="1" />
        <button className="botao-secundario !py-1">+ criar grupo</button>
      </form>

      {(porItem.size > 0 || porCot.size > 0) && (
        <section className="cartao text-sm">
          <h2>O que o quantitativo está alimentando</h2>
          <ul className="mt-2 divide-y divide-stone-100">
            {[...porItem].map(([iid, q]) => {
              const it = nomeItem.get(iid);
              return (
                <li key={iid} className="flex flex-wrap justify-between gap-2 py-1">
                  <span><span className="mr-1 rounded bg-emerald-100 px-1 text-[10px] font-semibold text-emerald-800">Orçamento</span>{it ? `${etapaDe.get(it.etapa_id) ?? ""} › ${it.descricao}` : "item excluído"}</span>
                  <span className="tabular-nums">{fmt(q)} {it?.unidade ?? ""}</span>
                </li>
              );
            })}
            {[...porCot].map(([cid, q]) => {
              const it = nomeCot.get(cid);
              return (
                <li key={cid} className="flex flex-wrap justify-between gap-2 py-1">
                  <span><span className="mr-1 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">Empreiteiro</span>
                    {it ? <Link href={`/obras/${id}/empreiteiro/${(it.cotacoes as unknown as { id: string }).id}`} className="underline decoration-stone-300">{it.descricao}</Link> : "item excluído"}</span>
                  <span className="tabular-nums">{fmt(q)} {it?.unidade ?? ""}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
