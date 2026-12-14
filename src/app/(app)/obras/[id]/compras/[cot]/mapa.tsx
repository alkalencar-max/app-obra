"use client";

import { useActionState, useMemo, useState, useTransition, type FormEvent } from "react";
import { reais } from "@/lib/formato";
import { dividirParcelas, valorBr } from "@/lib/campos";
import { gerarPedido, salvarMapa, type Estado } from "../acoes";
import { Assinatura } from "./pedido/folha";
import type { DadosAssinatura } from "@/lib/logos";
import { propostaEscolhida } from "@/lib/melhor-proposta";

// construido/coeficiente: só na cotação do empreiteiro (grupo "Casa - Geral" com área equivalente = quantidade x coeficiente).
export type ItemMapa = { id: string; descricao: string; quantidade: number; unidade: string | null; tipo?: string | null; construido?: boolean; coeficiente?: number | null };
const NOME_TIPO: Record<string, string> = { material: "Material", servico: "Serviço", equipamento: "Equipamento" };
export type PropostaMapa = {
  id: string;
  fornecedor: string;
  frete: number;
  descontoInicial: number;
  desconto: number;
  condicao: string | null;
  prazo: string | null;
  obs: string | null;
  precos: Record<string, number>;
  // Como o fornecedor cotou o item, quando difere do pedido (lido da cotação importada).
  cotou?: Record<string, { descricao: string | null; quantidade: number | null }>;
};

const num = (s: string) => {
  const v = valorBr(s);
  return s.trim() && Number.isFinite(v) ? v : null;
};
const br = (v: number | null | undefined) => (v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false }));

// Mapa de cotações: uma coluna por fornecedor, totais ao vivo e o menor total destacado.
export type CabecalhoMapa = { empresa: string; data: string; obra: string; titulo: string; etapa?: string | null; tipo?: string | null };

