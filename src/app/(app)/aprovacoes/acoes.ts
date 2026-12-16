"use server";

import { revalidatePath } from "next/cache";
import { exigirEmpresa } from "@/lib/sessao";
import { escolhidaDaCotacao } from "@/lib/melhor-proposta";

export type TabelaAprovacao = "cotacoes" | "pedidos" | "contrato_medicoes";

// O administrador aprova a cotação (mapa), o pedido de compra ou o boletim de medição do contrato: a partir daí o PDF sai com a assinatura.
// O banco confere de novo: só administrador consegue gravar a aprovação.
export async function aprovar(tabela: TabelaAprovacao, id: string, obraId: string) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador pode aprovar.");
  const dados: { aprovado_em: string; proposta_escolhida_id?: string } = { aprovado_em: new Date().toISOString() };
  // Cotação de material: o fornecedor indicado (melhor preço) fica gravado como o aprovado,
  // e o pedido do colaborador sai só dele.
  if (tabela === "cotacoes") {
    const { data: cot } = await supabase.from("cotacoes").select("*").eq("id", id).single();
    const c = cot as { tipo?: string; proposta_escolhida_id?: string | null } | null;
    if (c && c.tipo !== "empreiteiro" && !c.proposta_escolhida_id) {
      const melhor = await escolhidaDaCotacao(supabase, id, null);
      if (melhor) dados.proposta_escolhida_id = melhor;
    }
  }
  const { error } = await supabase.from(tabela).update(dados).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
  revalidatePath("/aprovacoes");
}

// Estorna a aprovação: a cotação ou o pedido volta a "aguardando aprovação" e o PDF sai sem assinatura.
// Não mexe em parcelas nem pagamentos do pedido.
export async function estornarAprovacao(tabela: TabelaAprovacao, id: string, obraId: string) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador pode estornar a aprovação.");
  const { error } = await supabase.from(tabela).update({ aprovado_em: null }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
  revalidatePath("/aprovacoes");
}

// Aprova de uma vez todos os boletins de medição que estão aguardando (da lista da aba Aprovações).
export async function aprovarMedicoes(ids: string[]) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador pode aprovar.");
  if (!ids.length) return;
  const { error } = await supabase.from("contrato_medicoes").update({ aprovado_em: new Date().toISOString() }).in("id", ids).is("aprovado_em", null);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}
