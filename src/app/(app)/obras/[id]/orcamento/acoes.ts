"use server";

import { revalidatePath } from "next/cache";
import { txt, valorBr } from "@/lib/campos";
import { garantirApropriacoes } from "@/lib/apropriacoes";
import { normalizar, type EtapaOrcamento } from "@/lib/orcamento";
import { aplicarEapBase } from "@/lib/eap-base";
import { exigirEmpresa } from "@/lib/sessao";

const TIPOS = ["material", "servico", "equipamento"];

export async function importarOrcamento(obraId: string, etapas: EtapaOrcamento[]): Promise<{ erro?: string; itens?: number }> {
  const { supabase, empresaId } = await exigirEmpresa();
  // Casa o nome da planilha com a etapa que já existe, mesmo com acento ou espaço diferente.
  const { data: existentes } = await supabase.from("etapas").select("nome").eq("obra_id", obraId);
  const porNome = new Map((existentes ?? []).map((e) => [normalizar(e.nome), e.nome as string]));
  const payload = etapas.map((e) => ({ ...e, nome: porNome.get(normalizar(e.nome)) ?? e.nome }));

  const { data, error } = await supabase.rpc("importar_orcamento", { p_obra_id: obraId, p_etapas: payload });
  if (error) return { erro: error.message };
  await garantirApropriacoes(supabase, empresaId, obraId);
  revalidatePath(`/obras/${obraId}`, "layout");
  return { itens: data as number };
}

function linhaItem(form: FormData) {
  const tipo = String(form.get("tipo") ?? "material");
  return {
    descricao: txt(form, "descricao") ?? "",
    tipo: TIPOS.includes(tipo) ? tipo : "material",
    quantidade: valorBr(txt(form, "quantidade")) || 0,
    unidade: txt(form, "unidade"),
    custo_unitario: valorBr(txt(form, "custo_unitario")) || 0,
  };
}

