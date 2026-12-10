"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { txt } from "@/lib/campos";
import { exigirEmpresa } from "@/lib/sessao";

export type EstadoOrdem = { erro?: string; ok?: string };

// Troca o número e/ou o nome da ordem de compra (cotação + pedido, que usam o mesmo número)
// e acerta a descrição das parcelas no financeiro ("PED86 - NOME" vira "PED87 - NOVO NOME").
export async function renomearOrdem(obraId: string, cotacaoId: string, _: EstadoOrdem, form: FormData): Promise<EstadoOrdem> {
  const { supabase, empresaId } = await exigirEmpresa();

  const numero = Number(txt(form, "numero"));
  const titulo = txt(form, "titulo")?.toUpperCase();
  if (!Number.isInteger(numero) || numero <= 0) return { erro: "Informe um número inteiro maior que zero." };
  if (!titulo) return { erro: "Dê um nome à ordem de compra." };
  const data = txt(form, "data");

  const { data: cot } = await supabase
    .from("cotacoes")
    .select("numero, titulo, data, pedidos(id)")
    .eq("id", cotacaoId)
    .eq("obra_id", obraId)
    .maybeSingle();
  if (!cot) return { erro: "Ordem de compra não encontrada." };
  const ped = cot.pedidos as unknown as { id: string } | { id: string }[] | null;
  const pedidoId = (Array.isArray(ped) ? ped[0] : ped)?.id ?? null;

  const mudouData = !!data && data !== cot.data;
  if (numero === cot.numero && titulo === cot.titulo && !mudouData) return { ok: "Nada mudou." };

  if (numero !== cot.numero) {
    const [{ data: outraCot }, { data: outroPed }] = await Promise.all([
      supabase.from("cotacoes").select("id, titulo").eq("empresa_id", empresaId).eq("numero", numero).neq("id", cotacaoId).maybeSingle(),
      supabase.from("pedidos").select("id").eq("empresa_id", empresaId).eq("numero", numero).neq("cotacao_id", cotacaoId).maybeSingle(),
    ]);
    if (outraCot) return { erro: `O número ${numero} já é usado em COT${numero} - ${outraCot.titulo}. Escolha outro.` };
    if (outroPed) return { erro: `O número ${numero} já é usado no pedido PED${numero}. Escolha outro.` };
  }

  const { error } = await supabase.from("cotacoes").update({ numero, titulo, ...(mudouData ? { data } : {}) }).eq("id", cotacaoId).eq("obra_id", obraId);
  if (error) return { erro: error.code === "23505" ? `O número ${numero} já está em uso. Escolha outro.` : error.message };

  if (pedidoId) {
    if (numero !== cot.numero) {
      const { error: e } = await supabase.from("pedidos").update({ numero }).eq("id", pedidoId);
      if (e) {
        // Volta a cotação para o número antigo para não ficar cotação e pedido com números diferentes.
        await supabase.from("cotacoes").update({ numero: cot.numero, titulo: cot.titulo }).eq("id", cotacaoId);
        return { erro: e.code === "23505" ? `O número ${numero} já está em uso em outro pedido. Escolha outro.` : e.message };
      }
    }

    const { data: parcelas } = await supabase.from("lancamentos").select("id, descricao").eq("pedido_id", pedidoId);
    const antigoCompleto = `PED${cot.numero} - ${cot.titulo}`;
    const antigoNumero = `PED${cot.numero}`;
    for (const p of parcelas ?? []) {
      const d = String(p.descricao ?? "");
      let nova: string | null = null;
      if (d.startsWith(antigoCompleto)) nova = `PED${numero} - ${titulo}` + d.slice(antigoCompleto.length);
      else if (d.startsWith(antigoNumero) && !/\d/.test(d.charAt(antigoNumero.length))) nova = `PED${numero}` + d.slice(antigoNumero.length);
      if (nova && nova !== d) await supabase.from("lancamentos").update({ descricao: nova }).eq("id", p.id);
    }
  }

  revalidatePath(`/obras/${obraId}`, "layout");
  return { ok: pedidoId ? "Salvo. O pedido e as parcelas no financeiro foram atualizados." : "Salvo." };
}

