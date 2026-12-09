import Link from "next/link";
import { notFound } from "next/navigation";
import { dataBr, reais } from "@/lib/formato";
import { CabecalhoLogos, carregarLogos } from "@/lib/logos";
import { acharEtapa, linhasExecucao, pesoTotal, rateioTexto, resumoGrupos, somaRateio, type Rateio, type Subitem } from "@/lib/empreiteiro";
import { exigirEmpresa } from "@/lib/sessao";
import { FaixaAprovacao } from "@/components/aprovacao";
import { BotaoImprimir } from "../../compras/[cot]/imprimir";
import { Mapa, type PropostaMapa } from "../../compras/[cot]/mapa";
import { removerFornecedor, trocarFornecedor } from "../../compras/acoes";
import {
  atualizarContratoPelaCotacao,
  escolherEmpreiteiro,
  excluirItemEmpreiteiro,
  gerarContratoEmpreiteiro,
  salvarAbertura,
  salvarEscopo,
  salvarModeloAbertura,
  usarAberturaModelo,
  salvarItemEmpreiteiro,
  salvarValidade,
} from "../acoes";
import { ImportarPlanilha } from "../importar";

export async function generateMetadata({ params }: PageProps<"/obras/[id]/empreiteiro/[cot]">) {
  const { cot } = await params;
  const { supabase } = await exigirEmpresa();
  const { data } = await supabase.from("cotacoes").select("numero, titulo").eq("id", cot).maybeSingle();
  return { title: data ? `Cot${data.numero} - ${data.titulo}` : "Empreiteiro" };
}