export async function salvarItem(obraId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = txt(form, "id");
  const linha = linhaItem(form);
  if (!linha.descricao) throw new Error("Informe a descrição do item.");
  const { error } = id
    ? await supabase.from("orcamento_itens").update({ ...linha, preco_base: false }).eq("id", id).eq("obra_id", obraId)
    : await supabase.from("orcamento_itens").insert({ ...linha, empresa_id: empresaId, obra_id: obraId, etapa_id: txt(form, "etapa_id"), ordem: 999 });
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

export async function excluirItem(obraId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("orcamento_itens").delete().eq("id", String(form.get("id"))).eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

// Cria a etapa no orçamento e uma apropriação com o mesmo nome, já ligada a ela (para lançar e cotar).
export async function novaEtapa(obraId: string, _antes: unknown, form: FormData): Promise<{ erro?: string; id?: string; nome?: string }> {
  const { supabase, empresaId } = await exigirEmpresa();
  const nome = txt(form, "nome")?.toUpperCase();
  if (!nome) return { erro: "Informe o nome da etapa." };
  const { data: ultima } = await supabase.from("etapas").select("ordem").eq("obra_id", obraId).order("ordem", { ascending: false }).limit(1).maybeSingle();
  const { data: etapa, error } = await supabase
    .from("etapas")
    .insert({ empresa_id: empresaId, obra_id: obraId, nome, ordem: (ultima?.ordem ?? 0) + 1 })
    .select("id")
    .single();
  if (error) return { erro: error.code === "23505" ? `Já existe a etapa ${nome} nesta obra.` : error.message };
  await supabase.from("apropriacoes").upsert(
    { empresa_id: empresaId, obra_id: obraId, nome, etapa_id: etapa.id },
    { onConflict: "obra_id,nome", ignoreDuplicates: true },
  );
  // Número da etapa na EAP: entra nessa posição e as seguintes descem uma.
  const posicao = Math.round(Number(txt(form, "posicao")));
  if (posicao >= 1) {
    const { data: todas } = await supabase.from("etapas").select("id").eq("obra_id", obraId).order("ordem").order("nome");
    const ids = (todas ?? []).map((e) => e.id as string).filter((x) => x !== etapa.id);
    ids.splice(Math.min(posicao - 1, ids.length), 0, etapa.id);
    const r = await reordenarEtapas(obraId, ids);
    if (r.erro) return { erro: r.erro };
  }
  revalidatePath(`/obras/${obraId}`, "layout");
  return { id: etapa.id, nome };
}

// Troca o nome da etapa. A apropriação criada junto com ela (mesmo nome) acompanha a troca.
export async function renomearEtapa(obraId: string, _antes: unknown, form: FormData): Promise<{ erro?: string; nome?: string }> {
  const { supabase } = await exigirEmpresa();
  const id = String(form.get("id"));
  const nome = txt(form, "nome")?.toUpperCase();
  if (!nome) return { erro: "Informe o nome da etapa." };
  const { data: atual } = await supabase.from("etapas").select("nome").eq("id", id).eq("obra_id", obraId).single();
  if (!atual) return { erro: "Etapa não encontrada." };
  if (atual.nome === nome) return { nome };
  const { error } = await supabase.from("etapas").update({ nome }).eq("id", id).eq("obra_id", obraId);
  if (error) return { erro: error.code === "23505" ? `Já existe a etapa ${nome} nesta obra.` : error.message };
  await supabase.from("apropriacoes").update({ nome }).eq("obra_id", obraId).eq("etapa_id", id).eq("nome", atual.nome);
  revalidatePath(`/obras/${obraId}`, "layout");
  return { nome };
}

// Grava a nova ordem das etapas (a primeira da lista fica com ordem 1).
export async function reordenarEtapas(obraId: string, ids: string[]): Promise<{ erro?: string }> {
  const { supabase } = await exigirEmpresa();
  const resultados = await Promise.all(ids.map((id, n) => supabase.from("etapas").update({ ordem: n + 1 }).eq("id", id).eq("obra_id", obraId)));
  const falha = resultados.find((r) => r.error);
  if (falha?.error) return { erro: falha.error.message };
  revalidatePath(`/obras/${obraId}`, "layout");
  return {};
}

// Completa o orçamento com as etapas e itens da EAP base que ainda faltam (nada do que já existe muda).
export async function completarComEapBase(obraId: string, _antes: unknown): Promise<{ erro?: string; etapas?: number; itens?: number }> {
  const { supabase, empresaId, admin } = await exigirEmpresa();
  if (!admin) return { erro: "Só o administrador pode aplicar a EAP base." };
  try {
    const r = await aplicarEapBase(supabase, empresaId, obraId);
    revalidatePath(`/obras/${obraId}`, "layout");
    return r;
  } catch (e) {
    return { erro: (e as Error).message };
  }
}

// Exclui uma etapa da EAP. Só sai etapa vazia: sem itens no orçamento e sem lançamentos nas apropriações dela.
// As apropriações sem uso da etapa saem junto; o cronograma da etapa também.
export async function excluirEtapa(obraId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const id = String(form.get("id"));
  const [{ count: itens }, { data: aprops }] = await Promise.all([
    supabase.from("orcamento_itens").select("id", { count: "exact", head: true }).eq("etapa_id", id),
    supabase.from("apropriacoes").select("id").eq("etapa_id", id),
  ]);
  if (itens) throw new Error("A etapa tem itens no orçamento. Exclua ou mova os itens antes.");
  const ids = (aprops ?? []).map((a) => a.id as string);
  if (ids.length) {
    const { count } = await supabase.from("lancamentos").select("id", { count: "exact", head: true }).in("apropriacao_id", ids);
    if (count) throw new Error("A etapa tem lançamentos. Mude a etapa das apropriações dela antes de excluir.");
    const { count: cots } = await supabase.from("cotacoes").select("id", { count: "exact", head: true }).in("apropriacao_id", ids);
    if (cots) throw new Error("A etapa tem cotações. Mude a apropriação das cotações antes de excluir.");
    await supabase.from("apropriacoes").delete().in("id", ids);
  }
  const { error } = await supabase.from("etapas").delete().eq("id", id).eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}
