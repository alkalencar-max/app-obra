"use server";

import { revalidatePath } from "next/cache";
import { txt, valorBr } from "@/lib/campos";
import { exigirEmpresa } from "@/lib/sessao";
import { reaplicarEmpreiteiro } from "../empreiteiro/acoes";

const medida = (form: FormData, campo: string) => {
  const v = valorBr(txt(form, campo));
  return Number.isFinite(v) ? v : null;
};

// O banco (gatilho quantitativo_aplicar) leva a soma das linhas para o item da EAP e para o item do empreiteiro.
// Se o item do empreiteiro já tem empreiteiro escolhido, o orçamento é reaplicado com a nova quantidade.
async function depois(obraId: string, cotacaoItens: (string | null)[]) {
  const { supabase } = await exigirEmpresa();
  const ids = [...new Set(cotacaoItens.filter(Boolean))] as string[];
  if (ids.length) {
    const { data } = await supabase.from("cotacao_itens").select("cotacao_id").in("id", ids);
    for (const c of new Set((data ?? []).map((x) => x.cotacao_id as string))) await reaplicarEmpreiteiro(obraId, c);
  }
  revalidatePath(`/obras/${obraId}`, "layout");
}

export async function salvarLinhaQuantitativo(obraId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = txt(form, "id");
  const descricao = txt(form, "descricao");
  if (!descricao) throw new Error("Informe a descrição da linha.");
  const vezes = medida(form, "vezes");
  const linha = {
    grupo: (txt(form, "grupo") ?? "GERAL").toUpperCase(),
    descricao,
    unidade: txt(form, "unidade"),
    vezes: vezes ?? 1,
    comprimento: medida(form, "comprimento"),
    largura: medida(form, "largura"),
    altura: medida(form, "altura"),
    desconto: medida(form, "desconto") ?? 0,
    orcamento_item_id: txt(form, "orcamento_item_id"),
    cotacao_item_id: txt(form, "cotacao_item_id"),
    obs: txt(form, "obs"),
  };
  let antes: string | null = null;
  if (id) {
    const { data } = await supabase.from("quantitativo_linhas").select("cotacao_item_id").eq("id", id).maybeSingle();
    antes = (data?.cotacao_item_id as string | null) ?? null;
    const { error } = await supabase.from("quantitativo_linhas").update(linha).eq("id", id).eq("obra_id", obraId);
    if (error) throw new Error(error.message);
  } else {
    const { data: ultimo } = await supabase.from("quantitativo_linhas").select("ordem").eq("obra_id", obraId).order("ordem", { ascending: false }).limit(1).maybeSingle();
    const { error } = await supabase.from("quantitativo_linhas").insert({ ...linha, empresa_id: empresaId, obra_id: obraId, ordem: (ultimo?.ordem ?? 0) + 1 });
    if (error) throw new Error(error.message);
  }
  await depois(obraId, [antes, linha.cotacao_item_id]);
}

export async function excluirLinhaQuantitativo(obraId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const id = String(form.get("id"));
  const { data } = await supabase.from("quantitativo_linhas").select("cotacao_item_id").eq("id", id).maybeSingle();
  const { error } = await supabase.from("quantitativo_linhas").delete().eq("id", id).eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  await depois(obraId, [(data?.cotacao_item_id as string | null) ?? null]);
}