const m2 = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export default async function OrcamentoEmpreiteiro({ params, searchParams }: PageProps<"/obras/[id]/empreiteiro/[cot]">) {
  const { id, cot } = await params;
  const { erro, ok } = await searchParams;
  const { supabase, empresaNome, empresaId, admin } = await exigirEmpresa();

  const { data: cotacao } = await supabase.from("cotacoes").select("*, obras(nome)").eq("id", cot).eq("obra_id", id).maybeSingle();
  if (!cotacao) notFound();

  const [{ data: itens }, { data: props }, { data: precos }, { data: etapas }, { data: fornecedores }, { data: contrato }, logos] = await Promise.all([
    supabase.from("cotacao_itens").select("*").eq("cotacao_id", cot).order("ordem"),
    supabase.from("cotacao_propostas").select("*, fornecedores(nome)").eq("cotacao_id", cot).order("ordem"),
    supabase.from("cotacao_precos").select("*").eq("cotacao_id", cot),
    supabase.from("etapas").select("id, nome").eq("obra_id", id).order("ordem"),
    supabase.from("fornecedores").select("nome").order("nome"),
    cotacao.contrato_id ? supabase.from("contratos").select("id, numero, empreiteiro").eq("id", cotacao.contrato_id).maybeSingle() : Promise.resolve({ data: null }),
    carregarLogos(supabase, empresaId, id),
  ]);
  // EAP (itens do orçamento) para ligar subitens e itens; e os modelos de abertura salvos da empresa.
  const [{ data: itensEap }, { data: modelos }] = await Promise.all([
    supabase.from("orcamento_itens").select("id, etapa_id, descricao").eq("obra_id", id).is("cotacao_id", null).order("ordem"),
    supabase.from("modelos_abertura").select("id, nome").order("nome"),
  ]);
  const eapPorEtapa = (etapas ?? []).map((e) => ({ etapa: e, itens: (itensEap ?? []).filter((i) => i.etapa_id === e.id) }));
  const nomeItemEap = new Map((itensEap ?? []).map((i) => [i.id as string, i.descricao as string]));

  const listaItens = (itens ?? []).map((i) => ({
    id: i.id as string,
    descricao: i.descricao as string,
    quantidade: Number(i.quantidade),
    unidade: i.unidade as string | null,
    tipo: null,
    construido: !!i.construido,
    coeficiente: i.coeficiente == null ? 1 : Number(i.coeficiente),
    naAbertura: !!i.na_abertura,
    previsto: (i.previsto ?? null) as number[] | null,
    rateio: (i.rateio ?? []) as Rateio,
    orcamentoItemId: (i.orcamento_item_id ?? null) as string | null,
  }));
  const propostas: PropostaMapa[] = (props ?? []).map((p) => ({
    id: p.id,
    fornecedor: (p.fornecedores as unknown as { nome: string } | null)?.nome ?? "",
    frete: Number(p.frete),
    descontoInicial: Number(p.desconto_inicial ?? 0),
    desconto: Number(p.desconto),
    condicao: p.condicao_pagamento,
    prazo: p.prazo_entrega,
    obs: p.obs,
    precos: Object.fromEntries((precos ?? []).filter((x) => x.proposta_id === p.id).map((x) => [x.item_id, Number(x.valor_unitario)])),
  }));
  const aberta = cotacao.status === "aberta";
  const escolhida = cotacao.proposta_escolhida_id as string | null;

  // Resumo como na planilha: subtotal da Casa - Geral (com área equivalente), demais elementos e total.
  const areaConstruida = listaItens.filter((i) => i.construido).reduce((s, i) => s + i.quantidade * i.coeficiente, 0);
  const resumo = propostas.map((p) => {
    const g = resumoGrupos(listaItens, (iid) => p.precos[iid]);
    const total = g.total + p.frete - p.descontoInicial - p.desconto;
    const faltam = listaItens.filter((i) => p.precos[i.id] == null).length;
    const validade = (props ?? []).find((x) => x.id === p.id)?.validade as string | null;
    return { p, construido: g.totalCasa, demais: g.totalDemais, total, faltam, validade };
  });
  const completos = resumo.filter((r) => !r.faltam && r.total > 0).map((r) => r.total);
  const menor = completos.length ? Math.min(...completos) : null;
  const voltar = `/obras/${id}/empreiteiro/${cot}`;
  const nomesEtapas = (etapas ?? []).map((e) => e.nome as string);
  const abertura = (cotacao.abertura ?? []) as Subitem[];
  // Valores da abertura: no preço do escolhido; sem escolha, no menor orçamento completo.
  const baseResumo = resumo.find((r) => r.p.id === escolhida) ?? resumo.filter((r) => !r.faltam && r.total > 0).sort((a, b) => a.total - b.total)[0];
  const linhasAbertas = baseResumo
    ? linhasExecucao(listaItens.map((i) => ({ ...i, na_abertura: i.naAbertura, orcamento_item_id: i.orcamentoItemId })), (iid) => baseResumo.p.precos[iid], abertura).filter((l) => l.subId)
    : [];
  const valorSub = new Map(linhasAbertas.map((l) => [l.subId!, l.preco]));
  const totalPeso = pesoTotal(abertura);
  const itensAbertos = listaItens.filter((i) => i.naAbertura);

  return (
    <div className="space-y-4">
      <CabecalhoLogos logos={logos} />
      <div className="flex flex-wrap items-start justify-between gap-3 print:hidden">
        <Link href={`/obras/${id}/empreiteiro`} className="botao-secundario">← Voltar para Empreiteiro</Link>
        <div className="flex flex-wrap gap-2">
          <Link href={`/obras/${id}/empreiteiro/${cot}/cronograma`} className="botao-secundario">Cronograma físico-financeiro</Link>
          <Link href={`/obras/${id}/compras/${cot}`} className="botao-secundario">Ver em Cotações</Link>
          <BotaoImprimir />
        </div>
      </div>
      {erro && <p className="rounded-md bg-red-50 p-3 text-sm text-red-800 print:hidden">{String(erro)}</p>}
      {ok && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800 print:hidden">{String(ok)}</p>}
      <FaixaAprovacao tabela="cotacoes" id={cot} obraId={id} aprovadoEm={cotacao.aprovado_em} admin={admin} />

      <section className="cartao space-y-2 print:hidden">
        <h2>Enviar ao empreiteiro e importar de volta</h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <a href={`/obras/${id}/empreiteiro/${cot}/planilha`} className="botao" download>⬇ Baixar planilha em branco para o empreiteiro</a>
          {propostas.length > 0 && (
            <details className="relative">
              <summary className="botao-secundario cursor-pointer list-none">Planilha já preenchida de um empreiteiro</summary>
              <div className="absolute z-10 mt-1 flex min-w-64 flex-col gap-1 rounded-md border border-stone-200 bg-white p-2 shadow">
                {propostas.map((p) => (
                  <a key={p.id} href={`/obras/${id}/empreiteiro/${cot}/planilha?proposta=${p.id}`} download className="rounded px-2 py-1 hover:bg-amber-50">{p.fornecedor}</a>
                ))}
              </div>
            </details>
          )}
        </div>
        <p className="text-xs text-stone-500">
          A planilha vai com os itens, quantidades e o escopo desta cotação. O empreiteiro preenche só as células amarelas (dados dele, valor unitário e observações) e as fórmulas somam sozinhas. Mande pelo WhatsApp ou e-mail e, quando voltar, importe aqui embaixo: os preços dele entram direto na coluna dele no mapa.
        </p>
        <ImportarPlanilha obraId={id} cotacaoId={cot} aberto titulo="Importar planilha preenchida pelo empreiteiro (.xlsx)" />
      </section>

      <Mapa
        key={[...listaItens.map((i) => `${i.id}:${i.quantidade}`), ...propostas.map((p) => `${p.id}:${Object.values(p.precos).join("|")}`)].join(",")}
        obraId={id}
        cotacaoId={cot}
        cabecalho={{ empresa: empresaNome, data: dataBr(cotacao.data), obra: (cotacao.obras as unknown as { nome: string } | null)?.nome ?? "", titulo: `COT${cotacao.numero} - ${cotacao.titulo}`, etapa: "Mão de obra do empreiteiro", tipo: "Serviço" }}
        itens={listaItens}
        propostas={propostas}
        editavel={aberta}
        escolhida={escolhida}
        aprovado={cotacao.aprovado_em !== null}
        assinatura={logos.assinatura}
        empreiteiro
      />
      <datalist id="fornecedores-cot">
        {(fornecedores ?? []).map((f) => <option key={f.nome} value={f.nome} />)}
      </datalist>

      {propostas.length > 0 && (
        <section className="cartao overflow-x-auto">
          <h2>Comparativo e escolha do empreiteiro</h2>
          <table className="tabela tabela-cartoes mt-2 min-w-[640px]">
            <thead>
              <tr>
                <th>Empreiteiro</th>
                <th className="text-right">Casa - Geral</th>
                <th className="text-right">R$/m² médio (casa)</th>
                <th className="text-right">Demais elementos</th>
                <th className="text-right">Total</th>
                <th className="text-right">R$/m² (total)</th>
                <th>Validade</th>
                <th className="print:hidden"></th>
              </tr>
            </thead>
            <tbody>
              {resumo.map((r) => {
                const eh = r.p.id === escolhida;
                return (
                  <tr key={r.p.id} className={eh ? "!bg-emerald-50" : ""}>
                    <td className="font-medium">
                      {r.p.fornecedor}
                      {eh && <span className="ml-1 rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">no orçamento</span>}
                      {!eh && menor != null && r.total === menor && !r.faltam && <span className="ml-1 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">menor preço</span>}
                      {r.faltam > 0 && <span className="ml-1 text-xs text-red-700">faltam {r.faltam} itens</span>}
                    </td>
                    <td data-label="Casa - Geral" className="text-right tabular-nums">{reais(r.construido)}</td>
                    <td data-label="R$/m² médio (casa)" className="text-right tabular-nums">{areaConstruida ? reais(r.construido / areaConstruida) : "—"}</td>
                    <td data-label="Demais elementos" className="text-right tabular-nums">{reais(r.demais)}</td>
                    <td data-label="Total" className="text-right font-bold tabular-nums">{reais(r.total)}</td>
                    <td data-label="R$/m² (total)" className="text-right tabular-nums">{areaConstruida ? reais(r.total / areaConstruida) : "—"}</td>
                    <td data-label="Validade">
                      <form action={salvarValidade.bind(null, id, cot)} className="flex gap-1 print:hidden">
                        <input type="hidden" name="proposta_id" value={r.p.id} />
                        <input className="w-28 rounded border border-stone-200 px-1 py-0.5 text-xs uppercase" name="validade" defaultValue={r.validade ?? ""} aria-label="Validade da proposta" />
                        <button className="botao-mini">ok</button>
                      </form>
                      <span className="hidden text-xs print:inline">{r.validade}</span>
                    </td>
                    <td className="print:hidden">
                      <form action={escolherEmpreiteiro.bind(null, id, cot)}>
                        <input type="hidden" name="proposta_id" value={r.p.id} />
                        <button className={eh ? "botao-mini-neutro" : "botao-mini-ok"} disabled={r.faltam > 0} title={r.faltam ? "Preencha todos os preços para escolher" : undefined}>
                          {eh ? "reaplicar preços no orçamento" : "escolher para o orçamento"}
                        </button>
                      </form>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-stone-500 print:hidden">
            Área equivalente considerada: {m2(areaConstruida)} m² (itens da Casa - Geral × coeficiente de equivalência). O R$/m² total é o valor total ÷ essa área. Escolher o empreiteiro lança os preços dele no Orçamento, repartidos pelas etapas de cada item; trocar de empreiteiro substitui essas linhas. Também dá para escolher na aba Orçamento.
          </p>
          {escolhida && (
            <form action={escolherEmpreiteiro.bind(null, id, cot)} className="mt-1 print:hidden">
              <button className="text-xs text-red-700 underline">tirar a mão de obra do empreiteiro do orçamento</button>
            </form>
          )}
        </section>
      )}

      <section className="cartao space-y-2 print:hidden">
        <h2>Abertura do preço do m² em subitens (para medir e para o cronograma)</h2>
        <p className="text-xs text-stone-500">
          O empreiteiro cota a área construída por m² com tudo embutido. Aqui esse preço é aberto em subitens, cada um com o seu peso (%), a etapa do orçamento e, no cronograma, os meses. São esses subitens que entram no Orçamento, no contrato de medição e no cronograma do empreiteiro, no lugar dos itens abertos (sem duplicar). Itens abertos agora: {itensAbertos.length ? itensAbertos.map((i) => i.descricao).join("; ") : "nenhum (marque \"abrir em subitens\" na lista de itens abaixo)"}.
          {baseResumo ? ` Valores pelo preço de ${baseResumo.p.fornecedor}.` : ""}
        </p>
        <form action={usarAberturaModelo.bind(null, id, cot)} className="flex flex-wrap items-center gap-2 text-sm">
          <select name="modelo_id" className="campo !w-auto !py-1" aria-label="Modelo de abertura" defaultValue="">
            <option value="">Modelo padrão (cronograma do empreiteiro)</option>
            {(modelos ?? []).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
          </select>
          <button className={abertura.length ? "botao-secundario" : "botao"}>{abertura.length ? "Trocar pelo modelo" : "Abrir pelo modelo"}</button>
          <span className="text-xs text-stone-500">cada subitem já vem ligado ao item da EAP com o mesmo nome na etapa (se faltar, o item é criado)</span>
        </form>
        {abertura.length > 0 && (
          <form action={salvarAbertura.bind(null, id, cot)} className="space-y-1 text-sm">
            <div className="grid grid-cols-[1fr_4.5rem_4rem_16rem_7rem_2rem] gap-1 text-xs font-semibold text-stone-500 max-md:hidden">
              <span>Subitem</span><span className="text-right">Peso</span><span className="text-right">%</span><span>Vai para o item da EAP</span><span className="text-right">Valor</span><span />
            </div>
            {[...abertura, { id: "", descricao: "", peso: 0, etapa: "" } as Subitem].map((x) => {
              const ligado = x.item && nomeItemEap.has(x.item);
              const atual = ligado ? `i:${x.item}` : x.id ? `e:${x.etapa}` : "";
              return (
                <div key={x.id || "novo"} className="grid grid-cols-2 items-start gap-1 border-b border-stone-100 py-1 md:grid-cols-[1fr_4.5rem_4rem_16rem_7rem_2rem]">
                  <input type="hidden" name="sub_id" value={x.id} />
                  <textarea className="col-span-2 rounded border border-stone-200 px-1 py-0.5 [field-sizing:content] resize-none leading-snug md:col-span-1" name="sub_descricao" rows={1} defaultValue={x.descricao} placeholder={x.id ? "" : "Novo subitem"} aria-label="Subitem" />
                  <input className="rounded border border-stone-200 px-1 py-0.5 text-right tabular-nums" name="sub_peso" defaultValue={x.peso ? String(x.peso).replace(".", ",") : ""} aria-label="Peso" />
                  <span className="py-0.5 text-right text-xs tabular-nums text-stone-600">{x.id && totalPeso ? `${((x.peso / totalPeso) * 100).toFixed(2).replace(".", ",")}%` : ""}</span>
                  <select className={`col-span-2 rounded border px-1 py-0.5 text-xs md:col-span-1 ${ligado ? "border-emerald-300 bg-emerald-50" : "border-amber-300"}`} name="sub_destino" defaultValue={atual} aria-label="Item da EAP">
                    {!x.id && <option value="">escolha o item da EAP…</option>}
                    {x.id && !ligado && <option value={`e:${x.etapa}`}>sem vínculo: linha própria em {x.etapa}</option>}
                    {eapPorEtapa.map(({ etapa, itens: its }) => (
                      <optgroup key={etapa.id} label={etapa.nome}>
                        {its.map((i) => <option key={i.id} value={`i:${i.id}`}>{i.descricao}</option>)}
                        <option value={`n:${etapa.id}`}>+ criar item novo em {etapa.nome}</option>
                      </optgroup>
                    ))}
                  </select>
                  <span className="py-0.5 text-right text-xs tabular-nums">{x.id && valorSub.has(x.id) ? reais(valorSub.get(x.id)!) : ""}</span>
                  <label className="flex items-center justify-center" title="Excluir subitem">{x.id && <input type="checkbox" name="sub_excluir" value={x.id} aria-label="Excluir" />}</label>
                </div>
              );
            })}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button className="botao-secundario">Salvar abertura</button>
              <span className="text-xs text-stone-500">Peso total {String(Math.round(totalPeso * 100) / 100).replace(".", ",")} (o % é sempre sobre a soma dos pesos). Verde = ligado a um item da EAP (o preço do empreiteiro escolhido vai para esse item, sem criar linha nova). Marque a caixa da direita para excluir.{linhasAbertas.length ? ` Soma dos subitens: ${reais(linhasAbertas.reduce((s, l) => s + l.preco, 0))}.` : ""}</span>
            </div>
          </form>
        )}
        {abertura.length > 0 && (
          <form action={salvarModeloAbertura.bind(null, id, cot)} className="flex flex-wrap items-center gap-2 border-t border-stone-100 pt-2 text-sm">
            <input className="campo !w-64 !py-1 uppercase" name="nome_modelo" placeholder="Ex.: FASE CINZA PADRÃO" list="modelos-abertura" aria-label="Nome do modelo" required />
            <datalist id="modelos-abertura">{(modelos ?? []).map((m) => <option key={m.id} value={m.nome} />)}</datalist>
            <button className="botao-secundario">Salvar esta abertura como modelo</button>
            <span className="text-xs text-stone-500">fica disponível em todas as obras e cotações (mesmo nome substitui o modelo)</span>
          </form>
        )}
      </section>

      <section className="cartao flex flex-wrap items-center gap-2 text-sm print:hidden">
        <h2 className="w-full">Cronograma físico-financeiro do empreiteiro</h2>
        <span>Cronograma só desta planilha do empreiteiro (item por item, mês a mês), separado do cronograma geral da obra. Ao salvar, ele vira o previsto do contrato de medição.</span>
        <Link href={`/obras/${id}/empreiteiro/${cot}/cronograma`} className="botao">Abrir cronograma do empreiteiro</Link>
      </section>

      <section className="cartao print:hidden">
        <h2>Contrato de medição</h2>
        {contrato ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span>Contrato nº {contrato.numero} · {contrato.empreiteiro}</span>
            <Link href={`/obras/${id}/contratos/${contrato.id}`} className="botao-secundario">Abrir medições</Link>
            <form action={atualizarContratoPelaCotacao.bind(null, id, cot, voltar)}>
              <button className="botao-secundario">Atualizar contrato pela cotação</button>
            </form>
            <p className="w-full text-xs text-stone-500">&quot;Atualizar&quot; leva para o contrato os itens, quantidades, preços do empreiteiro escolhido e o cronograma desta planilha. As medições já feitas não mudam.</p>
          </div>
        ) : (
          <form action={gerarContratoEmpreiteiro.bind(null, id, cot)} className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <button className="botao" disabled={!escolhida}>Gerar contrato de medição{escolhida ? ` com ${propostas.find((p) => p.id === escolhida)?.fornecedor}` : ""}</button>
            {!escolhida && <span className="text-xs text-stone-500">Escolha o empreiteiro primeiro.</span>}
          </form>
        )}
      </section>

      <section className="cartao print:hidden">
        <h2>Itens, área construída e etapas do orçamento</h2>
        <p className="mt-2 text-xs text-stone-500">
          Item da EAP: o preço do empreiteiro escolhido vai direto para esse item do orçamento (o mesmo usado no quantitativo, na medição e no cronograma). Sem vínculo, vale o rateio: etapa e % separados por ponto e vírgula, somando 100 (ex.: <code>ESTRUTURA 54; ALVENARIA 13; FASE CINZA 33</code>). Etapa que a obra ainda não tem é criada ao escolher o empreiteiro. Etapas desta obra: {nomesEtapas.join(", ") || "nenhuma"}.
        </p>
        <div className="mt-2 space-y-1 text-sm">
          {listaItens.map((i) => {
            const soma = somaRateio(i.rateio);
            const novas = i.rateio.filter((r) => !acharEtapa(r.etapa, (etapas ?? []) as { nome: string }[])).map((r) => r.etapa);
            return (
              <form key={i.id} action={salvarItemEmpreiteiro.bind(null, id, cot)} className="grid grid-cols-2 items-center gap-1 border-b border-stone-100 py-1.5 md:grid-cols-[1fr_5.5rem_3.5rem_6rem_1fr_6rem]">
                <input type="hidden" name="id" value={i.id} />
                <textarea className="col-span-2 rounded border border-stone-200 px-1 py-0.5 md:col-span-1 [field-sizing:content] resize-none leading-snug whitespace-pre-wrap break-words" name="descricao" defaultValue={i.descricao} rows={Math.max(1, Math.ceil(String(i.descricao).length / 48))} aria-label="Descrição" required />
                <input className="rounded border border-stone-200 px-1 py-0.5 text-right tabular-nums" name="quantidade" defaultValue={i.quantidade.toLocaleString("pt-BR", { useGrouping: false, maximumFractionDigits: 4 })} aria-label="Quantidade" />
                <input className="rounded border border-stone-200 px-1 py-0.5" name="unidade" defaultValue={i.unidade ?? ""} aria-label="Unidade" />
                <span className="flex flex-col text-xs">
                  <label className="flex items-center gap-1" title="Pacote de preço fechado da casa (entra na área equivalente)"><input type="checkbox" name="construido" defaultChecked={i.construido} /> Casa - Geral</label>
                  <label className="flex items-center gap-1" title="Coeficiente de equivalência: área equivalente = quantidade × coeficiente">coef. <input className="w-14 rounded border border-stone-200 px-1 text-right tabular-nums" name="coeficiente" defaultValue={i.coeficiente.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} aria-label="Coeficiente de equivalência" /></label>
                  <label className="flex items-center gap-1"><input type="checkbox" name="na_abertura" defaultChecked={i.naAbertura} /> abrir em subitens</label>
                </span>
                <span className="col-span-2 md:col-span-1">
                  {i.naAbertura && abertura.length > 0 && <span className="block text-[10px] text-sky-700">aberto em subitens: os itens da EAP vêm da abertura</span>}
                  <select className={`mb-0.5 w-full rounded border px-1 py-0.5 text-xs ${i.orcamentoItemId ? "border-emerald-300 bg-emerald-50" : "border-stone-200"}`} name="orcamento_item_id" defaultValue={i.orcamentoItemId ?? ""} aria-label="Item da EAP" disabled={i.naAbertura && abertura.length > 0}>
                    <option value="">sem vínculo: usar o rateio abaixo</option>
                    {eapPorEtapa.map(({ etapa, itens: its }) => (
                      <optgroup key={etapa.id} label={etapa.nome}>
                        {its.map((x) => <option key={x.id} value={x.id}>{x.descricao}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  {!i.orcamentoItemId && <input className="w-full rounded border border-stone-200 px-1 py-0.5 text-xs uppercase" name="rateio" defaultValue={rateioTexto(i.rateio)} aria-label="Rateio por etapa" placeholder="ESTRUTURA 100" />}
                  {!i.orcamentoItemId && (Math.abs(soma - 100) > 0.01 || novas.length > 0) && (
                    <span className="block text-[10px] text-amber-700">
                      {Math.abs(soma - 100) > 0.01 ? `soma ${m2(soma)}% ` : ""}
                      {novas.length ? `· será criada: ${novas.join(", ")}` : ""}
                    </span>
                  )}
                </span>
                <span className="flex justify-end gap-2 text-xs">
                  <button className="botao-mini">salvar</button>
                  <button formAction={excluirItemEmpreiteiro.bind(null, id, cot)} formNoValidate className="botao-mini-perigo !px-2 !py-0.5" title="Excluir item">×</button>
                </span>
              </form>
            );
          })}
          <form action={salvarItemEmpreiteiro.bind(null, id, cot)} className="mt-2 grid grid-cols-2 items-center gap-1 md:grid-cols-[1fr_5.5rem_3.5rem_6rem_1fr_6rem]">
            <input className="campo col-span-2 !py-1 md:col-span-1" name="descricao" placeholder="Novo item: descrição" aria-label="Descrição do novo item" required />
            <input className="campo !py-1 text-right" name="quantidade" placeholder="qtd" aria-label="Quantidade" />
            <input className="campo !py-1" name="unidade" placeholder="m²" aria-label="Unidade" />
            <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="construido" /> Casa - Geral</label>
            <span className="text-xs text-stone-500 col-span-2 md:col-span-1">etapa sugerida pela descrição</span>
            <button className="botao !px-2 !py-1 text-xs">+ incluir</button>
          </form>
        </div>
      </section>

      <form action={salvarEscopo.bind(null, id, cot)} className="cartao space-y-2 print:hidden">
        <h2>Escopo da proposta</h2>
        <div>
          <label className="rotulo" htmlFor="titulo">Nome</label>
          <input className="campo uppercase" id="titulo" name="titulo" defaultValue={cotacao.titulo} />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="rotulo" htmlFor="escopo_incluso">Incluir na proposta (um por linha)</label>
            <textarea className="campo" id="escopo_incluso" name="escopo_incluso" rows={10} defaultValue={cotacao.escopo_incluso ?? ""} />
          </div>
          <div>
            <label className="rotulo" htmlFor="escopo_nao_incluso">Não incluso na proposta (um por linha)</label>
            <textarea className="campo" id="escopo_nao_incluso" name="escopo_nao_incluso" rows={10} defaultValue={cotacao.escopo_nao_incluso ?? ""} />
          </div>
        </div>
        <div>
          <label className="rotulo" htmlFor="obs">Observação</label>
          <input className="campo uppercase" id="obs" name="obs" defaultValue={cotacao.obs ?? ""} />
        </div>
        <button className="botao-secundario">Salvar escopo</button>
      </form>

      {/* Escopo no papel */}
      <section className="hidden gap-4 text-[10px] print:grid print:grid-cols-2">
        <div>
          <p className="font-bold">Incluso na proposta</p>
          <ul className="list-disc pl-4">{(cotacao.escopo_incluso ?? "").split("\n").filter(Boolean).map((l: string) => <li key={l}>{l}</li>)}</ul>
        </div>
        <div>
          <p className="font-bold">Não incluso na proposta</p>
          <ul className="list-disc pl-4">{(cotacao.escopo_nao_incluso ?? "").split("\n").filter(Boolean).map((l: string) => <li key={l}>{l}</li>)}</ul>
        </div>
      </section>

      {aberta && propostas.length > 0 && (
        <section className="cartao space-y-2 print:hidden">
          <h3 className="text-sm font-semibold">Empreiteiros da cotação</h3>
          <p className="text-xs text-stone-500">Para incluir outro empreiteiro, use o campo no fim do mapa ou importe a planilha dele. Para corrigir o nome, mude e clique em salvar: os preços continuam.</p>
          {propostas.map((p) => (
            <form key={p.id} action={trocarFornecedor.bind(null, id, cot)} className="flex flex-wrap items-center gap-2 text-sm">
              <input type="hidden" name="proposta_id" value={p.id} />
              <input className="campo w-64 !py-1 uppercase" name="nome" list="fornecedores-cot" autoComplete="off" defaultValue={p.fornecedor} aria-label="Empreiteiro" required />
              <button className="botao-secundario !py-1 text-xs">salvar</button>
              <button formAction={removerFornecedor.bind(null, id, cot)} formNoValidate className="botao-mini-perigo" disabled={p.id === escolhida} title={p.id === escolhida ? "Este empreiteiro está no orçamento" : undefined}>remover</button>
            </form>
          ))}
        </section>
      )}

    </div>
  );
}