// escolhaManual: fornecedor marcado à mão pelo colaborador (sem marcação, vale o de melhor preço, sozinho).
export function Mapa({ obraId, cotacaoId, cabecalho, itens, propostas, editavel, escolhida = null, escolhaManual = null, aprovado = true, assinatura, empreiteiro = false }: { obraId: string; cotacaoId: string; cabecalho: CabecalhoMapa; itens: ItemMapa[]; propostas: PropostaMapa[]; editavel: boolean; escolhida?: string | null; escolhaManual?: string | null; aprovado?: boolean; assinatura?: DadosAssinatura; empreiteiro?: boolean }) {
  const [estado, acao, salvando] = useActionState<Estado, FormData>(salvarMapa.bind(null, obraId, cotacaoId), {});
  const [valores, setValores] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const p of propostas) {
      for (const i of itens) v[`preco_${p.id}_${i.id}`] = br(p.precos[i.id]);
      v[`frete_${p.id}`] = p.frete ? br(p.frete) : "";
      v[`descini_${p.id}`] = p.descontoInicial ? br(p.descontoInicial) : "";
      v[`desconto_${p.id}`] = p.desconto ? br(p.desconto) : "";
    }
    return v;
  });
  const [alterado, setAlterado] = useState(false);
  const [manual, setManual] = useState<string>(escolhaManual ?? "");
  const [verMelhor, setVerMelhor] = useState(false);
  const [, iniciar] = useTransition();
  // Salva sem deixar o React limpar o formulário: se der erro, condição, prazo, observação e fornecedor novo continuam na tela.
  function enviar(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const dados = new FormData(e.currentTarget);
    setAlterado(false);
    iniciar(() => acao(dados));
  }
  const muda = (k: string, v: string) => {
    setValores((o) => ({ ...o, [k]: v }));
    setAlterado(true);
  };

  const totais = useMemo(
    () =>
      propostas.map((p) => {
        let soma = 0, cotados = 0;
        for (const i of itens) {
          const u = num(valores[`preco_${p.id}_${i.id}`] ?? "");
          if (u != null) { soma += Math.round(u * i.quantidade * 100) / 100; cotados++; }
        }
        const frete = num(valores[`frete_${p.id}`] ?? "") ?? 0;
        const descontoInicial = num(valores[`descini_${p.id}`] ?? "") ?? 0;
        const desconto = num(valores[`desconto_${p.id}`] ?? "") ?? 0;
        const subtotal = soma + frete - descontoInicial;
        return { soma, subtotal, total: subtotal - desconto, completo: cotados === itens.length };
      }),
    [propostas, itens, valores],
  );
  // Empreiteiro: dois grupos (Casa - Geral com área equivalente, e Demais elementos), cada um com o seu subtotal.
  const casa = empreiteiro ? itens.filter((i) => i.construido) : [];
  const demais = empreiteiro ? itens.filter((i) => !i.construido) : itens;
  const coefDe = (i: ItemMapa) => (i.coeficiente == null ? 1 : Number(i.coeficiente));
  const areaBruta = casa.reduce((s, i) => s + i.quantidade, 0);
  const areaEq = casa.reduce((s, i) => s + i.quantidade * coefDe(i), 0);
  const somaGrupo = (p: PropostaMapa, lista: ItemMapa[]) =>
    lista.reduce((s, i) => { const u = num(valores[`preco_${p.id}_${i.id}`] ?? ""); return s + (u == null ? 0 : Math.round(u * i.quantidade * 100) / 100); }, 0);
  // Fornecedor escolhido, ao vivo: o marcado à mão; senão o de melhor preço (menor total à vista entre os que cotaram tudo).
  const escolha = propostaEscolhida(propostas.map((p, n) => ({ id: p.id, total: totais[n].soma > 0 ? totais[n].total : 0, completo: totais[n].completo })), manual || null);
  const podeEscolher = editavel && !empreiteiro && !escolhida && propostas.length > 0;
  // Melhor preço de cada item entre todos os fornecedores, a soma deles e quanto o menor orçamento está acima disso.
  const melhor = useMemo(() => {
    const linhas = itens.map((i) => {
      let unit: number | null = null;
      let quem: string[] = [];
      propostas.forEach((p) => {
        const u = num(valores[`preco_${p.id}_${i.id}`] ?? "");
        if (u == null || u <= 0) return;
        if (unit == null || u < unit) { unit = u; quem = [p.fornecedor]; }
        else if (u === unit) quem.push(p.fornecedor);
      });
      return { item: i, unit: unit as number | null, quem, total: unit == null ? 0 : Math.round((unit as number) * i.quantidade * 100) / 100 };
    });
    const soma = linhas.reduce((s, l) => s + l.total, 0);
    const semPreco = linhas.filter((l) => l.unit == null).length;
    let base: { n: number; soma: number } | null = null;
    totais.forEach((t, n) => { if (t.completo && t.soma > 0 && (!base || t.soma < base.soma)) base = { n, soma: t.soma }; });
    return { linhas, soma, semPreco, base: base as { n: number; soma: number } | null };
  }, [itens, propostas, valores, totais]);
  const ehMelhor = (pId: string, iId: string) => {
    if (!verMelhor) return false;
    const u = num(valores[`preco_${pId}_${iId}`] ?? "");
    const l = melhor.linhas.find((x) => x.item.id === iId);
    return u != null && l?.unit != null && u === l.unit;
  };
  const observacoes = useMemo(() => montarObservacoes(itens, propostas, valores), [itens, propostas, valores]);

  // Destaque: o fornecedor do pedido (ou o empreiteiro escolhido); sem pedido, o escolhido da cotação (à mão ou melhor preço).
  const vence = (n: number) => propostas[n].id === (escolhida ?? (empreiteiro ? null : escolha.id));
  // A coluna inteira do destacado fica verde clara.
  const cor = (n: number) => (vence(n) ? "bg-emerald-50" : "");
  // Linhas de valor final (Subtotal e Total à vista/PIX): fundo leve e verde um pouco mais forte no destacado.
  const corFinal = (n: number) => (vence(n) ? "bg-emerald-100 text-emerald-950" : "");

  // Valor em reais alinhado à direita, como no boletim de medição.
  const moeda = (v: number | null, forte = false) =>
    v == null ? null : <span className={`block text-right tabular-nums ${forte ? "font-bold" : ""}`}>{v === 0 ? "—" : reais(v)}</span>;

  // Na tela é campo editável; no impresso sai só o valor, sem a caixa do campo.
  const campo = (k: string, placeholder = "") => {
    const v = num(valores[k] ?? "");
    if (!editavel) return moeda(v);
    return (
      <>
        <input
          className="w-full min-w-[5.5rem] rounded border border-stone-300 bg-white px-1.5 py-0.5 text-right tabular-nums outline-none focus:border-amber-500 print:hidden"
          name={k}
          value={valores[k] ?? ""}
          onChange={(e) => muda(k, e.target.value)}
          inputMode="decimal"
          placeholder={placeholder}
        />
        <span className="hidden print:block">{moeda(v)}</span>
      </>
    );
  };
  // obrigatorio: fornecedor com preço precisa de condição e prazo; vazio fica vermelho e o salvar avisa.
  const texto = (k: string, inicial: string | null, placeholder: string, obrigatorio = false) => {
    const vazio = obrigatorio && !(valores[k] ?? inicial ?? "").trim();
    return editavel ? (
      <>
        <input
          className={`w-full rounded border px-1.5 py-0.5 text-center text-xs uppercase print:hidden ${vazio ? "border-red-500 bg-red-50 placeholder:text-red-400" : "border-stone-300 bg-white"}`}
          name={k}
          defaultValue={inicial ?? ""}
          placeholder={vazio ? "obrigatório" : placeholder}
          title={vazio ? "Obrigatório para salvar os preços deste fornecedor" : undefined}
          onChange={(e) => muda(k, e.target.value)}
        />
        <span className="hidden print:block">{(valores[k] ?? inicial ?? "").toUpperCase()}</span>
      </>
    ) : (
      <span className="uppercase">{inicial}</span>
    );
  };

  const C = empreiteiro ? 5 : 3;
  const qtd = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const linhaValor = (rotulo: string, chave: string) => (
    <tr>
      <td colSpan={C}>{rotulo}</td>
      {propostas.map((p, n) => <td key={p.id} data-label={p.fornecedor} colSpan={2} className={cor(n)}>{campo(`${chave}_${p.id}`, "0,00")}</td>)}
    </tr>
  );
  // Cabeçalho do fornecedor: escuro como o resto; o destacado fica verde claro.
  const thForn = (n: number) => (vence(n) ? "!border-emerald-200 !bg-emerald-100 !text-emerald-900" : "");

  const linhaItem = (i: ItemMapa) => (
            <tr key={i.id}>
              <td className="min-w-[14rem]">
                {i.descricao}
                {i.tipo && <span className="ml-1 text-[10px] uppercase text-stone-400 print:text-[7px]">· {NOME_TIPO[i.tipo] ?? i.tipo}</span>}
              </td>
              <td data-label="Qtde" className="text-right tabular-nums">{qtd(i.quantidade)}</td>
              <td data-label="Un">{i.unidade}</td>
              {empreiteiro && <td data-label="Coef." className="text-right tabular-nums">{i.construido ? coefDe(i).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : ""}</td>}
              {empreiteiro && <td data-label="Área equiv." className="text-right tabular-nums">{i.construido ? qtd(i.quantidade * coefDe(i)) : ""}</td>}
              {propostas.map((p, n) => {
                const u = num(valores[`preco_${p.id}_${i.id}`] ?? "");
                return [
                  <td key={`${p.id}u`} data-label={`${p.fornecedor} · R$ unit`} className={`min-w-[6.5rem] ${cor(n)} ${ehMelhor(p.id, i.id) ? "outline-2 -outline-offset-2 outline-sky-500 [print-color-adjust:exact]" : ""}`}>
                    {campo(`preco_${p.id}_${i.id}`)}
                    {p.cotou?.[i.id] && (
                      <span className="block max-w-[9rem] whitespace-normal break-words text-[10px] text-amber-700 print:hidden" title={`Fornecedor cotou: ${difCotacao(i, p.cotou[i.id])}`}>≠ {difCotacao(i, p.cotou[i.id])}</span>
                    )}
                  </td>,
                  <td key={`${p.id}t`} data-label={`${p.fornecedor} · R$ total`} className={`min-w-[6.5rem] ${cor(n)}`}>{moeda(u == null ? null : Math.round(u * i.quantidade * 100) / 100)}</td>,
                ];
              })}
            </tr>
          );

  return (
    <form action={acao} className="cartao space-y-3 print:shadow-none" onSubmit={enviar}>
      <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
      <div className="cartao-cab flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Mapa de cotações · {cabecalho.titulo}</h2>
        <span className="text-sm">{cabecalho.data}</span>
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
        <div><dt className="inline text-stone-500">Empresa: </dt><dd className="inline font-medium">{cabecalho.empresa}</dd></div>
        <div><dt className="inline text-stone-500">Obra: </dt><dd className="inline font-medium">{cabecalho.obra}</dd></div>
        <div><dt className="inline text-stone-500">Etapa: </dt><dd className="inline font-medium">{cabecalho.etapa ?? "—"}</dd></div>
        <div><dt className="inline text-stone-500">Tipo: </dt><dd className="inline font-medium">{cabecalho.tipo ?? "—"}</dd></div>
      </dl>
      <div className="overflow-x-auto print:overflow-visible">
      <table className="tabela tabela-cartoes min-w-[720px] print:min-w-0 print:text-[10px] print:[&_td]:px-1 print:[&_td]:py-0.5 print:[&_th]:px-1 print:[&_th]:text-[8px]">
        <thead>
          <tr>
            <th rowSpan={2}>Descrição</th>
            <th rowSpan={2} className="text-right">{empreiteiro ? "Área bruta / Qtde" : "Qtde"}</th>
            <th rowSpan={2}>Un</th>
            {empreiteiro && <th rowSpan={2} className="text-right">Coef. equiv.</th>}
            {empreiteiro && <th rowSpan={2} className="text-right">Área equiv.</th>}
            {propostas.map((p, n) => (
              <th key={p.id} colSpan={2} className={`text-center !text-sm print:!text-[9px] ${thForn(n)}`}>{p.fornecedor}</th>
            ))}
          </tr>
          <tr>
            {propostas.map((p, n) => [
              <th key={`${p.id}u`} className={`text-right ${thForn(n)}`}>R$ unit</th>,
              <th key={`${p.id}t`} className={`text-right ${thForn(n)}`}>R$ total</th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {!empreiteiro && itens.map(linhaItem)}
          {empreiteiro && casa.length > 0 && (
            <>
              <tr className="!bg-stone-200 font-bold"><td colSpan={C + propostas.length * 2}>Casa - Geral <span className="text-xs font-normal text-stone-600">(pacote de preço fechado)</span></td></tr>
              {casa.map(linhaItem)}
              <tr className="!bg-stone-100 font-bold">
                <td>Subtotal Casa - Geral</td>
                <td className="text-right tabular-nums">{qtd(areaBruta)}</td>
                <td>m²</td>
                <td />
                <td className="text-right tabular-nums">{qtd(areaEq)}</td>
                {propostas.map((p, n) => {
                  const t = somaGrupo(p, casa);
                  return [
                    <td key={`${p.id}u`} data-label={`${p.fornecedor} · R$/m² médio`} className={cor(n)} title="Preço médio: subtotal ÷ área equivalente">{moeda(areaEq && t ? Math.round((t / areaEq) * 100) / 100 : null)}</td>,
                    <td key={`${p.id}t`} data-label={`${p.fornecedor} · subtotal`} className={cor(n)}>{moeda(t, true)}</td>,
                  ];
                })}
              </tr>
            </>
          )}
          {empreiteiro && demais.length > 0 && (
            <>
              <tr className="!bg-stone-200 font-bold"><td colSpan={C + propostas.length * 2}>Demais elementos</td></tr>
              {demais.map(linhaItem)}
              <tr className="!bg-stone-100 font-bold">
                <td colSpan={C}>Subtotal demais itens</td>
                {propostas.map((p, n) => <td key={p.id} data-label={p.fornecedor} colSpan={2} className={cor(n)}>{moeda(somaGrupo(p, demais), true)}</td>)}
              </tr>
            </>
          )}
          <tr className={empreiteiro ? "!bg-amber-200 font-bold text-stone-900 [print-color-adjust:exact]" : "font-semibold"}>
            <td colSpan={C}>{empreiteiro ? "VALOR TOTAL DA PROPOSTA (R$)" : "Soma"}</td>
            {totais.map((t, n) => <td key={n} data-label={propostas[n].fornecedor} colSpan={2} className={empreiteiro ? "" : cor(n)}>{moeda(t.soma, empreiteiro)}</td>)}
          </tr>
          {empreiteiro && areaEq > 0 && (
            <tr className="!bg-amber-100 font-bold text-stone-900 [print-color-adjust:exact]">
              <td colSpan={C}>Valor por m² construído (R$/m²) <span className="text-xs font-normal">· total ÷ {qtd(areaEq)} m² de área equivalente</span></td>
              {totais.map((t, n) => <td key={n} data-label={propostas[n].fornecedor} colSpan={2}>{moeda(t.soma ? Math.round((t.soma / areaEq) * 100) / 100 : null, true)}</td>)}
            </tr>
          )}
          {linhaValor("Adicional de frete", "frete")}
          {linhaValor("Desconto inicial", "descini")}
          <tr className="!bg-stone-200 font-bold text-stone-900">
            <td colSpan={C}>Subtotal <span className="text-xs font-medium text-stone-500 print:text-[8px]">(valor normal)</span></td>
            {totais.map((t, n) => <td key={n} data-label={propostas[n].fornecedor} colSpan={2} className={corFinal(n)}>{moeda(t.subtotal, true)}</td>)}
          </tr>
          <tr>
            <td colSpan={C}>Condição de pagamento</td>
            {propostas.map((p, n) => <td key={p.id} data-label={p.fornecedor} colSpan={2} className={`text-center ${cor(n)}`}>{texto(`condicao_${p.id}`, p.condicao, "ex.: 30/60/90", totais[n].soma > 0)}</td>)}
          </tr>
          {linhaValor("Desconto à vista ou PIX", "desconto")}
          <tr className="!bg-stone-300 text-base font-bold text-stone-900 print:text-[11px]">
            <td colSpan={C}>Total à vista ou PIX</td>
            {totais.map((t, n) => (
              <td key={n} data-label={propostas[n].fornecedor} colSpan={2} className={corFinal(n)}>
                {moeda(t.total, true)}
                {vence(n) && <span className="block text-right text-[10px] font-semibold uppercase text-emerald-800">{escolhida || escolha.manual ? "✓ escolhido" : "✓ melhor preço"}</span>}
                {!t.completo && t.soma > 0 && <span className="block text-right text-[10px] font-normal text-red-700">faltam itens</span>}
              </td>
            ))}
          </tr>
          {podeEscolher && (
            <tr className="print:hidden">
              <td colSpan={C} className="align-top">
                Fornecedor escolhido
                <label className="mt-1 flex items-center gap-1 text-xs text-stone-600">
                  <input type="radio" name="escolhida" value="" checked={!manual} onChange={() => { setManual(""); setAlterado(true); }} />
                  automático (melhor preço)
                </label>
              </td>
              {propostas.map((p, n) => (
                <td key={p.id} data-label={p.fornecedor} colSpan={2} className={`text-center text-xs ${cor(n)}`}>
                  <label className="inline-flex items-center gap-1">
                    <input type="radio" name="escolhida" value={p.id} checked={manual === p.id} onChange={() => { setManual(p.id); setAlterado(true); }} />
                    escolher à mão
                  </label>
                </td>
              ))}
            </tr>
          )}
          <tr>
            <td colSpan={C}>{empreiteiro ? "Prazo de execução" : "Prazo de entrega"}</td>
            {propostas.map((p, n) => <td key={p.id} data-label={p.fornecedor} colSpan={2} className={`text-center ${cor(n)}`}>{texto(`prazo_${p.id}`, p.prazo, empreiteiro ? "ex.: 11 meses" : "ex.: 5 dias", totais[n].soma > 0)}</td>)}
          </tr>
          <tr>
            <td colSpan={C} className="align-top">Observações</td>
            {propostas.map((p, n) => (
              <td key={p.id} data-label={p.fornecedor} colSpan={2} className={`align-top text-xs print:text-[10px] ${cor(n)}`}>
                {editavel ? (
                  <>
                    <textarea className="w-full rounded border border-stone-300 bg-white px-1.5 py-1 text-xs uppercase print:hidden" name={`obs_${p.id}`} rows={2} defaultValue={p.obs ?? ""} onChange={(e) => muda(`obs_${p.id}`, e.target.value)} />
                    <span className="hidden whitespace-pre-line uppercase print:block">{valores[`obs_${p.id}`] ?? p.obs}</span>
                  </>
                ) : (
                  <span className="whitespace-pre-line">{p.obs}</span>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
      </div>
      <Assinatura aprovado={aprovado} assinatura={assinatura} className="hidden print:flex" />

      {propostas.length > 1 && (
        <div className="print:hidden">
          <button type="button" className="botao-secundario" onClick={() => setVerMelhor((v) => !v)}>
            {verMelhor ? "Esconder melhor preço por item" : "Melhor preço de cada item"}
          </button>
        </div>
      )}
      {verMelhor && (
        <div className="overflow-x-auto rounded-md border border-sky-200 bg-sky-50 p-3 text-sm [print-color-adjust:exact] print:overflow-visible print:break-inside-avoid">
          <p className="mb-2 font-semibold text-sky-900">Melhor preço de cada item <span className="text-xs font-normal text-sky-800">(destacado em azul no mapa; sai no PDF enquanto este modo estiver ligado)</span></p>
          <table className="w-full min-w-[560px] text-xs print:min-w-0">
            <thead>
              <tr className="text-left text-sky-900">
                <th className="py-1">Item</th>
                <th className="text-right">Qtde</th>
                <th className="text-right">Melhor R$ unit</th>
                <th className="pl-3">Fornecedor</th>
                <th className="text-right">R$ total</th>
              </tr>
            </thead>
            <tbody>
              {melhor.linhas.map((l) => (
                <tr key={l.item.id} className="border-t border-sky-100">
                  <td className="py-1">{l.item.descricao}</td>
                  <td className="text-right tabular-nums">{l.item.quantidade.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} {l.item.unidade}</td>
                  <td className="text-right tabular-nums">{l.unit == null ? "sem preço" : reais(l.unit)}</td>
                  <td className="pl-3">{l.quem.join(", ")}</td>
                  <td className="text-right tabular-nums">{l.unit == null ? "—" : reais(l.total)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="font-semibold text-sky-950">
              <tr className="border-t-2 border-sky-300">
                <td colSpan={4} className="py-1">Soma dos melhores preços{melhor.semPreco ? ` (${melhor.semPreco} sem preço)` : ""}</td>
                <td className="text-right tabular-nums">{reais(melhor.soma)}</td>
              </tr>
              {melhor.base && (
                <>
                  <tr>
                    <td colSpan={4} className="py-1">Menor orçamento completo: {propostas[melhor.base.n].fornecedor} (soma dos itens)</td>
                    <td className="text-right tabular-nums">{reais(melhor.base.soma)}</td>
                  </tr>
                  <tr className="text-base text-emerald-800">
                    <td colSpan={4} className="py-1">Diferença para pedir de desconto a {propostas[melhor.base.n].fornecedor}</td>
                    <td className="text-right tabular-nums">
                      {reais(melhor.base.soma - melhor.soma)}
                      <span className="block text-[11px] font-normal">{melhor.base.soma ? `${(((melhor.base.soma - melhor.soma) / melhor.base.soma) * 100).toFixed(1).replace(".", ",")}% do orçamento dele` : ""}</span>
                    </td>
                  </tr>
                </>
              )}
            </tfoot>
          </table>
          {!melhor.base && <p className="mt-1 text-xs text-sky-900">Nenhum fornecedor cotou todos os itens: a diferença aparece quando houver um orçamento completo.</p>}
        </div>
      )}

      {observacoes.length > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm print:hidden">
          <p className="mb-1 font-semibold text-amber-900">Observações para conferir <span className="text-xs font-normal text-amber-800">(só na tela, não saem no PDF)</span></p>
          <ul className="list-disc space-y-0.5 pl-5 text-amber-900">
            {observacoes.map((o, n) => <li key={n}>{o}</li>)}
          </ul>
        </div>
      )}

      {editavel && (
        <div className="flex flex-wrap items-end gap-3 print:hidden">
          <div>
            <label className="rotulo" htmlFor="novo_fornecedor">Incluir fornecedor</label>
            <input className="campo w-56" id="novo_fornecedor" name="novo_fornecedor" list="fornecedores-cot" autoComplete="off" placeholder="nome do fornecedor" onChange={() => setAlterado(true)} />
          </div>
          <button className="botao" disabled={salvando}>{salvando ? "Salvando..." : "Salvar preços"}</button>
          {alterado && !salvando && <span className="text-xs text-amber-700">Há alterações não salvas.</span>}
          {estado.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
        </div>
      )}
    </form>
  );
}

// Escolhe o fornecedor, a forma de pagamento e gera o pedido com as parcelas a pagar.
export function GerarPedido({
  obraId,
  cotacaoId,
  opcoes,
  indicada,
  melhor,
  travada = false,
  semApropriacao,
}: {
  obraId: string;
  cotacaoId: string;
  opcoes: { id: string; fornecedor: string; total: number; subtotal: number; condicao: string | null; faltam?: number }[];
  // indicada: o escolhido da cotação (à mão ou melhor preço); melhor: o de melhor preço, para marcar na lista.
  indicada: string | null;
  melhor: string | null;
  // travada: colaborador gerando pedido de cotação aprovada: só o fornecedor aprovado.
  travada?: boolean;
  semApropriacao: boolean;
}) {
  const [estado, acao, gerando] = useActionState<Estado, FormData>(gerarPedido.bind(null, obraId, cotacaoId), {});
  // Começa no escolhido da cotação e acompanha se ele mudar; o colaborador pode trocar à mão (se não estiver travado).
  const [trocada, setEscolhida] = useState<string | null>(null);
  const padrao = indicada && opcoes.some((o) => o.id === indicada) ? indicada : (opcoes[0]?.id ?? "");
  const escolhida = !travada && trocada && opcoes.some((o) => o.id === trocada) ? trocada : padrao;
  const [parcelas, setParcelas] = useState("1");
  const [intervalo, setIntervalo] = useState("30");
  const [vencimento, setVencimento] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [avista, setAvista] = useState("1");
  const opcao = opcoes.find((o) => o.id === escolhida);
  const total = (avista === "1" ? opcao?.total : opcao?.subtotal) ?? 0;
  const previa = total > 0 && vencimento ? dividirParcelas(total, Math.max(1, Math.min(60, Number(parcelas) || 1)), vencimento, Number(intervalo) || 30) : [];

  if (opcoes.length === 0) return <p className="cartao text-sm text-stone-600">Preencha e salve os preços de pelo menos um fornecedor para gerar o pedido.</p>;

  return (
    <form action={acao} className="cartao space-y-3 print:hidden">
      <h2 className="font-semibold">Gerar pedido de compra</h2>
      {semApropriacao && <p className="text-sm text-amber-700">Escolha a apropriação da cotação (acima) antes de gerar o pedido.</p>}
      <div className="grid gap-3 sm:grid-cols-6">
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="proposta_id">Fornecedor</label>
          <select className="campo" id="proposta_id" name="proposta_id" value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
            {opcoes.filter((o) => !travada || o.id === escolhida).map((o) => (
              <option key={o.id} value={o.id}>{o.fornecedor} · {reais(o.total)}{o.id === melhor ? " (melhor preço)" : ""}{o.id === indicada && o.id !== melhor ? " (escolhido)" : ""}</option>
            ))}
          </select>
          {travada && <p className="mt-1 text-xs text-stone-500">Fornecedor aprovado na cotação.</p>}
        </div>
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="avista">Preço</label>
          <select className="campo" id="avista" name="avista" value={avista} onChange={(e) => setAvista(e.target.value)}>
            <option value="1">À vista ou PIX · {reais(opcao?.total ?? 0)}</option>
            <option value="0">Condição normal (subtotal) · {reais(opcao?.subtotal ?? 0)}</option>
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="parcelas">Parcelas</label>
          <input className="campo" id="parcelas" name="parcelas" inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
        </div>
        <div>
          <label className="rotulo" htmlFor="primeiro_vencimento">1º vencimento</label>
          <input className="campo" id="primeiro_vencimento" name="primeiro_vencimento" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
        </div>
        <div>
          <label className="rotulo" htmlFor="intervalo">A cada (dias)</label>
          <input className="campo" id="intervalo" name="intervalo" inputMode="numeric" value={intervalo} onChange={(e) => setIntervalo(e.target.value)} />
        </div>
        <div>
          <label className="rotulo" htmlFor="condicao">Condição (texto)</label>
          <input className="campo uppercase" id="condicao" name="condicao" key={`${escolhida}${avista}`} defaultValue={avista === "1" ? "À VISTA / PIX" : (opcao?.condicao ?? "")} placeholder="ex.: PIX à vista" />
        </div>
      </div>
      {!!opcao?.faltam && (
        <p className="text-sm text-amber-700">{opcao.fornecedor} não cotou {opcao.faltam === 1 ? "1 item" : `${opcao.faltam} itens`}: {opcao.faltam === 1 ? "ele fica" : "eles ficam"} sem preço no pedido.</p>
      )}
      {previa.length > 0 && (
        <p className="text-xs text-stone-600">
          Vai lançar no financeiro como <b>a pagar</b>: {previa.map((p) => `${p.vencimento.split("-").reverse().join("/")} ${reais(p.valor)}`).join(" · ")}
        </p>
      )}
      {estado.erro && <p className="text-sm text-red-600">{estado.erro}</p>}
      <button className="botao" disabled={gerando || semApropriacao}>{gerando ? "Gerando..." : "Gerar pedido"}</button>
    </form>
  );
}

const qtdBr = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 4 });

function difCotacao(i: ItemMapa, c: { descricao: string | null; quantidade: number | null }) {
  const partes: string[] = [];
  if (c.quantidade) partes.push(`${qtdBr(c.quantidade)} ${i.unidade ?? ""}`.trim());
  if (c.descricao) partes.push(c.descricao);
  return partes.join(" · ");
}

// Pontos de atenção da cotação, montados sozinhos: item que um fornecedor não cotou, marca/descrição
// ou quantidade diferente do pedido, preço muito fora dos demais e item que ninguém cotou.
export function montarObservacoes(itens: ItemMapa[], propostas: PropostaMapa[], valores: Record<string, string>): string[] {
  const obs: string[] = [];
  const preco = (p: PropostaMapa, i: ItemMapa) => num(valores[`preco_${p.id}_${i.id}`] ?? "");
  const ativos = propostas.filter((p) => itens.some((i) => preco(p, i) != null));

  for (const p of ativos) {
    const faltam = itens.filter((i) => preco(p, i) == null).map((i) => i.descricao);
    if (faltam.length) obs.push(`${p.fornecedor} não cotou ${faltam.length === 1 ? "o item" : `${faltam.length} itens`}: ${faltam.join(", ")}.`);
    for (const i of itens) {
      const c = p.cotou?.[i.id];
      if (!c || preco(p, i) == null) continue;
      if (c.quantidade) obs.push(`${p.fornecedor} cotou ${qtdBr(c.quantidade)} ${i.unidade ?? ""} de ${i.descricao} (pedido: ${qtdBr(i.quantidade)}).`.replace(/\s+/g, " "));
      if (c.descricao) obs.push(`${p.fornecedor} cotou ${i.descricao} como "${c.descricao}": confira marca/especificação.`);
    }
  }

  for (const i of itens) {
    const cotados = ativos.map((p) => ({ p, v: preco(p, i) })).filter((x): x is { p: PropostaMapa; v: number } => x.v != null && x.v > 0);
    if (ativos.length > 0 && cotados.length === 0) obs.push(`Nenhum fornecedor cotou ${i.descricao}.`);
    if (cotados.length < 2) continue;
    const ordenados = cotados.map((x) => x.v).sort((a, b) => a - b);
    const meio = ordenados[Math.floor(ordenados.length / 2)];
    for (const { p, v } of cotados) {
      const outros = cotados.filter((x) => x.p !== p).map((x) => x.v);
      const ref = cotados.length > 2 ? meio : outros[0];
      if (v > ref * 2) obs.push(`${i.descricao}: preço de ${p.fornecedor} (${reais(v)}) é mais que o dobro dos outros. Confira unidade e especificação.`);
      else if (v * 2 < ref) obs.push(`${i.descricao}: preço de ${p.fornecedor} (${reais(v)}) é menos da metade dos outros. Confira unidade e especificação.`);
    }
  }
  return obs;
}
