"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hojeBr, txt, valorBr } from "@/lib/campos";
import { reais } from "@/lib/formato";
import { idBmDaData } from "../acoes";
import type { ItemImportado } from "@/lib/contrato-planilha";
import { exigirEmpresa } from "@/lib/sessao";
import { calcularMedicao } from "./calculo";
import { partesDaMedicao, repartir } from "./rateio";

const base = (obraId: string) => `/obras/${obraId}/contratos`;

export async function criarContrato(obraId: string, _antes: unknown, form: FormData): Promise<{ erro?: string }> {
  const { supabase, empresaId } = await exigirEmpresa();
  const empreiteiro = txt(form, "empreiteiro")?.toUpperCase();
  const objeto = txt(form, "objeto")?.toUpperCase();
  if (!empreiteiro) return { erro: "Informe o empreiteiro." };
  if (!objeto) return { erro: "Informe o objeto do contrato." };
  const retencao = valorBr(txt(form, "retencao_pct")) || 0;
  const imposto = valorBr(txt(form, "imposto_pct")) || 0;
  const nf = txt(form, "nf_pct") ? valorBr(txt(form, "nf_pct")) : 100;
  if (retencao < 0 || retencao > 100 || imposto < 0 || imposto > 100) return { erro: "As retenções devem ficar entre 0 e 100%." };

  const { data: ultimo } = await supabase.from("contratos").select("numero").eq("obra_id", obraId).order("numero", { ascending: false }).limit(1).maybeSingle();
  const { data, error } = await supabase
    .from("contratos")
    .insert({
      empresa_id: empresaId,
      obra_id: obraId,
      numero: (ultimo?.numero ?? 0) + 1,
      empreiteiro,
      objeto,
      retencao_pct: retencao,
      imposto_pct: imposto,
      nf_pct: Math.min(100, Math.max(0, Number.isFinite(nf) ? nf : 100)),
      inicio: txt(form, "inicio"),
      apropriacao_id: txt(form, "apropriacao_id"),
    })
    .select("id")
    .single();
  if (error) return { erro: error.message };
  const erroItens = await copiarDoOrcamento(supabase, empresaId, obraId, data.id, form);
  if (erroItens) return { erro: `Contrato criado, mas os itens do orçamento falharam: ${erroItens}` };
  revalidatePath(base(obraId));
  redirect(`${base(obraId)}/${data.id}`);
}

export async function atualizarContrato(obraId: string, contratoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const retencao = valorBr(txt(form, "retencao_pct")) || 0;
  const imposto = valorBr(txt(form, "imposto_pct")) || 0;
  const nf = txt(form, "nf_pct") ? valorBr(txt(form, "nf_pct")) : 100;
  const { error } = await supabase
    .from("contratos")
    .update({
      empreiteiro: txt(form, "empreiteiro")?.toUpperCase(),
      objeto: txt(form, "objeto")?.toUpperCase(),
      retencao_pct: Math.min(100, Math.max(0, retencao)),
      imposto_pct: Math.min(100, Math.max(0, imposto)),
      nf_pct: Math.min(100, Math.max(0, Number.isFinite(nf) ? nf : 100)),
      inicio: txt(form, "inicio"),
      apropriacao_id: txt(form, "apropriacao_id"),
      status: form.get("status") === "encerrado" ? "encerrado" : "ativo",
    })
    .eq("id", contratoId)
    .eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(base(obraId), "layout");
}

export async function excluirContrato(obraId: string, contratoId: string) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("contratos").delete().eq("id", contratoId).eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(base(obraId), "layout");
  redirect(base(obraId));
}

// Inclui ou altera um item da planilha do contrato.
export async function salvarItemContrato(obraId: string, contratoId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = txt(form, "id");
  const linha = {
    descricao: txt(form, "descricao")?.toUpperCase() ?? "",
    unidade: txt(form, "unidade")?.toUpperCase() ?? null,
    quantidade: valorBr(txt(form, "quantidade")) || 0,
    preco_unitario: valorBr(txt(form, "preco_unitario")) || 0,
  };
  if (!linha.descricao) throw new Error("Informe a descrição do item.");
  let error;
  if (id) ({ error } = await supabase.from("contrato_itens").update(linha).eq("id", id).eq("contrato_id", contratoId));
  else {
    const { data: ultimo } = await supabase.from("contrato_itens").select("ordem").eq("contrato_id", contratoId).order("ordem", { ascending: false }).limit(1).maybeSingle();
    ({ error } = await supabase.from("contrato_itens").insert({ ...linha, empresa_id: empresaId, contrato_id: contratoId, ordem: (ultimo?.ordem ?? 0) + 1 }));
  }
  if (error) throw new Error(error.message);
  revalidatePath(base(obraId), "layout");
}

