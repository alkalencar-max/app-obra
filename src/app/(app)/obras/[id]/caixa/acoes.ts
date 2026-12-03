"use server";

import { revalidatePath } from "next/cache";
import { txt, valorBr } from "@/lib/campos";
import { TIPOS_TRANSFERENCIA } from "@/lib/caixa";
import { exigirEmpresa } from "@/lib/sessao";

export type EstadoCaixa = { erro?: string; ok?: number };

const TIPOS_PRINT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "application/pdf": "pdf" };
const dataValida = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

// Transferência: entra no saldo de caixa, nunca no custo da obra.
export async function salvarTransferencia(obraId: string, _: EstadoCaixa, form: FormData): Promise<EstadoCaixa> {
  const { supabase, empresaId, pode } = await exigirEmpresa();
  if (!pode("lancamentos")) return { erro: "Você não tem permissão para lançar." };
  const data = dataValida(txt(form, "data"));
  if (!data) return { erro: "Informe a data." };
  const valor = Math.abs(valorBr(txt(form, "valor")));
  if (!Number.isFinite(valor) || valor === 0) return { erro: "Informe o valor." };
  const sentido = txt(form, "sentido") === "saida" ? -1 : 1;
  const tipo = TIPOS_TRANSFERENCIA.some((t) => t.valor === txt(form, "tipo")) ? txt(form, "tipo")! : "outros";
  const descricao = txt(form, "descricao")?.toUpperCase();
  if (!descricao) return { erro: "Informe a descrição." };

  const { error } = await supabase.from("transferencias").insert({
    empresa_id: empresaId,
    obra_id: obraId,
    data,
    valor: sentido * valor,
    tipo,
    conta: txt(form, "conta")?.toUpperCase() ?? null,
    descricao,
    obs: txt(form, "obs"),
  });
  if (error) return { erro: error.message };
  revalidatePath(`/obras/${obraId}`, "layout");
  return { ok: Date.now() };
}

export async function excluirTransferencia(obraId: string, form: FormData) {
  const { supabase, pode } = await exigirEmpresa();
  if (!pode("lancamentos")) throw new Error("Você não tem permissão para excluir.");
  const { error } = await supabase.from("transferencias").delete().eq("id", String(form.get("id"))).eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

// Saldo do extrato informado pelo colaborador, com o print. Fica gravado com data, quem informou e o anexo.
export async function informarSaldoBanco(obraId: string, _: EstadoCaixa, form: FormData): Promise<EstadoCaixa> {
  const { supabase, empresaId } = await exigirEmpresa();
  const data = dataValida(txt(form, "data"));
  if (!data) return { erro: "Informe a data do extrato." };
  const textoSaldo = txt(form, "saldo");
  const saldo = valorBr(textoSaldo);
  if (!textoSaldo || !Number.isFinite(saldo)) return { erro: "Informe o saldo do banco." };
  const arquivo = form.get("print");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Anexe o print do extrato." };
  const extensao = TIPOS_PRINT[arquivo.type];
  if (!extensao) return { erro: "Envie o print como foto (JPG/PNG) ou PDF." };

  const caminho = `${empresaId}/${obraId}/saldo-banco-${data}-${crypto.randomUUID()}.${extensao}`;
  const { error: erroUpload } = await supabase.storage
    .from("comprovantes")
    .upload(caminho, Buffer.from(await arquivo.arrayBuffer()), { contentType: arquivo.type });
  if (erroUpload) return { erro: `Não consegui guardar o print: ${erroUpload.message}` };

  let medicaoId: string | null = null;
  const numero = Number(txt(form, "medicao")?.replace(/\D/g, ""));
  if (numero > 0) {
    const { data: med } = await supabase.from("medicoes").select("id").eq("obra_id", obraId).eq("numero", numero).maybeSingle();
    medicaoId = med?.id ?? null;
  }

  const { error } = await supabase.from("saldos_banco").insert({
    empresa_id: empresaId,
    obra_id: obraId,
    data,
    saldo,
    medicao_id: medicaoId,
    print_path: caminho,
    obs: txt(form, "obs"),
  });
  if (error) {
    await supabase.storage.from("comprovantes").remove([caminho]);
    return { erro: error.message };
  }
  revalidatePath(`/obras/${obraId}`, "layout");
  return { ok: Date.now() };
}

export async function excluirSaldoBanco(obraId: string, form: FormData) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador apaga um saldo informado.");
  const { error } = await supabase.from("saldos_banco").delete().eq("id", String(form.get("id"))).eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

// Acumulado anterior (valor de correção): só o administrador; o banco registra quem e quando.
export async function definirAcumulado(obraId: string, _: EstadoCaixa, form: FormData): Promise<EstadoCaixa> {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) return { erro: "Só o administrador altera o acumulado anterior." };
  const texto = txt(form, "acumulado");
  const valor = valorBr(texto);
  if (!texto || !Number.isFinite(valor)) return { erro: "Informe o valor." };
  if (txt(form, "confirmo") !== "sim") return { erro: "Marque a confirmação." };
  const { error } = await supabase.from("obras").update({ acumulado_anterior: valor }).eq("id", obraId);
  if (error) return { erro: error.message };
  revalidatePath(`/obras/${obraId}`, "layout");
  return { ok: Date.now() };
}
