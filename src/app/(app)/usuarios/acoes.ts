"use server";

import { revalidatePath } from "next/cache";
import { AREAS, exigirAdmin } from "@/lib/sessao";

export type EstadoUsuarios = { erro?: string; ok?: string };

const areasDoForm = (form: FormData) => {
  const validas = new Set<string>(AREAS.map((a) => a.id));
  return form.getAll("permissoes").map(String).filter((a) => validas.has(a));
};

// Cadastra o e-mail do colaborador. Quando ele criar a conta com esse e-mail, entra na empresa com estas permissões.
export async function convidar(_: EstadoUsuarios, form: FormData): Promise<EstadoUsuarios> {
  const { supabase, empresaId } = await exigirAdmin();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { erro: "Digite um e-mail válido." };
  const permissoes = areasDoForm(form);
  if (!permissoes.length) return { erro: "Marque pelo menos uma permissão." };

  const { data: jaMembro } = await supabase.from("membros").select("user_id").eq("empresa_id", empresaId).eq("email", email).maybeSingle();
  if (jaMembro) return { erro: "Esse e-mail já é usuário da empresa." };

  const { error } = await supabase.from("convites").upsert({ empresa_id: empresaId, email, permissoes }, { onConflict: "empresa_id,email" });
  if (error) return { erro: error.message.includes("convites") ? "O banco ainda não tem usuários. Rode o SQL de usuários e aprovação no Supabase." : error.message };
  revalidatePath("/usuarios");
  return { ok: `Convite salvo para ${email}.` };
}

export async function cancelarConvite(email: string) {
  const { supabase, empresaId } = await exigirAdmin();
  const { error } = await supabase.from("convites").delete().eq("empresa_id", empresaId).eq("email", email);
  if (error) throw new Error(error.message);
  revalidatePath("/usuarios");
}

export async function salvarPermissoes(userId: string, form: FormData) {
  const { supabase, empresaId } = await exigirAdmin();
  const { error } = await supabase.from("membros").update({ permissoes: areasDoForm(form) }).eq("empresa_id", empresaId).eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/usuarios");
}

export async function removerUsuario(userId: string) {
  const { supabase, empresaId, userId: eu } = await exigirAdmin();
  if (userId === eu) throw new Error("Você não pode remover a si mesmo.");
  const { error } = await supabase.from("membros").delete().eq("empresa_id", empresaId).eq("user_id", userId);
  if (error) throw new Error(error.message);
  revalidatePath("/usuarios");
}