export async function excluirItemContrato(obraId: string, contratoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("contrato_itens").delete().eq("id", String(form.get("id"))).eq("contrato_id", contratoId);
  if (error) throw new Error(error.message);
  revalidatePath(base(obraId), "layout");
}

// Abre a próxima medição do contrato (período começa no dia seguinte ao fim da anterior).
export async function novaMedicao(obraId: string, contratoId: string) {
  const { supabase, empresaId } = await exigirEmpresa();
  const { data: ultima } = await supabase
    .from("contrato_medicoes")
    .select("numero, periodo_fim")
    .eq("contrato_id", contratoId)
    .order("numero", { ascending: false })
    .limit(1)
    .maybeSingle();
  let inicio: string | null = null;
  if (ultima?.periodo_fim) {
    const d = new Date(`${ultima.periodo_fim}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    inicio = d.toISOString().slice(0, 10);
  }
  const { data, error } = await supabase
    .from("contrato_medicoes")
    .insert({ empresa_id: empresaId, contrato_id: contratoId, numero: (ultima?.numero ?? 0) + 1, periodo_inicio: inicio, periodo_fim: hojeBr() })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  revalidatePath(base(obraId), "layout");
  redirect(`${base(obraId)}/${contratoId}/${data.id}`);
}

// Grava as quantidades executadas no período (campos q_<item_id>).
export async function salvarMedicao(obraId: string, contratoId: string, medicaoId: string, _antes: unknown, form: FormData): Promise<{ erro?: string; ok?: number }> {
  const { supabase, empresaId } = await exigirEmpresa();
  const { data: med } = await supabase.from("contrato_medicoes").select("lancamento_id").eq("id", medicaoId).maybeSingle();
  if (med?.lancamento_id) return { erro: "Esta medição já foi lançada em A pagar e não pode mais ser alterada." };
  const { error: erroMed } = await supabase
    .from("contrato_medicoes")
    .update({ periodo_inicio: txt(form, "periodo_inicio"), periodo_fim: txt(form, "periodo_fim"), obs: txt(form, "obs"), desconto: Math.max(0, valorBr(txt(form, "desconto")) || 0) })
    .eq("id", medicaoId)
    .eq("contrato_id", contratoId);
  if (erroMed) return { erro: erroMed.message };

  const linhas: { medicao_id: string; item_id: string; empresa_id: string; quantidade: number }[] = [];
  for (const [campo, valor] of form.entries()) {
    if (!campo.startsWith("q_")) continue;
    const q = valorBr(String(valor));
    linhas.push({ medicao_id: medicaoId, item_id: campo.slice(2), empresa_id: empresaId, quantidade: Number.isFinite(q) ? q : 0 });
  }
  if (linhas.length) {
    const { error } = await supabase.from("contrato_medicao_itens").upsert(linhas, { onConflict: "medicao_id,item_id" });
    if (error) return { erro: error.message };
  }
  revalidatePath(base(obraId), "layout");
  return { ok: Date.now() };
}

// Só a última medição pode ser excluída, para não bagunçar o acumulado das seguintes.
export async function excluirMedicao(obraId: string, contratoId: string, medicaoId: string) {
  const { supabase } = await exigirEmpresa();
  const { data: ultima } = await supabase.from("contrato_medicoes").select("id").eq("contrato_id", contratoId).order("numero", { ascending: false }).limit(1).single();
  if (ultima?.id !== medicaoId) throw new Error("Só a última medição pode ser excluída.");
  const { error } = await supabase.from("contrato_medicoes").delete().eq("id", medicaoId);
  if (error) throw new Error(error.message);
  revalidatePath(base(obraId), "layout");
  redirect(`${base(obraId)}/${contratoId}`);
}

// Grupo "SERVIÇOS EMPREITEIRO" (mão de obra do empreiteiro): toda medição de contrato entra nele.
async function grupoEmpreiteiro(supabase: Awaited<ReturnType<typeof exigirEmpresa>>["supabase"], empresaId: string) {
  const { data } = await supabase.from("grupos").select("id, nome").eq("empresa_id", empresaId);
  return (data ?? []).find((g) => (g.nome as string).includes("EMPREITEIRO"))?.id as string | undefined;
}

// Lança o valor líquido da medição em "A pagar", com o empreiteiro como fornecedor, no grupo do empreiteiro.
// Dividido por apropriação conforme o item do contrato (como nas medições já lançadas por etapa);
// a apropriação da tela só é usada para os itens que ainda não têm vínculo.
export async function gerarPagamento(obraId: string, contratoId: string, medicaoId: string, _antes: unknown, form: FormData): Promise<{ erro?: string; ok?: number }> {
  const { supabase, empresaId, admin } = await exigirEmpresa();
  const apropriacaoTela = txt(form, "apropriacao_id");
  const vencimento = txt(form, "vencimento") ?? hojeBr();

  const r = await calcularMedicao(supabase, contratoId, medicaoId);
  if (!r) return { erro: "Medição não encontrada." };
  if (r.medicao.lancamento_id) return { erro: "Esta medição já foi lançada em A pagar." };
  if (!admin && r.medicao.aprovado_em === null) {
    return { erro: "A medição ainda não foi aprovada pelo administrador: só pode ir para A pagar depois da aprovação." };
  }
  if (r.liquido <= 0) return { erro: "A medição está sem valor. Preencha as quantidades e salve." };

  const partes = await partesDaMedicao(supabase, obraId, r.linhas);
  const semVinculo = apropriacaoTela ?? r.contrato.apropriacao_id ?? null;
  if (partes.some((p) => !p.apropriacaoId) && !semVinculo) return { erro: "Escolha a apropriação dos itens que ainda não têm etapa/apropriação." };
  // Junta as partes sem vínculo na apropriação escolhida.
  const porAprop = new Map<string, number>();
  for (const p of partes) {
    const ap = (p.apropriacaoId ?? semVinculo) as string;
    porAprop.set(ap, (porAprop.get(ap) ?? 0) + p.bruto);
  }
  const fatias = repartir(r.liquido, [...porAprop.entries()].map(([chave, bruto]) => ({ chave, bruto })));
  if (!fatias.length) return { erro: "A medição está sem valor. Preencha as quantidades e salve." };

  const { data: forn, error: erroForn } = await supabase
    .from("fornecedores")
    .upsert({ empresa_id: empresaId, nome: r.contrato.empreiteiro }, { onConflict: "empresa_id,nome", ignoreDuplicates: false })
    .select("id")
    .single();
  if (erroForn) return { erro: erroForn.message };

  // BM pelo mês do vencimento (no pagamento passa para o mês em que foi pago).
  let medicaoCustoId: string | null;
  try {
    medicaoCustoId = await idBmDaData(supabase, empresaId, obraId, vencimento);
  } catch (e) {
    return { erro: (e as Error).message };
  }

  const grupoId = (await grupoEmpreiteiro(supabase, empresaId)) ?? txt(form, "grupo_id");
  const numero = String(r.medicao.numero).padStart(2, "0");
  const descricao = `MEDIÇÃO ${numero} - CONTRATO ${String(r.contrato.numero).padStart(2, "0")} - ${r.contrato.objeto}`.slice(0, 200);
  const descontos = r.liquido !== r.bruto ? ` - retenção ${reais(r.retencao)} - impostos ${reais(r.imposto)} - descontos ${reais(r.desconto)}` : "";
  const linhas = fatias.map((f) => ({
    empresa_id: empresaId,
    obra_id: obraId,
    data: vencimento,
    vencimento,
    valor: f.valor,
    fornecedor_id: forn.id,
    descricao,
    apropriacao_id: f.chave,
    grupo_id: grupoId,
    medicao_id: medicaoCustoId,
    contrato_medicao_id: medicaoId,
    obs: fatias.length > 1 ? `Medição de contrato por etapa: bruto desta parte ${reais(f.bruto)} de ${reais(r.bruto)}${descontos}` : descontos ? `Bruto ${reais(r.bruto)}${descontos}` : null,
    status: "a_pagar",
  }));
  const { data: lancs, error } = await supabase.from("lancamentos").insert(linhas).select("id");
  if (error) return { erro: error.message };
  const ids = (lancs ?? []).map((l) => l.id as string);
  const { error: erroLig } = await supabase.from("contrato_medicoes").update({ lancamento_id: ids[0] }).eq("id", medicaoId);
  if (erroLig) {
    await supabase.from("lancamentos").delete().in("id", ids);
    return { erro: erroLig.message };
  }
  revalidatePath(`/obras/${obraId}`, "layout");
  return { ok: Date.now() };
}

// Estorna a medição (só o administrador): tira de A pagar (se ainda não foi paga), libera para editar
// de novo e volta a "aguardando aprovação" (o PDF sai sem assinatura até aprovar outra vez).
export async function estornarMedicao(obraId: string, contratoId: string, medicaoId: string) {
  const { supabase, admin } = await exigirEmpresa();
  if (!admin) throw new Error("Só o administrador pode estornar a medição.");
  const { data: med } = await supabase.from("contrato_medicoes").select("lancamento_id").eq("id", medicaoId).eq("contrato_id", contratoId).maybeSingle();
  if (!med) throw new Error("Medição não encontrada.");
  // Todos os lançamentos da medição (pode ter sido dividida por apropriação).
  const { data: doVinculo } = await supabase.from("lancamentos").select("id, status").eq("contrato_medicao_id", medicaoId);
  const lancs = new Map<string, string>((doVinculo ?? []).map((l) => [l.id as string, l.status as string]));
  if (med.lancamento_id && !lancs.has(med.lancamento_id)) {
    const { data: l } = await supabase.from("lancamentos").select("id, status").eq("id", med.lancamento_id).maybeSingle();
    if (l) lancs.set(l.id as string, l.status as string);
  }
  if ([...lancs.values()].includes("pago")) throw new Error("Esta medição já foi paga: estorne o pagamento em A pagar antes de estornar a medição.");
  if (med.lancamento_id) {
    const { error: erroDesl } = await supabase.from("contrato_medicoes").update({ lancamento_id: null }).eq("id", medicaoId);
    if (erroDesl) throw new Error(erroDesl.message);
  }
  if (lancs.size) {
    const { error: erroLanc } = await supabase.from("lancamentos").delete().in("id", [...lancs.keys()]);
    if (erroLanc) throw new Error(erroLanc.message);
  }
  const { error } = await supabase.from("contrato_medicoes").update({ aprovado_em: null }).eq("id", medicaoId);
  if (error && !/aprovado_em/.test(error.message)) throw new Error(error.message);
  // Se estava marcada como "já está no financeiro", volta para a lista de confirmar.
  await supabase.from("contrato_medicoes").update({ ja_no_financeiro: false }).eq("id", medicaoId);
  revalidatePath(`/obras/${obraId}`, "layout");
  revalidatePath("/aprovacoes");
}

// A medição já está no financeiro por fora (lançada à mão ou veio da planilha): sai da lista
// "Medições de contrato para confirmar" de A pagar sem gerar outro lançamento.
export async function marcarJaNoFinanceiro(obraId: string, medicaoId: string) {
  const { supabase, pode } = await exigirEmpresa();
  if (!pode("lancamentos")) throw new Error("Você não tem permissão para mexer no financeiro.");
  const { error } = await supabase.from("contrato_medicoes").update({ ja_no_financeiro: true }).eq("id", medicaoId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout");
}

// Importa a planilha do empreiteiro: cria o contrato com os itens e, se pedido, as medições dos meses já executados
// (cada mês vira uma medição com a fração prevista daquele mês).
// Medição já pronta para gravar: quantidade de cada item (na ordem da planilha) e o período.
export type MedicaoParaGravar = { numero: number; inicio: string | null; fim: string | null; obs: string; q: number[] };

export async function importarContrato(
  obraId: string,
  dados: { empreiteiro: string; objeto: string; retencao_pct: number; imposto_pct: number; nf_pct: number; inicio: string | null; apropriacao_id: string | null; itens: ItemImportado[]; medicoes: MedicaoParaGravar[] },
): Promise<{ erro?: string; id?: string }> {
  const { supabase, empresaId } = await exigirEmpresa();
  const empreiteiro = dados.empreiteiro.trim().toUpperCase();
  if (!empreiteiro) return { erro: "Informe o empreiteiro." };
  if (!dados.itens.length) return { erro: "A planilha não tem itens." };

  const { data: ultimo } = await supabase.from("contratos").select("numero").eq("obra_id", obraId).order("numero", { ascending: false }).limit(1).maybeSingle();
  const { data: contrato, error } = await supabase
    .from("contratos")
    .insert({
      empresa_id: empresaId,
      obra_id: obraId,
      numero: (ultimo?.numero ?? 0) + 1,
      empreiteiro,
      objeto: (dados.objeto.trim() || "CONTRATO IMPORTADO").toUpperCase(),
      retencao_pct: Math.min(100, Math.max(0, dados.retencao_pct || 0)),
      imposto_pct: Math.min(100, Math.max(0, dados.imposto_pct || 0)),
      nf_pct: Math.min(100, Math.max(0, Number.isFinite(dados.nf_pct) ? dados.nf_pct : 100)),
      inicio: dados.inicio || null,
      apropriacao_id: dados.apropriacao_id || null,
    })
    .select("id")
    .single();
  if (error) return { erro: error.message };

  const desfazer = async (msg: string) => {
    await supabase.from("contratos").delete().eq("id", contrato.id);
    return { erro: msg };
  };

  const { data: itens, error: erroItens } = await supabase
    .from("contrato_itens")
    .insert(
      dados.itens.map((i, n) => ({
        empresa_id: empresaId,
        contrato_id: contrato.id,
        ordem: n + 1,
        descricao: i.descricao.slice(0, 300),
        unidade: i.unidade || null,
        quantidade: i.quantidade,
        preco_unitario: i.preco_unitario,
        previsto: i.previsto?.map((x) => Math.round(x * 1e6) / 1e6) ?? null,
      })),
    )
    .select("id, ordem");
  if (erroItens) return desfazer(erroItens.message);
  const idDaOrdem = new Map(itens.map((i) => [i.ordem as number, i.id as string]));

  for (const m of dados.medicoes) {
    const { data: med, error: erroMed } = await supabase
      .from("contrato_medicoes")
      .insert({ empresa_id: empresaId, contrato_id: contrato.id, numero: m.numero, periodo_inicio: m.inicio, periodo_fim: m.fim, obs: m.obs.slice(0, 300) })
      .select("id")
      .single();
    if (erroMed) return desfazer(erroMed.message);
    const linhas = m.q
      .map((q, n) => ({ item: idDaOrdem.get(n + 1), q: Math.round(q * 1e8) / 1e8 }))
      .filter((x) => x.item && x.q !== 0)
      .map((x) => ({ medicao_id: med.id, item_id: x.item!, empresa_id: empresaId, quantidade: x.q }));
    if (linhas.length) {
      const { error: erroQ } = await supabase.from("contrato_medicao_itens").insert(linhas);
      if (erroQ) return desfazer(erroQ.message);
    }
  }
  revalidatePath(base(obraId), "layout");
  return { id: contrato.id };
}

// Copia os itens marcados do orçamento (campo "itens_orcamento", lista de ids) para a planilha do contrato.
async function copiarDoOrcamento(supabase: Awaited<ReturnType<typeof exigirEmpresa>>["supabase"], empresaId: string, obraId: string, contratoId: string, form: FormData) {
  let ids: string[] = [];
  try {
    ids = JSON.parse(String(form.get("itens_orcamento") ?? "[]"));
  } catch {
    return null;
  }
  if (!Array.isArray(ids) || !ids.length) return null;
  const { data: itens, error } = await supabase
    .from("orcamento_itens")
    .select("id, descricao, quantidade, unidade, custo_unitario, ordem, etapas(ordem)")
    .eq("obra_id", obraId)
    .in("id", ids.slice(0, 500));
  if (error) return error.message;
  const { data: ultimo } = await supabase.from("contrato_itens").select("ordem").eq("contrato_id", contratoId).order("ordem", { ascending: false }).limit(1).maybeSingle();
  const ordenados = (itens ?? []).sort((a, b) => {
    const ea = (a.etapas as unknown as { ordem: number } | null)?.ordem ?? 0;
    const eb = (b.etapas as unknown as { ordem: number } | null)?.ordem ?? 0;
    return ea - eb || a.ordem - b.ordem;
  });
  const { error: erroIns } = await supabase.from("contrato_itens").insert(
    ordenados.map((i, n) => ({
      empresa_id: empresaId,
      contrato_id: contratoId,
      ordem: (ultimo?.ordem ?? 0) + n + 1,
      descricao: String(i.descricao).toUpperCase(),
      unidade: i.unidade ? String(i.unidade).toUpperCase() : null,
      quantidade: i.quantidade,
      preco_unitario: i.custo_unitario,
      orcamento_item_id: i.id,
    })),
  );
  return erroIns?.message ?? null;
}

// Puxa mais itens do orçamento para um contrato que já existe.
export async function adicionarDoOrcamento(obraId: string, contratoId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const erro = await copiarDoOrcamento(supabase, empresaId, obraId, contratoId, form);
  if (erro) throw new Error(erro);
  revalidatePath(base(obraId), "layout");
}