// Troca a etapa (apropriação) e o grupo da cotação a qualquer momento, mesmo depois do pedido.
// As parcelas do pedido no financeiro (a pagar e pagas) mudam junto, para o gasto ir para a etapa nova.
export async function salvarEtapaOrdem(obraId: string, cotacaoId: string, _: EstadoOrdem, form: FormData): Promise<EstadoOrdem> {
  const { supabase } = await exigirEmpresa();
  const apropriacao_id = txt(form, "apropriacao_id") ?? null;
  const grupo_id = txt(form, "grupo_id") ?? null;

  const { data: cot } = await supabase
    .from("cotacoes")
    .select("apropriacao_id, grupo_id, pedidos(id)")
    .eq("id", cotacaoId)
    .eq("obra_id", obraId)
    .maybeSingle();
  if (!cot) return { erro: "Cotação não encontrada." };
  const ped = cot.pedidos as unknown as { id: string } | { id: string }[] | null;
  const pedidoId = (Array.isArray(ped) ? ped[0] : ped)?.id ?? null;
  if (pedidoId && !apropriacao_id) return { erro: "Esta cotação já tem pedido: escolha uma etapa." };
  if (apropriacao_id === cot.apropriacao_id && grupo_id === cot.grupo_id) return { ok: "Nada mudou." };

  const { error } = await supabase.from("cotacoes").update({ apropriacao_id, grupo_id }).eq("id", cotacaoId).eq("obra_id", obraId);
  if (error) return { erro: error.message };

  let parcelas = 0;
  if (pedidoId) {
    const { data, error: e } = await supabase.from("lancamentos").update({ apropriacao_id, grupo_id }).eq("pedido_id", pedidoId).select("id");
    if (e) return { erro: `A cotação mudou, mas as parcelas no financeiro não: ${e.message}` };
    parcelas = data?.length ?? 0;
  }

  revalidatePath(`/obras/${obraId}`, "layout");
  if (!parcelas) return { ok: "Etapa salva." };
  return { ok: `Etapa salva. ${parcelas === 1 ? "A parcela do pedido no financeiro também mudou." : `As ${parcelas} parcelas do pedido no financeiro também mudaram.`}` };
}

// Exclui a ordem de compra inteira: cotação, mapa, pedido e parcelas a pagar.
// Pagamentos já feitos ficam no financeiro (só deixam de apontar para o pedido),
// a não ser que a pessoa marque para apagá-los também.
export async function excluirOrdem(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase, pode } = await exigirEmpresa();
  // Pagamento já feito só sai do financeiro por quem cuida dos lançamentos.
  const apagarPagos = form.get("apagar_pagos") === "1" && pode("lancamentos");

  const { data: cot } = await supabase.from("cotacoes").select("numero, pedidos(id)").eq("id", cotacaoId).eq("obra_id", obraId).maybeSingle();
  if (!cot) redirect(`/obras/${obraId}/compras`);
  const ped = cot.pedidos as unknown as { id: string } | { id: string }[] | null;
  const pedidoId = (Array.isArray(ped) ? ped[0] : ped)?.id ?? null;

  if (pedidoId && !apagarPagos) {
    const { error } = await supabase.from("lancamentos").update({ pedido_id: null }).eq("pedido_id", pedidoId).eq("status", "pago");
    if (error) throw new Error(error.message);
  }
  if (pedidoId) {
    // As parcelas saem junto com o pedido (cascade); apagamos antes para o erro aparecer aqui se faltar permissão.
    const { error } = await supabase.from("lancamentos").delete().eq("pedido_id", pedidoId);
    if (error) throw new Error(error.message);
  }
  const { error } = await supabase.from("cotacoes").delete().eq("id", cotacaoId).eq("obra_id", obraId);
  if (error) throw new Error(error.message);

  revalidatePath(`/obras/${obraId}`, "layout");
  redirect(`/obras/${obraId}/compras?excluida=${cot.numero}`);
}
