"use server";

import { avisoBasico, faltaBasico } from "@/lib/cotacao-basico";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { txt, valorBr } from "@/lib/campos";
import { garantirApropriacoes } from "@/lib/apropriacoes";
import {
  ESCOPO_INCLUSO,
  MODELO_PADRAO,
  ligarModelo,
  nomeItemEap,
  precosNaEap,
  type SubitemModelo,
  ehEstimativaMoEmpreiteiro,
  linhasExecucao,
  type Subitem,
  ESCOPO_NAO_INCLUSO,
  MODELO_EMPREITEIRO,
  acharEtapa,
  casarItens,
  lerRateioTexto,
  rateioPadrao,
  somaRateio,
  type PlanilhaEmpreiteiro,
  type Rateio,
} from "@/lib/empreiteiro";
import { exigirEmpresa } from "@/lib/sessao";

type Supa = Awaited<ReturnType<typeof exigirEmpresa>>["supabase"];
const up = (s: string | null | undefined) => s?.toUpperCase() ?? null;

function atualizar(obraId: string) {
  // Mesma cotação aparece na aba Empreiteiro, em Compras, no Orçamento e no contrato.
  revalidatePath(`/obras/${obraId}`, "layout");
}

async function fornecedorPorNome(supabase: Supa, empresaId: string, nome: string) {
  const { data, error } = await supabase
    .from("fornecedores")
    .upsert({ empresa_id: empresaId, nome: nome.toUpperCase() }, { onConflict: "empresa_id,nome" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

async function proximoNumero(supabase: Supa) {
  const { data } = await supabase.from("cotacoes").select("numero").order("numero", { ascending: false }).limit(1).maybeSingle();
  return (data?.numero ?? 0) + 1;
}

// Novo orçamento do empreiteiro pelo modelo (itens da planilha base com quantidade 1 para ajustar).
export async function criarOrcamentoEmpreiteiro(obraId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const titulo = up(txt(form, "titulo")) ?? "MÃO DE OBRA EMPREITEIRO - ESTRUTURA ATÉ REBOCO E CONTRAPISO";
  const { data: cot, error } = await supabase
    .from("cotacoes")
    .insert({ empresa_id: empresaId, obra_id: obraId, numero: await proximoNumero(supabase), titulo, tipo: "empreiteiro", escopo_incluso: ESCOPO_INCLUSO, escopo_nao_incluso: ESCOPO_NAO_INCLUSO })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const { error: e2 } = await supabase.from("cotacao_itens").insert(
    MODELO_EMPREITEIRO.map((i, n) => ({
      empresa_id: empresaId,
      cotacao_id: cot.id,
      ordem: n + 1,
      descricao: i.descricao.toUpperCase(),
      quantidade: i.quantidade,
      unidade: i.unidade,
      tipo: "servico",
      construido: i.construido,
      rateio: rateioPadrao(i.descricao),
    })),
  );
  if (e2) throw new Error(e2.message);
  atualizar(obraId);
  redirect(`/obras/${obraId}/empreiteiro/${cot.id}`);
}

// Planilha lida no navegador (aba "Empreiteiro" de um empreiteiro ou o "Mapa de Cotações").
// Sem cotação: cria uma nova com os itens da planilha. Com cotação: lança os preços na coluna de cada empreiteiro.
export async function importarPlanilhaEmpreiteiro(obraId: string, cotacaoId: string | null, lida: PlanilhaEmpreiteiro): Promise<{ erro?: string; id?: string; resumo?: string }> {
  const { supabase, empresaId } = await exigirEmpresa();
  if (!lida.itens.length) return { erro: "A planilha não tem itens." };
  let cotId = cotacaoId;
  if (!cotId) {
    const { data, error } = await supabase
      .from("cotacoes")
      .insert({
        empresa_id: empresaId,
        obra_id: obraId,
        numero: await proximoNumero(supabase),
        titulo: "MÃO DE OBRA EMPREITEIRO - ESTRUTURA ATÉ REBOCO E CONTRAPISO",
        tipo: "empreiteiro",
        escopo_incluso: lida.incluso ?? ESCOPO_INCLUSO,
        escopo_nao_incluso: lida.naoIncluso ?? ESCOPO_NAO_INCLUSO,
      })
      .select("id")
      .single();
    if (error) return { erro: error.message };
    cotId = data.id as string;
  }

  const { data: existentes } = await supabase.from("cotacao_itens").select("id, descricao, ordem").eq("cotacao_id", cotId).order("ordem");
  const casados = casarItens(lida.itens, existentes ?? []);
  let ordem = Math.max(0, ...(existentes ?? []).map((e) => e.ordem));
  const ids: string[] = [];
  let novos = 0;
  for (let k = 0; k < lida.itens.length; k++) {
    const it = lida.itens[k];
    if (casados[k]) {
      ids.push(casados[k]!);
      continue;
    }
    const { data, error } = await supabase
      .from("cotacao_itens")
      .insert({ empresa_id: empresaId, cotacao_id: cotId, ordem: ++ordem, descricao: it.descricao.replace(/\.$/, "").toUpperCase(), quantidade: it.quantidade, unidade: it.unidade, tipo: "servico", construido: it.construido, na_abertura: it.construido, ...(it.coeficiente != null ? { coeficiente: it.coeficiente } : {}), rateio: rateioPadrao(it.descricao) })
      .select("id")
      .single();
    if (error) return { erro: error.message };
    ids.push(data.id as string);
    novos++;
  }

  const { data: props } = await supabase.from("cotacao_propostas").select("id, fornecedor_id").eq("cotacao_id", cotId);
  const nomes: string[] = [];
  for (let n = 0; n < lida.propostas.length; n++) {
    const p = lida.propostas[n];
    if (!p.empreiteiro) continue;
    const fornecedorId = await fornecedorPorNome(supabase, empresaId, p.empreiteiro);
    if (p.cnpj || p.contato) {
      const { data: f } = await supabase.from("fornecedores").select("cnpj, telefone").eq("id", fornecedorId).single();
      await supabase.from("fornecedores").update({ cnpj: f?.cnpj || p.cnpj, telefone: f?.telefone || p.contato }).eq("id", fornecedorId);
    }
    const dados = {
      ...(p.prazo ? { prazo_entrega: up(p.prazo) } : {}),
      ...(p.condicao ? { condicao_pagamento: up(p.condicao) } : {}),
      ...(p.validade ? { validade: up(p.validade) } : {}),
    };
    let propostaId = props?.find((x) => x.fornecedor_id === fornecedorId)?.id as string | undefined;
    if (propostaId) await supabase.from("cotacao_propostas").update(dados).eq("id", propostaId);
    else {
      const { data, error } = await supabase
        .from("cotacao_propostas")
        .insert({ empresa_id: empresaId, cotacao_id: cotId, fornecedor_id: fornecedorId, ordem: (props?.length ?? 0) + n + 1, ...dados })
        .select("id")
        .single();
      if (error) return { erro: error.message };
      propostaId = data.id as string;
    }
    const precos = lida.itens
      .map((it, k) => ({ empresa_id: empresaId, cotacao_id: cotId, proposta_id: propostaId, item_id: ids[k], valor_unitario: it.precos[n] }))
      .filter((x) => x.valor_unitario != null && x.valor_unitario >= 0);
    if (precos.length) {
      const { error } = await supabase.from("cotacao_precos").upsert(precos, { onConflict: "proposta_id,item_id" });
      if (error) return { erro: error.message };
    }
    nomes.push(`${p.empreiteiro.toUpperCase()} (${precos.length} preços)`);
  }
  atualizar(obraId);
  const { data: depois } = await supabase.from("cotacao_propostas").select("condicao_pagamento, prazo_entrega, fornecedores(nome)").eq("cotacao_id", cotId);
  const aviso = avisoBasico(
    (depois ?? []).map((x) => ({ fornecedor: String((x.fornecedores as unknown as { nome?: string } | null)?.nome ?? ""), condicao: x.condicao_pagamento, prazo: x.prazo_entrega })),
    true,
  ).replace("Preencha antes de salvar. Falta", " Atenção, falta preencher no mapa");
  return { id: cotId, resumo: `${nomes.join(", ") || "Nenhum empreiteiro com preço"}${novos ? ` · ${novos} itens novos` : ""}.${aviso}` };
}

// Item do orçamento do empreiteiro: descrição, quantidade, unidade, se é área construída e o rateio por etapa.
export async function salvarItemEmpreiteiro(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = txt(form, "id");
  const descricao = up(txt(form, "descricao")) ?? "";
  const quantidade = valorBr(txt(form, "quantidade"));
  if (!descricao) throw new Error("Informe a descrição do item.");
  if (!(quantidade > 0)) throw new Error("A quantidade precisa ser maior que zero.");
  const rateio: Rateio = form.has("rateio") ? lerRateioTexto(String(form.get("rateio"))) : rateioPadrao(descricao);
  if (!txt(form, "orcamento_item_id") && rateio.length && Math.abs(somaRateio(rateio) - 100) > 0.01) throw new Error(`O rateio por etapa deve somar 100% (está em ${somaRateio(rateio)}%).`);
  const linha = {
    descricao, quantidade, unidade: txt(form, "unidade"), construido: form.get("construido") === "on", na_abertura: form.get("construido") === "on", // abertura = grupo Casa - Geral
    ...(form.has("coeficiente") ? { coeficiente: Number.isFinite(valorBr(txt(form, "coeficiente"))) && valorBr(txt(form, "coeficiente")) >= 0 ? valorBr(txt(form, "coeficiente")) : 1 } : {}),
    ...(form.has("rateio") || !id ? { rateio } : {}),
    ...(form.has("orcamento_item_id") ? { orcamento_item_id: txt(form, "orcamento_item_id") } : {}),
  };
  let error;
  if (id) ({ error } = await supabase.from("cotacao_itens").update(linha).eq("id", id).eq("cotacao_id", cotacaoId));
  else {
    const { data: ultimo } = await supabase.from("cotacao_itens").select("ordem").eq("cotacao_id", cotacaoId).order("ordem", { ascending: false }).limit(1).maybeSingle();
    ({ error } = await supabase.from("cotacao_itens").insert({ ...linha, tipo: "servico", empresa_id: empresaId, cotacao_id: cotacaoId, ordem: (ultimo?.ordem ?? 0) + 1 }));
  }
  if (error) throw new Error(error.message);
  atualizar(obraId);
}

export async function excluirItemEmpreiteiro(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("cotacao_itens").delete().eq("id", String(form.get("id"))).eq("cotacao_id", cotacaoId);
  if (error) throw new Error(error.message);
  atualizar(obraId);
}

export async function salvarEscopo(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const titulo = up(txt(form, "titulo"));
  const { error } = await supabase
    .from("cotacoes")
    .update({ ...(titulo ? { titulo } : {}), escopo_incluso: txt(form, "escopo_incluso"), escopo_nao_incluso: txt(form, "escopo_nao_incluso"), obs: up(txt(form, "obs")) })
    .eq("id", cotacaoId)
    .eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  atualizar(obraId);
}

export async function salvarValidade(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("cotacao_propostas").update({ validade: up(txt(form, "validade")) }).eq("id", String(form.get("proposta_id"))).eq("cotacao_id", cotacaoId);
  if (error) throw new Error(error.message);
  atualizar(obraId);
}

// Escolhe o empreiteiro da cotação e lança os preços dele no Orçamento, já repartidos nas etapas.
// Trocar de empreiteiro (ou reaplicar depois de mudar preços) substitui as linhas que vieram desta cotação.
export async function escolherEmpreiteiro(obraId: string, cotacaoId: string, form: FormData) {
  const propostaId = txt(form, "proposta_id");
  let r: { erro?: string; ok?: string } = {};
  if (propostaId) {
    // Só fecha com condição de pagamento e prazo preenchidos no mapa.
    const { supabase } = await exigirEmpresa();
    const { data: b } = await supabase.from("cotacao_propostas").select("condicao_pagamento, prazo_entrega").eq("id", propostaId).single();
    const falta = faltaBasico({ condicao: b?.condicao_pagamento, prazo: b?.prazo_entrega }, true);
    if (falta.length) r = { erro: `Antes de escolher, preencha no mapa ${falta.join(" e ")} desse empreiteiro e salve.` };
  }
  if (!r.erro) r = await aplicarNoOrcamento(obraId, cotacaoId, propostaId);
  const voltar = txt(form, "voltar") ?? `/obras/${obraId}/empreiteiro/${cotacaoId}`;
  const sep = voltar.includes("?") ? "&" : "?";
  redirect(`${voltar}${sep}${r.erro ? `erro=${encodeURIComponent(r.erro)}` : `ok=${encodeURIComponent(r.ok ?? "")}`}`);
}

// Reaplica no orçamento o empreiteiro já escolhido (ex.: a quantidade mudou no Quantitativo). Sem escolhido, não faz nada.
export async function reaplicarEmpreiteiro(obraId: string, cotacaoId: string): Promise<{ erro?: string; ok?: string }> {
  const { supabase } = await exigirEmpresa();
  const { data: cot } = await supabase.from("cotacoes").select("proposta_escolhida_id").eq("id", cotacaoId).eq("obra_id", obraId).maybeSingle();
  if (!cot?.proposta_escolhida_id) return {};
  return aplicarNoOrcamento(obraId, cotacaoId, cot.proposta_escolhida_id);
}

async function aplicarNoOrcamento(obraId: string, cotacaoId: string, propostaId: string | null): Promise<{ erro?: string; ok?: string }> {
  const { supabase, empresaId } = await exigirEmpresa();
  if (!propostaId) {
    const { error } = await supabase.from("orcamento_itens").delete().eq("cotacao_id", cotacaoId).eq("obra_id", obraId);
    if (error) return { erro: error.message };
    // Itens da EAP com o preço desta cotação continuam no orçamento, só com a quantidade zerada.
    await supabase.from("orcamento_itens").update({ quantidade: 0, preco_cotacao_id: null }).eq("preco_cotacao_id", cotacaoId).eq("obra_id", obraId);
    await supabase.from("cotacoes").update({ proposta_escolhida_id: null }).eq("id", cotacaoId);
    atualizar(obraId);
    return { ok: "Mão de obra do empreiteiro retirada do orçamento." };
  }
  const [{ data: cot }, { data: itens }, { data: precos }, { data: prop }, { data: etapas }] = await Promise.all([
    supabase.from("cotacoes").select("abertura").eq("id", cotacaoId).single(),
    supabase.from("cotacao_itens").select("id, descricao, quantidade, unidade, rateio, ordem, na_abertura, previsto, orcamento_item_id").eq("cotacao_id", cotacaoId).order("ordem"),
    supabase.from("cotacao_precos").select("item_id, valor_unitario").eq("proposta_id", propostaId),
    supabase.from("cotacao_propostas").select("id, fornecedores(nome)").eq("id", propostaId).eq("cotacao_id", cotacaoId).maybeSingle(),
    supabase.from("etapas").select("id, nome, ordem").eq("obra_id", obraId).order("ordem"),
  ]);
  if (!prop) return { erro: "Empreiteiro não encontrado nesta cotação." };
  const nome = (prop.fornecedores as unknown as { nome: string } | null)?.nome ?? "EMPREITEIRO";
  const preco = new Map((precos ?? []).map((p) => [p.item_id as string, Number(p.valor_unitario)]));
  const faltam = (itens ?? []).filter((i) => !preco.has(i.id));
  if (faltam.length) return { erro: `${nome} não tem preço em ${faltam.length} ${faltam.length > 1 ? "itens" : "item"} (${faltam.map((i) => i.descricao).slice(0, 3).join("; ")}). Preencha no mapa ou zere o item.` };
  const todasExec = linhasExecucao(itens ?? [], (id) => preco.get(id), (cot?.abertura ?? []) as Subitem[]);
  // Linhas ligadas a um item da EAP: o preço vai para esse item. As demais viram linhas "MO ..." pelo rateio (como antes).
  const { data: itensEap } = await supabase.from("orcamento_itens").select("id, etapa_id").eq("obra_id", obraId);
  const daObra = new Map((itensEap ?? []).map((i) => [i.id as string, i.etapa_id as string]));
  todasExec.forEach((l) => { if (l.orcamentoItemId && !daObra.has(l.orcamentoItemId)) l.orcamentoItemId = null; });
  const naEap = precosNaEap(todasExec);
  const linhasExec = todasExec.filter((l) => !l.orcamentoItemId);
  const semRateio = linhasExec.filter((l) => !l.rateio.length);
  if (semRateio.length) return { erro: `Escolha a etapa de: ${semRateio.map((l) => l.descricao).join("; ")}.` };

  // Etapas que a obra ainda não tem: cria no fim do orçamento (com a apropriação).
  const lista = [...(etapas ?? [])] as { id: string; nome: string; ordem: number }[];
  let ordem = Math.max(0, ...lista.map((e) => e.ordem));
  for (const l of linhasExec) {
    for (const r of l.rateio) {
      if (acharEtapa(r.etapa, lista)) continue;
      const { data, error } = await supabase.from("etapas").insert({ empresa_id: empresaId, obra_id: obraId, nome: r.etapa.toUpperCase(), ordem: ++ordem }).select("id, nome, ordem").single();
      if (error) return { erro: error.message };
      lista.push(data as { id: string; nome: string; ordem: number });
    }
  }
  await garantirApropriacoes(supabase, empresaId, obraId);

  const linhas = linhasExec.flatMap((l, k) =>
    l.rateio.map((r, n) => ({
      empresa_id: empresaId,
      obra_id: obraId,
      etapa_id: acharEtapa(r.etapa, lista)!.id,
      ordem: 900 + k * 10 + n,
      descricao: `MO ${nome} - ${l.descricao}${r.pct !== 100 ? ` (${String(r.pct).replace(".", ",")}%)` : ""}`,
      tipo: "servico",
      quantidade: Math.round(l.quantidade * r.pct * 100) / 10000,
      unidade: l.unidade,
      custo_unitario: l.preco,
      cotacao_id: cotacaoId,
    })),
  );
  const { error: e1 } = await supabase.from("orcamento_itens").delete().eq("cotacao_id", cotacaoId).eq("obra_id", obraId);
  if (e1) return { erro: e1.message };
  if (linhas.length) {
    const { error: e2 } = await supabase.from("orcamento_itens").insert(linhas);
    if (e2) return { erro: e2.message };
  }

  // EAP fonte única: o item ligado recebe o preço do empreiteiro escolhido. Itens que saíram do vínculo ficam zerados.
  const ligados = new Set(naEap.map((p) => p.orcamentoItemId));
  const { data: antigos } = await supabase.from("orcamento_itens").select("id").eq("obra_id", obraId).eq("preco_cotacao_id", cotacaoId);
  const soltar = (antigos ?? []).map((a) => a.id as string).filter((x) => !ligados.has(x));
  if (soltar.length) await supabase.from("orcamento_itens").update({ quantidade: 0, preco_cotacao_id: null }).in("id", soltar);
  for (const p of naEap) {
    const { error } = await supabase
      .from("orcamento_itens")
      .update({ quantidade: p.quantidade, unidade: p.unidade, custo_unitario: p.custo, preco_cotacao_id: cotacaoId, preco_base: false })
      .eq("id", p.orcamentoItemId)
      .eq("obra_id", obraId);
    if (error) return { erro: error.message };
  }

  // Sem duplicar: a "Mão de obra empreiteiro" estimada (EAP base) nas mesmas etapas fica com quantidade zero.
  const usadas = [...new Set([...linhas.map((l) => l.etapa_id), ...naEap.map((p) => daObra.get(p.orcamentoItemId)!)])];
  const { data: estimadas } = await supabase.from("orcamento_itens").select("id, descricao, quantidade").eq("obra_id", obraId).is("cotacao_id", null).is("preco_cotacao_id", null).in("etapa_id", usadas);
  const zerar = (estimadas ?? []).filter((x) => Number(x.quantidade) !== 0 && ehEstimativaMoEmpreiteiro(x.descricao));
  if (zerar.length) await supabase.from("orcamento_itens").update({ quantidade: 0 }).in("id", zerar.map((x) => x.id));

  await supabase.from("cotacoes").update({ proposta_escolhida_id: propostaId }).eq("id", cotacaoId);
  atualizar(obraId);
  const total = linhas.reduce((s, l) => s + Math.round(l.quantidade * l.custo_unitario * 100) / 100, 0) + naEap.reduce((s, p) => s + Math.round(p.quantidade * p.custo * 100) / 100, 0);
  return {
    ok: `${nome} no orçamento: ${total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} em ${usadas.length} etapas.${zerar.length ? ` ${zerar.length} ${zerar.length > 1 ? "linhas estimadas" : "linha estimada"} de "Mão de obra empreiteiro" ficaram com quantidade zero para não contar duas vezes.` : ""}`,
  };
}

// Contrato de medição do empreiteiro escolhido, com os itens e preços da cotação (e o cronograma, se houver).
export async function gerarContratoEmpreiteiro(obraId: string, cotacaoId: string) {
  const { supabase, empresaId } = await exigirEmpresa();
  const { data: cot } = await supabase.from("cotacoes").select("titulo, inicio, proposta_escolhida_id, contrato_id").eq("id", cotacaoId).eq("obra_id", obraId).single();
  const voltar = `/obras/${obraId}/empreiteiro/${cotacaoId}`;
  if (!cot?.proposta_escolhida_id) redirect(`${voltar}?erro=${encodeURIComponent("Escolha o empreiteiro antes de gerar o contrato.")}`);
  if (cot.contrato_id) redirect(`/obras/${obraId}/contratos/${cot.contrato_id}`);
  const { data: prop } = await supabase.from("cotacao_propostas").select("fornecedores(nome)").eq("id", cot.proposta_escolhida_id).single();
  const { data: ultimo } = await supabase.from("contratos").select("numero").eq("obra_id", obraId).order("numero", { ascending: false }).limit(1).maybeSingle();
  const { data: contrato, error } = await supabase
    .from("contratos")
    .insert({
      empresa_id: empresaId,
      obra_id: obraId,
      numero: (ultimo?.numero ?? 0) + 1,
      empreiteiro: (prop?.fornecedores as unknown as { nome: string } | null)?.nome ?? "EMPREITEIRO",
      objeto: cot.titulo,
      inicio: cot.inicio,
    })
    .select("id")
    .single();
  if (error) redirect(`${voltar}?erro=${encodeURIComponent(error.message)}`);
  await supabase.from("cotacoes").update({ contrato_id: contrato.id }).eq("id", cotacaoId);
  const r = await sincronizarContrato(supabase, empresaId, cotacaoId, contrato.id, cot.proposta_escolhida_id);
  if (r) redirect(`${voltar}?erro=${encodeURIComponent(r)}`);
  atualizar(obraId);
  redirect(`/obras/${obraId}/contratos/${contrato.id}`);
}

// Leva para o contrato o que mudou na cotação (itens, quantidades, preços do escolhido e cronograma).
// Itens do contrato que não vieram da cotação, e as medições, ficam como estão.
export async function atualizarContratoPelaCotacao(obraId: string, cotacaoId: string, voltar: string) {
  const { supabase, empresaId } = await exigirEmpresa();
  const { data: cot } = await supabase.from("cotacoes").select("contrato_id, proposta_escolhida_id").eq("id", cotacaoId).eq("obra_id", obraId).single();
  let erro: string | null = null;
  if (!cot?.contrato_id || !cot.proposta_escolhida_id) erro = "A cotação não tem contrato ou empreiteiro escolhido.";
  else {
    const { data: prop } = await supabase.from("cotacao_propostas").select("fornecedores(nome)").eq("id", cot.proposta_escolhida_id).single();
    const nome = (prop?.fornecedores as unknown as { nome: string } | null)?.nome;
    if (nome) await supabase.from("contratos").update({ empreiteiro: nome }).eq("id", cot.contrato_id);
    erro = await sincronizarContrato(supabase, empresaId, cotacaoId, cot.contrato_id, cot.proposta_escolhida_id);
  }
  atualizar(obraId);
  redirect(`${voltar}?${erro ? `erro=${encodeURIComponent(erro)}` : "ok=Contrato atualizado pela cotação."}`);
}

async function sincronizarContrato(supabase: Supa, empresaId: string, cotacaoId: string, contratoId: string, propostaId: string): Promise<string | null> {
  const [{ data: cot }, { data: itens }, { data: precos }, { data: atuais }] = await Promise.all([
    supabase.from("cotacoes").select("abertura").eq("id", cotacaoId).single(),
    supabase.from("cotacao_itens").select("id, descricao, quantidade, unidade, ordem, rateio, na_abertura, previsto, orcamento_item_id").eq("cotacao_id", cotacaoId).order("ordem"),
    supabase.from("cotacao_precos").select("item_id, valor_unitario").eq("proposta_id", propostaId),
    supabase.from("contrato_itens").select("id, cotacao_item_id, cotacao_sub").eq("contrato_id", contratoId),
  ]);
  const preco = new Map((precos ?? []).map((p) => [p.item_id as string, Number(p.valor_unitario)]));
  const linhas = linhasExecucao(itens ?? [], (id) => preco.get(id), (cot?.abertura ?? []) as Subitem[]);
  const usados = new Set<string>();
  for (const [k, l] of linhas.entries()) {
    const linha = { descricao: l.descricao.toUpperCase(), unidade: l.unidade?.toUpperCase() ?? null, quantidade: l.quantidade, preco_unitario: l.preco, previsto: l.previsto, ordem: k + 1, orcamento_item_id: l.orcamentoItemId };
    const existe = atuais?.find((a) => (l.itemId ? a.cotacao_item_id === l.itemId : a.cotacao_sub === l.subId));
    if (existe) usados.add(existe.id);
    const { error } = existe
      ? await supabase.from("contrato_itens").update(linha).eq("id", existe.id)
      : await supabase.from("contrato_itens").insert({ ...linha, empresa_id: empresaId, contrato_id: contratoId, cotacao_item_id: l.itemId, cotacao_sub: l.subId });
    if (error) return error.message;
  }
  // Sem duplicar: linhas que vieram da cotação e não existem mais nela (ex.: área construída que foi aberta
  // em subitens) saem do contrato, se ainda não foram medidas. As já medidas ficam e o aviso volta.
  const sobras = (atuais ?? []).filter((a) => (a.cotacao_item_id || a.cotacao_sub) && !usados.has(a.id));
  const medidas: string[] = [];
  for (const s of sobras) {
    const { data: med } = await supabase.from("contrato_medicao_itens").select("quantidade").eq("item_id", s.id).neq("quantidade", 0).limit(1);
    if (med?.length) medidas.push(s.id);
    else await supabase.from("contrato_itens").delete().eq("id", s.id);
  }
  return medidas.length ? `${medidas.length} ${medidas.length > 1 ? "itens antigos já medidos ficaram" : "item antigo já medido ficou"} no contrato: confira para não medir em dobro.` : null;
}

// Cronograma físico-financeiro do empreiteiro: fração de cada linha (item ou subitem da abertura) em cada mês (mês 1 = início).
// Se já houver contrato, o previsto dele acompanha (as medições não mudam).
export async function salvarCronogramaEmpreiteiro(
  obraId: string,
  cotacaoId: string,
  linhas: { etapa_id: string; mes: string; percentual: number }[],
  meses: string[],
): Promise<{ erro?: string }> {
  const { supabase } = await exigirEmpresa();
  if (linhas.some((l) => !(l.percentual >= 0 && l.percentual <= 1))) return { erro: "Cada mês deve ficar entre 0% e 100%." };
  const { data: itens } = await supabase.from("cotacao_itens").select("id").eq("cotacao_id", cotacaoId);
  const { data: cot } = await supabase.from("cotacoes").select("contrato_id, abertura").eq("id", cotacaoId).eq("obra_id", obraId).single();
  const vetor = (chave: string) => {
    const arr = meses.map((m) => linhas.find((l) => l.etapa_id === chave && l.mes === m)?.percentual ?? 0);
    while (arr.length && !arr.at(-1)) arr.pop();
    return arr.length ? arr : null;
  };
  const abertura = ((cot?.abertura ?? []) as Subitem[]).map((s) => ({ ...s, previsto: vetor(`s:${s.id}`) }));
  const { error } = await supabase.from("cotacoes").update({ inicio: meses[0], abertura }).eq("id", cotacaoId);
  if (error) return { erro: error.message };
  for (const i of itens ?? []) {
    const previsto = vetor(`i:${i.id}`);
    const { error: e } = await supabase.from("cotacao_itens").update({ previsto }).eq("id", i.id);
    if (e) return { erro: e.message };
    if (cot?.contrato_id) await supabase.from("contrato_itens").update({ previsto }).eq("contrato_id", cot.contrato_id).eq("cotacao_item_id", i.id);
  }
  if (cot?.contrato_id) {
    for (const s of abertura) await supabase.from("contrato_itens").update({ previsto: s.previsto }).eq("contrato_id", cot.contrato_id).eq("cotacao_sub", s.id);
    await supabase.from("contratos").update({ inicio: meses[0] }).eq("id", cot.contrato_id);
  }
  atualizar(obraId);
  return {};
}

// Abertura do preço do m² em subitens: descrição, peso (%) e destino na EAP. O cronograma de cada subitem é mantido.
// Destino (sub_destino): "i:<id>" = item do orçamento que recebe o valor; "n:<etapa_id>" = cria o item nessa etapa
// (com o nome do subitem) e liga; "e:<ETAPA>" = sem vínculo, vira linha própria "MO ..." na etapa (como antes).
export async function salvarAbertura(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const [{ data: cot }, { data: etapas }, { data: itensEap }] = await Promise.all([
    supabase.from("cotacoes").select("abertura").eq("id", cotacaoId).eq("obra_id", obraId).single(),
    supabase.from("etapas").select("id, nome").eq("obra_id", obraId),
    supabase.from("orcamento_itens").select("id, etapa_id").eq("obra_id", obraId),
  ]);
  const antes = (cot?.abertura ?? []) as Subitem[];
  const ids = form.getAll("sub_id").map(String);
  const excluir = form.getAll("sub_excluir").map(String);
  const nova: Subitem[] = [];
  for (const [k, id] of ids.entries()) {
    const descricao = String(form.getAll("sub_descricao")[k] ?? "").trim();
    if (!descricao || excluir.includes(id)) continue;
    const peso = valorBr(String(form.getAll("sub_peso")[k] ?? ""));
    const destino = String(form.getAll("sub_destino")[k] ?? "");
    let etapa = "ESTRUTURA";
    let item: string | null = null;
    if (destino.startsWith("i:")) {
      item = destino.slice(2);
      const etapaId = itensEap?.find((i) => i.id === item)?.etapa_id;
      etapa = etapas?.find((e) => e.id === etapaId)?.nome ?? etapa;
      if (!etapaId) item = null;
    } else if (destino.startsWith("n:")) {
      const e = etapas?.find((x) => x.id === destino.slice(2));
      if (e) {
        etapa = e.nome;
        const { data, error } = await supabase
          .from("orcamento_itens")
          .insert({ empresa_id: empresaId, obra_id: obraId, etapa_id: e.id, ordem: 800 + k, descricao: nomeItemEap(descricao), tipo: "servico", quantidade: 0, unidade: "vb", custo_unitario: 0 })
          .select("id")
          .single();
        if (error) throw new Error(error.message);
        item = data.id as string;
      }
    } else if (destino.startsWith("e:")) etapa = destino.slice(2).trim().toUpperCase() || etapa;
    nova.push({ id: id || crypto.randomUUID(), descricao, peso: Number.isFinite(peso) && peso > 0 ? peso : 0, etapa, item, previsto: antes.find((a) => a.id === id)?.previsto ?? null });
  }
  const soma = Math.round(nova.reduce((s, x) => s + x.peso, 0) * 100) / 100;
  if (Math.abs(soma - 100) > 0.005) throw new Error(`A abertura precisa somar 100% (está em ${String(soma).replace(".", ",")}%).`);
  const { error } = await supabase.from("cotacoes").update({ abertura: nova }).eq("id", cotacaoId);
  if (error) throw new Error(error.message);
  await sincronizarAbertura(supabase, cotacaoId);
  // Com empreiteiro escolhido, o orçamento já recebe os novos valores dos subitens.
  const r = await reaplicarEmpreiteiro(obraId, cotacaoId);
  if (r.erro) throw new Error(r.erro);
  atualizar(obraId);
}

// A abertura em subitens vale para todo o grupo Casa - Geral: na_abertura acompanha construido.
async function sincronizarAbertura(supabase: Supa, cotacaoId: string) {
  await supabase.from("cotacao_itens").update({ na_abertura: true }).eq("cotacao_id", cotacaoId).eq("construido", true).eq("na_abertura", false);
  await supabase.from("cotacao_itens").update({ na_abertura: false }).eq("cotacao_id", cotacaoId).eq("construido", false).eq("na_abertura", true);
}

// Preenche a abertura com um modelo (o padrão do cronograma do empreiteiro ou um salvo) e marca a área construída para ser aberta.
// Cada subitem é ligado ao item da EAP de mesmo nome na etapa; se a obra não tiver o item, ele é criado (zerado) na etapa.
export async function usarAberturaModelo(obraId: string, cotacaoId: string, form?: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const modeloId = form ? txt(form, "modelo_id") : null;
  let modelo: SubitemModelo[] = MODELO_PADRAO;
  if (modeloId) {
    const { data } = await supabase.from("modelos_abertura").select("subitens").eq("id", modeloId).maybeSingle();
    if (data) modelo = data.subitens as SubitemModelo[];
  }
  const [{ data: etapas }, { data: itensEap }] = await Promise.all([
    supabase.from("etapas").select("id, nome").eq("obra_id", obraId),
    supabase.from("orcamento_itens").select("id, etapa_id, descricao").eq("obra_id", obraId),
  ]);
  const ligados = ligarModelo(modelo, etapas ?? [], itensEap ?? []);
  for (const [k, l] of ligados.entries()) {
    if (!l.criar || !l.etapaId) continue;
    const { data, error } = await supabase
      .from("orcamento_itens")
      .insert({ empresa_id: empresaId, obra_id: obraId, etapa_id: l.etapaId, ordem: 800 + k, descricao: l.criar, tipo: "servico", quantidade: 0, unidade: "vb", custo_unitario: 0 })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    l.sub.item = data.id as string;
  }
  const { error } = await supabase
    .from("cotacoes")
    .update({ abertura: ligados.map((l) => ({ ...l.sub, id: crypto.randomUUID() })) })
    .eq("id", cotacaoId)
    .eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  await sincronizarAbertura(supabase, cotacaoId);
  atualizar(obraId);
}

// Salva a abertura desta cotação como modelo da empresa (mesmo nome substitui). O vínculo vai pelo nome do item da EAP.
export async function salvarModeloAbertura(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const nome = up(txt(form, "nome_modelo"));
  if (!nome) throw new Error("Dê um nome ao modelo.");
  const [{ data: cot }, { data: itensEap }] = await Promise.all([
    supabase.from("cotacoes").select("abertura").eq("id", cotacaoId).eq("obra_id", obraId).single(),
    supabase.from("orcamento_itens").select("id, descricao").eq("obra_id", obraId),
  ]);
  const subitens: SubitemModelo[] = ((cot?.abertura ?? []) as Subitem[]).map((x) => ({
    descricao: x.descricao, peso: x.peso, etapa: x.etapa, previsto: x.previsto ?? null, item: itensEap?.find((i) => i.id === x.item)?.descricao ?? null,
  }));
  const { error } = await supabase.from("modelos_abertura").upsert({ empresa_id: empresaId, nome, subitens }, { onConflict: "empresa_id,nome" });
  if (error) throw new Error(error.message);
  atualizar(obraId);
}
