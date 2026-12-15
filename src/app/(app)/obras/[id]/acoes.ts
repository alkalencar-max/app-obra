"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hojeBr, txt, valorBr } from "@/lib/campos";
import { lerBoleto } from "@/lib/boleto";
import { bmDaData } from "@/lib/formato";
import { garantirApropriacoes } from "@/lib/apropriacoes";
import { exigirEmpresa } from "@/lib/sessao";

export type EstadoLancamento = { erro?: string; ok?: number };

type Supa = Awaited<ReturnType<typeof exigirEmpresa>>["supabase"];

// Fornecedor pelo nome digitado (cria se ainda não existe).
async function idFornecedor(supabase: Supa, empresaId: string, nome: string | null) {
  if (!nome) return null;
  const { data, error } = await supabase
    .from("fornecedores")
    .upsert({ empresa_id: empresaId, nome: nome.toUpperCase() }, { onConflict: "empresa_id,nome", ignoreDuplicates: false })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

// Linha digitável do boleto (só os dígitos), conferida antes de gravar.
function linhaBoleto(form: FormData): { linha: string | null; erro?: string } {
  const texto = txt(form, "linha_digitavel");
  if (!texto) return { linha: null };
  const r = lerBoleto(texto, hojeBr());
  return r.ok ? { linha: r.boleto.linha } : { linha: null, erro: r.erro };
}

// BM da data do lançamento, pelo mês do BM01 da obra. Se a obra ainda não tem o mês do BM01,
// o mês deste lançamento passa a ser o BM01.
export async function idBmDaData(supabase: Supa, empresaId: string, obraId: string, data: string) {
  const { data: obra } = await supabase.from("obras").select("bm_inicio").eq("id", obraId).single();
  let inicio = obra?.bm_inicio as string | null;
  if (!inicio) {
    inicio = `${data.slice(0, 7)}-01`;
    await supabase.from("obras").update({ bm_inicio: inicio }).eq("id", obraId).is("bm_inicio", null);
  }
  return idMedicao(supabase, empresaId, obraId, String(bmDaData(data, inicio)));
}

// Medição (BM) da obra pelo número digitado (cria se ainda não existe).
async function idMedicao(supabase: Supa, empresaId: string, obraId: string, texto: string | null) {
  const numero = Number(texto?.replace(/\D/g, ""));
  if (!(numero > 0)) return null;
  const { data, error } = await supabase
    .from("medicoes")
    .upsert({ empresa_id: empresaId, obra_id: obraId, numero }, { onConflict: "obra_id,numero" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function salvarLancamento(obraId: string, _: EstadoLancamento, form: FormData): Promise<EstadoLancamento> {
  const { supabase, empresaId } = await exigirEmpresa();

  const valor = valorBr(txt(form, "valor"));
  if (!Number.isFinite(valor) || valor === 0) return { erro: "Informe o valor." };
  const apropriacaoId = txt(form, "apropriacao_id");
  if (!apropriacaoId) return { erro: "Escolha a apropriação." };
  const boleto = linhaBoleto(form);
  if (boleto.erro) return { erro: boleto.erro };

  let fornecedorId: string | null;
  let medicaoId: string | null;
  try {
    fornecedorId = await idFornecedor(supabase, empresaId, txt(form, "fornecedor"));
    const data = txt(form, "data");
    medicaoId = data ? await idBmDaData(supabase, empresaId, obraId, data) : null;
  } catch (e) {
    return { erro: (e as Error).message };
  }

  // Só aceita comprovante guardado na pasta desta empresa e obra.
  const caminho = txt(form, "comprovante_path");
  const comprovante = caminho?.startsWith(`${empresaId}/${obraId}/`) ? caminho : null;

  const { error } = await supabase.from("lancamentos").insert({
    empresa_id: empresaId,
    obra_id: obraId,
    data: txt(form, "data"),
    valor: Math.round(valor * 100) / 100,
    fornecedor_id: fornecedorId,
    descricao: txt(form, "descricao")?.toUpperCase() ?? "",
    apropriacao_id: apropriacaoId,
    grupo_id: txt(form, "grupo_id"),
    medicao_id: medicaoId,
    obs: txt(form, "obs"),
    status: form.get("status") === "a_pagar" ? "a_pagar" : "pago",
    vencimento: txt(form, "vencimento"),
    linha_digitavel: boleto.linha,
    comprovante_path: comprovante,
  });
  if (error) return { erro: error.message };
  revalidatePath(`/obras/${obraId}`, "layout");
  return { ok: Date.now() };
}

// Altera um lançamento já feito (todos os campos do "Novo lançamento", mais o vencimento).
export async function atualizarLancamento(obraId: string, lancamentoId: string, _: EstadoLancamento, form: FormData): Promise<EstadoLancamento> {
  const { supabase, empresaId } = await exigirEmpresa();
  const valor = valorBr(txt(form, "valor"));
  if (!Number.isFinite(valor) || valor === 0) return { erro: "Informe o valor." };
  const apropriacaoId = txt(form, "apropriacao_id");
  if (!apropriacaoId) return { erro: "Escolha a apropriação." };
  const data = txt(form, "data");
  if (!data) return { erro: "Informe a data." };
  const boleto = linhaBoleto(form);
  if (boleto.erro) return { erro: boleto.erro };

  let fornecedorId: string | null;
  let medicaoId: string | null;
  try {
    fornecedorId = await idFornecedor(supabase, empresaId, txt(form, "fornecedor"));
    medicaoId = await idMedicao(supabase, empresaId, obraId, txt(form, "medicao"));
  } catch (e) {
    return { erro: (e as Error).message };
  }

  const { error } = await supabase
    .from("lancamentos")
    .update({
      data,
      vencimento: txt(form, "vencimento"),
      valor: Math.round(valor * 100) / 100,
      fornecedor_id: fornecedorId,
      descricao: txt(form, "descricao")?.toUpperCase() ?? "",
      apropriacao_id: apropriacaoId,
      grupo_id: txt(form, "grupo_id"),
      medicao_id: medicaoId,
      obs: txt(form, "obs"),
      status: form.get("status") === "a_pagar" ? "a_pagar" : "pago",
      linha_digitavel: boleto.linha,
    })
    .eq("id", lancamentoId)
    .eq("obra_id", obraId);
  if (error) return { erro: error.message };
  revalidatePath(`/obras/${obraId}`, "layout");
  redirect(txt(form, "voltar") === "a-pagar" ? `/obras/${obraId}/a-pagar` : `/obras/${obraId}/lancamentos`);
}

export async function excluirLancamento(obraId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("lancamentos").delete().eq("id", String(form.get("id"))).eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

// Ao pagar, grava a data do pagamento e o BM do mês do pagamento.
export async function marcarPago(obraId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = String(form.get("id"));
  const hoje = hojeBr();
  const bmPago = await idBmDaData(supabase, empresaId, obraId, hoje);
  const { error } = await supabase
    .from("lancamentos")
    .update({ status: "pago", data: hoje, medicao_id: bmPago })
    .eq("id", id)
    .eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

// Estorna o pagamento (só administrador): o lançamento volta para "a pagar", com a data de volta no vencimento.
// O comprovante anexado continua guardado no lançamento.
export async function estornarPagamento(obraId: string, form: FormData) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador pode estornar pagamento.");
  const id = String(form.get("id"));
  const { data: atual } = await supabase.from("lancamentos").select("data, vencimento").eq("id", id).eq("obra_id", obraId).single();
  const { error } = await supabase
    .from("lancamentos")
    .update({ status: "a_pagar", vencimento: atual?.vencimento ?? atual?.data, data: atual?.vencimento ?? atual?.data })
    .eq("id", id)
    .eq("obra_id", obraId)
    .eq("status", "pago");
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

export async function definirEtapa(obraId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase
    .from("apropriacoes")
    .update({ etapa_id: txt(form, "etapa_id") })
    .eq("id", String(form.get("id")))
    .eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

export async function salvarEtapa(obraId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = txt(form, "id");
  const linha = {
    nome: txt(form, "nome")?.toUpperCase() ?? "",
    valor_orcado: valorBr(txt(form, "valor_orcado")) || 0,
  };
  const { error } = id
    ? await supabase.from("etapas").update(linha).eq("id", id).eq("obra_id", obraId)
    : await supabase.from("etapas").insert({ ...linha, empresa_id: empresaId, obra_id: obraId, ordem: Number(form.get("ordem")) || 999 });
  if (error) throw new Error(error.message);
  if (!id) await garantirApropriacoes(supabase, empresaId, obraId);
  revalidatePath(`/obras/${obraId}`, "layout");
}

export async function novaApropriacao(obraId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const { error } = await supabase.from("apropriacoes").insert({
    empresa_id: empresaId,
    obra_id: obraId,
    nome: txt(form, "nome")?.toUpperCase() ?? "",
    etapa_id: txt(form, "etapa_id"),
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

export async function renomearApropriacao(obraId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const nome = txt(form, "nome")?.toUpperCase();
  if (!nome) throw new Error("Informe o nome da apropriação.");
  const { error } = await supabase
    .from("apropriacoes")
    .update({ nome })
    .eq("id", String(form.get("id")))
    .eq("obra_id", obraId);
  if (error) throw new Error(error.code === "23505" ? `Já existe a apropriação ${nome} nesta obra.` : error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

// Baixa pelo extrato do banco: cada conta a pagar conciliada vira "pago" na data do débito.
// O BM é o do mês do débito.
export async function baixarPeloExtrato(obraId: string, baixas: { id: string; data: string }[]): Promise<{ erro?: string; baixadas?: number }> {
  const { supabase, empresaId } = await exigirEmpresa();
  const validas = baixas.filter((b) => b.id && /^\d{4}-\d{2}-\d{2}$/.test(b.data));
  if (!validas.length) return { baixadas: 0 };
  const { data: contas } = await supabase.from("lancamentos").select("id").eq("obra_id", obraId).eq("status", "a_pagar").in("id", validas.map((b) => b.id));
  const abertas = new Set((contas ?? []).map((c) => c.id as string));
  const bmDoMes = new Map<string, string | null>();
  let baixadas = 0;
  for (const b of validas) {
    if (!abertas.has(b.id)) continue;
    const mes = b.data.slice(0, 7);
    if (!bmDoMes.has(mes)) bmDoMes.set(mes, await idBmDaData(supabase, empresaId, obraId, b.data));
    const { error } = await supabase
      .from("lancamentos")
      .update({ status: "pago", data: b.data, medicao_id: bmDoMes.get(mes) ?? null })
      .eq("id", b.id)
      .eq("obra_id", obraId)
      .eq("status", "a_pagar");
    if (error) return { erro: error.message, baixadas };
    baixadas++;
  }
  revalidatePath(`/obras/${obraId}`, "layout");
  return { baixadas };
}
