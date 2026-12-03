"use server";

import { revalidatePath } from "next/cache";
import { exigirEmpresa } from "@/lib/sessao";

// O administrador aprova a cotação (mapa) ou o pedido de compra: a partir daí o PDF sai com a assinatura.
// O banco confere de novo: só administrador consegue gravar a aprovação.
export async function aprovar(tabela: "cotacoes" | "pedidos", id: string, obraId: string) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador pode aprovar.");
  const { error } = await supabase.from(tabela).update({ aprovado_em: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
  revalidatePath("/aprovacoes");
}

// Estorna a aprovação: a cotação ou o pedido volta a "aguardando aprovação" e o PDF sai sem assinatura.
// Não mexe em parcelas nem pagamentos do pedido.
export async function estornarAprovacao(tabela: "cotacoes" | "pedidos", id: string, obraId: string) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador pode estornar a aprovação.");
  const { error } = await supabase.from(tabela).update({ aprovado_em: null }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
  revalidatePath("/aprovacoes");
}
