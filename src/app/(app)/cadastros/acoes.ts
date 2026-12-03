"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { txt } from "@/lib/campos";
import { logoDoForm } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";
import { SITUACOES_OBRA } from "@/lib/formato";
import { vinculosObra } from "@/lib/vinculos-obra";

const repetido = (code: string | undefined, nome: string, oque: string) =>
  code === "23505" ? `Já existe ${oque} ${nome}. Use outro nome.` : null;

export async function salvarEmpresa(form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const nome = txt(form, "nome");
  if (!nome) throw new Error("Informe o nome da empresa.");
  const logo = logoDoForm(form, "logo");
  const { error } = await supabase
    .from("empresas")
    .update({ nome, cnpj: txt(form, "cnpj"), ...(logo !== undefined ? { logo } : {}) })
    .eq("id", empresaId);
  if (error) throw new Error(error.message);

  // Assinatura em gravação separada: se o SQL da assinatura ainda não rodou, o resto da empresa salva normal.
  const assinatura = logoDoForm(form, "assinatura");
  if (assinatura !== undefined || form.has("assinatura_nome")) {
    const { error: e } = await supabase
      .from("empresas")
      .update({ ...(assinatura !== undefined ? { assinatura } : {}), ...(form.has("assinatura_nome") ? { assinatura_nome: txt(form, "assinatura_nome") } : {}) })
      .eq("id", empresaId);
    // Banco ainda sem as colunas: só reclama se a pessoa tentou mandar uma imagem de assinatura.
    if (e && (assinatura !== undefined || !e.message.includes("assinatura"))) throw new Error(e.message);
  }
  revalidatePath("/", "layout");
}

// Inclui (sem id) ou altera (com id) um fornecedor da empresa. Vale para todas as obras.
export async function salvarFornecedor(form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = txt(form, "id");
  const nome = txt(form, "nome")?.toUpperCase();
  if (!nome) throw new Error("Informe o nome do fornecedor.");
  const linha = {
    nome,
    categoria: txt(form, "categoria"),
    cnpj: txt(form, "cnpj"),
    contato: txt(form, "contato"),
    telefone: txt(form, "telefone"),
    chave_pix: txt(form, "chave_pix"),
  };
  const { error } = id
    ? await supabase.from("fornecedores").update(linha).eq("id", id)
    : await supabase.from("fornecedores").insert({ ...linha, empresa_id: empresaId });
  if (error) throw new Error(repetido(error.code, nome, "o fornecedor") ?? error.message);
  revalidatePath("/", "layout");
}

// Inclui ou altera um grupo de custo (o "Grupo" do lançamento e da cotação).
export async function salvarGrupo(form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = txt(form, "id");
  const nome = txt(form, "nome")?.toUpperCase();
  if (!nome) throw new Error("Informe o nome do grupo.");
  const ordem = Number(txt(form, "ordem"));
  const linha = { nome, ...(Number.isFinite(ordem) && txt(form, "ordem") ? { ordem } : {}) };
  const { error } = id
    ? await supabase.from("grupos").update(linha).eq("id", id)
    : await supabase.from("grupos").insert({ ...linha, empresa_id: empresaId });
  if (error) throw new Error(repetido(error.code, nome, "o grupo") ?? error.message);
  revalidatePath("/", "layout");
}

export type EstadoExcluirObra = { erro?: string };

// Exclui uma obra que ainda não tem nada lançado. Obra com dados não é apagada: o caminho é marcar como "Concluída".
export async function excluirObra(obraId: string, _antes: EstadoExcluirObra, form: FormData): Promise<EstadoExcluirObra> {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) return { erro: "Só o administrador pode excluir obras." };
  const { data: obra } = await supabase.from("obras").select("nome").eq("id", obraId).maybeSingle();
  if (!obra) return { erro: "Obra não encontrada." };
  const digitado = (txt(form, "confirmacao") ?? "").trim().toUpperCase();
  if (digitado !== obra.nome.trim().toUpperCase()) return { erro: "Digite o nome da obra exatamente como está para confirmar." };

  const vinculos = await vinculosObra(supabase, obraId);
  if (vinculos.length) {
    return { erro: `Esta obra já tem ${vinculos.join(", ")}. Para não perder esses dados ela não pode ser excluída; mude a situação para "Concluída" para arquivá-la.` };
  }
  // Sobram só etapas sem valor e apropriações criadas automaticamente: saem junto com a obra.
  const { error } = await supabase.from("obras").delete().eq("id", obraId);
  if (error) return { erro: error.message };
  revalidatePath("/", "layout");
  redirect(txt(form, "voltar") === "cadastros" ? "/cadastros" : "/");
}

// Troca rápida da situação da obra (em andamento, pausada, concluída) direto em Cadastros.
export async function salvarSituacaoObra(form: FormData) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador pode alterar obras.");
  const id = txt(form, "id");
  const status = String(form.get("status") ?? "");
  if (!id || !SITUACOES_OBRA.some((s) => s.valor === status)) throw new Error("Situação inválida.");
  const { error } = await supabase.from("obras").update({ status }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}
