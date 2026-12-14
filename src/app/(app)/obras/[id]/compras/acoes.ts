"use server";

import { avisoBasico, faltaBasico } from "@/lib/cotacao-basico";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { dividirParcelas, txt, valorBr } from "@/lib/campos";
import { exigirEmpresa } from "@/lib/sessao";
import { escolhidaDaCotacao } from "@/lib/melhor-proposta";

export type Estado = { erro?: string };

// Cotações e pedidos são gravados em MAIÚSCULAS (pedido do Alencar). Chave PIX fica como digitada.
const maiusculo = (s: string | null) => s?.toUpperCase() ?? null;

// precos: preço lido da cotação de um fornecedor (importada de arquivo), pelo nome do fornecedor.
type PrecoImportado = { valor: string; descricao?: string; quantidade?: string };
type ItemNovo = { descricao: string; quantidade: string; unidade: string; tipo?: string; orcamento_item_id?: string; precos?: Record<string, PrecoImportado> };

const TIPOS_ITEM = ["material", "servico", "equipamento"];
const tipoItem = (t: string | null | undefined) => (t && TIPOS_ITEM.includes(t) ? t : "material");

async function fornecedorPorNome(supabase: Awaited<ReturnType<typeof exigirEmpresa>>["supabase"], empresaId: string, nome: string) {
  const { data, error } = await supabase
    .from("fornecedores")
    .upsert({ empresa_id: empresaId, nome: nome.toUpperCase() }, { onConflict: "empresa_id,nome" })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

// Frete e desconto da cotação do fornecedor (desconto vai em "desconto inicial" do mapa).
async function aplicarFreteDesconto(supabase: Awaited<ReturnType<typeof exigirEmpresa>>["supabase"], propostaId: string, frete?: string, desconto?: string) {
  const f = valorBr(frete);
  const d = valorBr(desconto);
  const dados = {
    ...(Number.isFinite(f) && f > 0 ? { frete: f } : {}),
    ...(Number.isFinite(d) && d > 0 ? { desconto_inicial: d } : {}),
  };
  if (Object.keys(dados).length) await supabase.from("cotacao_propostas").update(dados).eq("id", propostaId);
}

// Preço do fornecedor; guarda a descrição/marca e a quantidade como ele cotou, se forem diferentes do item.
function linhaPreco(
  empresaId: string,
  cotacaoId: string,
  propostaId: string,
  itemId: string,
  valor: number,
  p: PrecoImportado,
  item: { descricao: string; quantidade: number },
) {
  const desc = p.descricao?.trim().toUpperCase() || null;
  const qtd = p.quantidade ? valorBr(p.quantidade) : NaN;
  return {
    empresa_id: empresaId,
    cotacao_id: cotacaoId,
    proposta_id: propostaId,
    item_id: itemId,
    valor_unitario: valor,
    descricao_fornecedor: desc && desc !== item.descricao ? desc : null,
    quantidade_fornecedor: Number.isFinite(qtd) && qtd > 0 && qtd !== item.quantidade ? qtd : null,
  };
}

export async function criarCotacao(obraId: string, _: Estado, form: FormData): Promise<Estado> {
  const { supabase, empresaId } = await exigirEmpresa();

  const numero = Number(txt(form, "numero"));
  const titulo = txt(form, "titulo")?.toUpperCase();
  if (!(numero > 0)) return { erro: "Informe o número da cotação." };
  if (!titulo) return { erro: "Dê um nome à cotação (ex.: MAT RAMPA E CX DE RETARDO)." };

  let itens: ItemNovo[] = [];
  try {
    itens = JSON.parse(String(form.get("itens") ?? "[]"));
  } catch {
    return { erro: "Não consegui ler os itens." };
  }
  const validos = itens
    .map((i) => ({
      descricao: i.descricao.trim().toUpperCase(),
      quantidade: valorBr(i.quantidade),
      unidade: (i.unidade ?? "").trim().toUpperCase() || null,
      tipo: tipoItem(i.tipo),
      orcamento_item_id: i.orcamento_item_id || null,
      precos: i.precos ?? {},
    }))
    .filter((i) => i.descricao);
  if (validos.length === 0) return { erro: "Inclua pelo menos um item: digite a descrição em Itens, ou marque os itens do orçamento." };
  const semQtde = validos.filter((i) => !(i.quantidade > 0)).map((i) => i.descricao);
  if (semQtde.length) return { erro: `Falta a quantidade (maior que zero) em: ${semQtde.join(", ")}.` };

  const nomes = [
    ...new Set(
      [...form.getAll("fornecedor").map(String), ...validos.flatMap((i) => Object.keys(i.precos))].map((f) => f.trim().toUpperCase()).filter(Boolean),
    ),
  ];

  const { data: cot, error } = await supabase
    .from("cotacoes")
    .insert({
      empresa_id: empresaId,
      obra_id: obraId,
      numero,
      titulo,
      apropriacao_id: txt(form, "apropriacao_id"),
      grupo_id: txt(form, "grupo_id"),
    })
    .select("id")
    .single();
  if (error) return { erro: error.code === "23505" ? `Já existe a cotação COT${numero}. Use outro número.` : error.message };

  const { data: criados, error: erroItens } = await supabase
    .from("cotacao_itens")
    .insert(validos.map(({ precos: _, ...i }, n) => ({ ...i, empresa_id: empresaId, cotacao_id: cot.id, ordem: n + 1 })))
    .select("id, ordem");
  // Se algo der errado depois de criar a cotação, desfaz tudo: assim não sobra uma cotação pela metade
  // travando o número ("Já existe a cotação COTxx") quando você tenta salvar de novo.
  const desfazer = async (erro: string): Promise<Estado> => {
    await supabase.from("cotacoes").delete().eq("id", cot.id);
    return { erro: `Não consegui salvar a cotação: ${erro}` };
  };
  if (erroItens) return desfazer(erroItens.message);

  try {
    for (const [n, nome] of nomes.entries()) {
      const fornecedorId = await fornecedorPorNome(supabase, empresaId, nome);
      const { error: e } = await supabase
        .from("cotacao_propostas")
        .insert({ empresa_id: empresaId, cotacao_id: cot.id, fornecedor_id: fornecedorId, ordem: n + 1 });
      if (e) return desfazer(e.code === "23505" ? `o fornecedor ${nome} foi digitado duas vezes.` : e.message);
    }
    // Preços lidos das cotações importadas entram direto na coluna do fornecedor.
    const { data: props } = await supabase.from("cotacao_propostas").select("id, fornecedores(nome)").eq("cotacao_id", cot.id);
    const propostaDe = new Map((props ?? []).map((p) => [(p.fornecedores as unknown as { nome: string } | null)?.nome ?? "", p.id as string]));
    const precos = validos.flatMap((i, n) => {
      const itemId = criados?.find((c) => c.ordem === n + 1)?.id;
      return Object.entries(i.precos).flatMap(([nome, p]) => {
        const propostaId = propostaDe.get(nome.trim().toUpperCase());
        const valor = valorBr(p.valor);
        if (!itemId || !propostaId || !Number.isFinite(valor)) return [];
        return [linhaPreco(empresaId, cot.id, propostaId, itemId, valor, p, i)];
      });
    });
    if (precos.length) {
      const { error: e } = await supabase.from("cotacao_precos").insert(precos);
      if (e) return desfazer(e.message);
    }
    // Frete e desconto lidos das cotações importadas: vão para a coluna do fornecedor.
    let extras: Record<string, { frete?: string; desconto?: string }> = {};
    try {
      extras = JSON.parse(String(form.get("extras") ?? "{}"));
    } catch {}
    for (const [nome, x] of Object.entries(extras)) {
      const propostaId = propostaDe.get(nome.trim().toUpperCase());
      if (propostaId) await aplicarFreteDesconto(supabase, propostaId, x.frete, x.desconto);
    }
  } catch (e) {
    return desfazer(e instanceof Error ? e.message : String(e));
  }

  revalidatePath(`/obras/${obraId}/compras`);
  redirect(`/obras/${obraId}/compras/${cot.id}`);
}

// Salva o mapa de cotações inteiro: preços, frete, desconto inicial, condição, desconto à vista, prazo e a observação de cada fornecedor.
export async function salvarMapa(obraId: string, cotacaoId: string, _: Estado, form: FormData): Promise<Estado> {
  const { supabase, empresaId } = await exigirEmpresa();

  const { data: propostas } = await supabase.from("cotacao_propostas").select("id, fornecedores(nome)").eq("cotacao_id", cotacaoId);
  const { data: itens } = await supabase.from("cotacao_itens").select("id").eq("cotacao_id", cotacaoId);
  const { data: cotacao } = await supabase.from("cotacoes").select("*").eq("id", cotacaoId).single();

  // Quem tem preço na tela precisa ter condição de pagamento e prazo: sem isso nada é salvo.
  const aviso = avisoBasico(
    (propostas ?? [])
      .filter((p) => form.has(`frete_${p.id}`) && (itens ?? []).some((i) => txt(form, `preco_${p.id}_${i.id}`)))
      .map((p) => ({
        fornecedor: String((p.fornecedores as unknown as { nome?: string } | null)?.nome ?? "fornecedor"),
        condicao: txt(form, `condicao_${p.id}`),
        prazo: txt(form, `prazo_${p.id}`),
      })),
    cotacao?.tipo === "empreiteiro",
  );
  if (aviso) return { erro: aviso };

  const precos: { empresa_id: string; cotacao_id: string; proposta_id: string; item_id: string; valor_unitario: number }[] = [];
  const apagar: { proposta_id: string; item_id: string }[] = [];
  for (const p of propostas ?? []) {
    for (const i of itens ?? []) {
      const k = `preco_${p.id}_${i.id}`;
      // Só mexe no preço se o campo veio na tela: campo ausente nunca apaga preço salvo.
      if (!form.has(k)) continue;
      const v = valorBr(txt(form, k));
      if (Number.isFinite(v)) precos.push({ empresa_id: empresaId, cotacao_id: cotacaoId, proposta_id: p.id, item_id: i.id, valor_unitario: v });
      else apagar.push({ proposta_id: p.id, item_id: i.id });
    }
    if (!form.has(`frete_${p.id}`)) continue; // fornecedor que não estava na tela: não zera nada
    const dados = {
      frete: valorBr(txt(form, `frete_${p.id}`)) || 0,
      desconto: valorBr(txt(form, `desconto_${p.id}`)) || 0,
      condicao_pagamento: maiusculo(txt(form, `condicao_${p.id}`)),
      prazo_entrega: maiusculo(txt(form, `prazo_${p.id}`)),
      ...(form.has(`obs_${p.id}`) ? { obs: maiusculo(txt(form, `obs_${p.id}`)) } : {}),
    };
    let { error } = await supabase
      .from("cotacao_propostas")
      .update({ ...dados, desconto_inicial: valorBr(txt(form, `descini_${p.id}`)) || 0 })
      .eq("id", p.id);
    // Banco ainda sem o campo "desconto inicial" (SQL não rodado): salva o resto em vez de travar.
    if (error && error.message.includes("desconto_inicial")) ({ error } = await supabase.from("cotacao_propostas").update(dados).eq("id", p.id));
    if (error) return { erro: error.message };
  }

  if (precos.length) {
    const { error } = await supabase.from("cotacao_precos").upsert(precos, { onConflict: "proposta_id,item_id" });
    if (error) return { erro: error.message };
  }
  for (const a of apagar) {
    await supabase.from("cotacao_precos").delete().eq("proposta_id", a.proposta_id).eq("item_id", a.item_id);
  }

  // Fornecedor escolhido à mão no mapa (vazio = automático, o de melhor preço). Só grava se mudou.
  if (form.has("escolhida") && cotacao?.tipo !== "empreiteiro") {
    const escolhida = txt(form, "escolhida") || null;
    const atual = (cotacao as { proposta_escolhida_id?: string | null } | null)?.proposta_escolhida_id ?? null;
    if (escolhida !== atual && (!escolhida || (propostas ?? []).some((p) => p.id === escolhida))) {
      const { error } = await supabase.from("cotacoes").update({ proposta_escolhida_id: escolhida }).eq("id", cotacaoId);
      if (error) return { erro: error.message };
    }
  }

  const novo = txt(form, "novo_fornecedor");
  if (novo) {
    const fornecedorId = await fornecedorPorNome(supabase, empresaId, novo);
    const { error } = await supabase
      .from("cotacao_propostas")
      .insert({ empresa_id: empresaId, cotacao_id: cotacaoId, fornecedor_id: fornecedorId, ordem: (propostas?.length ?? 0) + 1 });
    if (error) return { erro: error.code === "23505" ? "Esse fornecedor já está na cotação." : error.message };
  }

  revalidatePath(`/obras/${obraId}`, "layout"); // também aparece na aba Empreiteiro
  return {};
}

// Troca o fornecedor de uma coluna do mapa (nome digitado errado, lido errado da cotação etc.). Preços ficam.
export async function trocarFornecedor(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const nome = txt(form, "nome")?.toUpperCase();
  if (!nome) throw new Error("Digite o nome do fornecedor.");
  const fornecedorId = await fornecedorPorNome(supabase, empresaId, nome);
  const { error } = await supabase
    .from("cotacao_propostas")
    .update({ fornecedor_id: fornecedorId })
    .eq("id", String(form.get("proposta_id")))
    .eq("cotacao_id", cotacaoId);
  if (error) throw new Error(error.code === "23505" ? `${nome} já está nesta cotação.` : error.message);
  revalidatePath(`/obras/${obraId}`, "layout"); // também aparece na aba Empreiteiro
}

export async function removerFornecedor(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("cotacao_propostas").delete().eq("id", String(form.get("proposta_id"))).eq("cotacao_id", cotacaoId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout"); // também aparece na aba Empreiteiro
}

// Dados da cotação aberta: nome, data, apropriação e grupo (a observação fica no próprio mapa).
export async function salvarCotacao(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const titulo = txt(form, "titulo")?.toUpperCase();
  if (!titulo) throw new Error("Dê um nome à cotação.");
  const { error } = await supabase
    .from("cotacoes")
    .update({
      titulo,
      ...(txt(form, "data") ? { data: txt(form, "data") } : {}),
      apropriacao_id: txt(form, "apropriacao_id"),
      grupo_id: txt(form, "grupo_id"),
    })
    .eq("id", cotacaoId)
    .eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}/compras`, "layout");
}

// Inclui (sem id) ou altera (com id) um item da cotação aberta.
export async function salvarItemCotacao(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase, empresaId } = await exigirEmpresa();
  const id = txt(form, "id");
  const linha = {
    descricao: txt(form, "descricao")?.toUpperCase() ?? "",
    quantidade: valorBr(txt(form, "quantidade")),
    unidade: txt(form, "unidade")?.toUpperCase() ?? null,
    ...(form.has("tipo") ? { tipo: tipoItem(txt(form, "tipo")) } : {}),
  };
  if (!linha.descricao) throw new Error("Informe a descrição do item.");
  if (!(linha.quantidade > 0)) throw new Error("A quantidade precisa ser maior que zero.");
  let error;
  if (id) ({ error } = await supabase.from("cotacao_itens").update(linha).eq("id", id).eq("cotacao_id", cotacaoId));
  else {
    const { data: ultimo } = await supabase.from("cotacao_itens").select("ordem").eq("cotacao_id", cotacaoId).order("ordem", { ascending: false }).limit(1).maybeSingle();
    ({ error } = await supabase.from("cotacao_itens").insert({ ...linha, empresa_id: empresaId, cotacao_id: cotacaoId, ordem: (ultimo?.ordem ?? 0) + 1 }));
  }
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout"); // também aparece na aba Empreiteiro
}

export async function excluirItemCotacao(obraId: string, cotacaoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("cotacao_itens").delete().eq("id", String(form.get("id"))).eq("cotacao_id", cotacaoId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}`, "layout"); // também aparece na aba Empreiteiro
}

// Itens lidos de arquivos/prints, já revisados, entrando numa cotação aberta.
// Item com vinculo = já existe na cotação (só lança o preço); sem vinculo = item novo.
// Com fornecedor, os preços vão para a coluna dele (cria a coluna se ainda não existir).
export type LoteParaCotacao = {
  fornecedor: string;
  frete?: string;
  desconto?: string;
  itens: { descricao: string; quantidade: string; unidade: string; tipo: string; preco: string; vinculo: string }[];
};
export async function importarNaCotacao(obraId: string, cotacaoId: string, lotes: LoteParaCotacao[]): Promise<string | void> {
  const { supabase, empresaId } = await exigirEmpresa();
  const { data: atuais, error: erroAtuais } = await supabase.from("cotacao_itens").select("id, descricao, quantidade, ordem").eq("cotacao_id", cotacaoId);
  if (erroAtuais) return erroAtuais.message;
  const itens = (atuais ?? []).map((i) => ({ ...i, quantidade: Number(i.quantidade) }));
  let ordem = Math.max(0, ...itens.map((i) => i.ordem));

  const semQtde = lotes.flatMap((l) => l.itens.filter((i) => !i.vinculo && !(valorBr(i.quantidade) > 0)).map((i) => i.descricao.toUpperCase()));
  if (semQtde.length) return `Falta a quantidade (maior que zero) em: ${semQtde.join(", ")}.`;

  const { data: props } = await supabase.from("cotacao_propostas").select("id, fornecedores(nome)").eq("cotacao_id", cotacaoId);
  let nProps = props?.length ?? 0;
  const propostaDe = new Map((props ?? []).map((p) => [(p.fornecedores as unknown as { nome: string } | null)?.nome ?? "", p.id as string]));

  for (const lote of lotes) {
    const nome = lote.fornecedor.trim().toUpperCase();
    let propostaId = nome ? propostaDe.get(nome) : undefined;
    if (nome && !propostaId) {
      const fornecedorId = await fornecedorPorNome(supabase, empresaId, nome);
      const { data, error } = await supabase
        .from("cotacao_propostas")
        .insert({ empresa_id: empresaId, cotacao_id: cotacaoId, fornecedor_id: fornecedorId, ordem: ++nProps })
        .select("id")
        .single();
      if (error) return error.message;
      propostaId = data.id as string;
      propostaDe.set(nome, propostaId);
    }

    const precos: ReturnType<typeof linhaPreco>[] = [];
    for (const i of lote.itens) {
      let item = itens.find((x) => x.id === i.vinculo);
      if (!item) {
        const novo = {
          descricao: i.descricao.trim().toUpperCase(),
          quantidade: valorBr(i.quantidade),
          unidade: i.unidade.trim().toUpperCase() || null,
          tipo: tipoItem(i.tipo),
        };
        const { data, error } = await supabase
          .from("cotacao_itens")
          .insert({ ...novo, empresa_id: empresaId, cotacao_id: cotacaoId, ordem: ++ordem })
          .select("id, descricao, quantidade, ordem")
          .single();
        if (error) return error.message;
        item = { ...data, quantidade: Number(data.quantidade) };
        itens.push(item);
      } else if (i.tipo) {
        await supabase.from("cotacao_itens").update({ tipo: tipoItem(i.tipo) }).eq("id", item.id);
      }
      const valor = valorBr(i.preco);
      if (propostaId && Number.isFinite(valor)) {
        precos.push(linhaPreco(empresaId, cotacaoId, propostaId, item.id, valor, { valor: i.preco, descricao: i.descricao, quantidade: i.quantidade }, item));
      }
    }
    if (precos.length) {
      const { error } = await supabase.from("cotacao_precos").upsert(precos, { onConflict: "proposta_id,item_id" });
      if (error) return error.message;
    }
    if (propostaId) await aplicarFreteDesconto(supabase, propostaId, lote.frete, lote.desconto);
  }
  revalidatePath(`/obras/${obraId}`, "layout"); // também aparece na aba Empreiteiro
}

export async function gerarPedido(obraId: string, cotacaoId: string, _: Estado, form: FormData): Promise<Estado> {
  const { supabase, admin } = await exigirEmpresa();
  const propostaId = txt(form, "proposta_id");
  const n = Math.max(1, Math.min(60, Number(txt(form, "parcelas")) || 1));
  const primeiro = txt(form, "primeiro_vencimento");
  const intervalo = Math.max(0, Number(txt(form, "intervalo")) || 30);
  if (!propostaId) return { erro: "Escolha o fornecedor vencedor." };
  if (!primeiro) return { erro: "Informe o vencimento da 1ª parcela." };
  // Colaborador: só com a cotação aprovada e do fornecedor aprovado (o banco confere de novo).
  if (!admin) {
    const { data: cot } = await supabase.from("cotacoes").select("*").eq("id", cotacaoId).eq("obra_id", obraId).single();
    const c = cot as { aprovado_em?: string | null; proposta_escolhida_id?: string | null } | null;
    if (c && c.aprovado_em === null) return { erro: "O pedido só pode ser gerado depois que o administrador aprovar a cotação." };
    const aprovada = await escolhidaDaCotacao(supabase, cotacaoId, c?.proposta_escolhida_id ?? null);
    if (aprovada && aprovada !== propostaId) return { erro: "O pedido precisa ser do fornecedor aprovado na cotação." };
  }
  const { data: basico } = await supabase.from("cotacao_propostas").select("condicao_pagamento, prazo_entrega").eq("id", propostaId).single();
  const falta = faltaBasico({ condicao: basico?.condicao_pagamento, prazo: basico?.prazo_entrega });
  if (falta.length) return { erro: `Antes de fechar, preencha no mapa ${falta.join(" e ")} do fornecedor escolhido e salve.` };

  const avista = txt(form, "avista") !== "0";
  const { data: tot } = await supabase.from("v_proposta_total").select("*").eq("proposta_id", propostaId).single();
  const total = Number((avista ? tot?.total : ((tot as { subtotal?: number } | null)?.subtotal ?? tot?.total)) ?? 0);
  if (!(total > 0)) return { erro: "O fornecedor escolhido ainda não tem preços." };

  const args = { p_proposta_id: propostaId, p_parcelas: dividirParcelas(total, n, primeiro, intervalo), p_condicao: maiusculo(txt(form, "condicao")) };
  let { data: pedidoId, error } = await supabase.rpc("gerar_pedido", { ...args, p_avista: avista });
  // Banco com a função antiga (SQL novo não rodado): ela sempre usa o total com desconto.
  if (error?.code === "PGRST202") ({ data: pedidoId, error } = await supabase.rpc("gerar_pedido", args));
  if (error) return { erro: error.message };

  revalidatePath(`/obras/${obraId}`, "layout");
  redirect(`/obras/${obraId}/compras/${cotacaoId}/pedido?novo=${pedidoId}`);
}

export async function cancelarCotacao(obraId: string, cotacaoId: string) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("cotacoes").update({ status: "cancelada" }).eq("id", cotacaoId).eq("status", "aberta");
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}/compras`);
  redirect(`/obras/${obraId}/compras`);
}

export async function registrarRecebimento(obraId: string, cotacaoId: string, pedidoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase
    .from("pedidos")
    .update({ status: "recebido", recebido_em: txt(form, "recebido_em"), nota_fiscal: txt(form, "nota_fiscal")?.toUpperCase() ?? null })
    .eq("id", pedidoId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}/compras`);
  revalidatePath(`/obras/${obraId}/compras/${cotacaoId}/pedido`);
}

// Corrige o pedido já emitido: condição de pagamento, data do recebimento e nota fiscal.
export async function atualizarPedido(obraId: string, cotacaoId: string, pedidoId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const recebido = txt(form, "recebido_em");
  const { error } = await supabase
    .from("pedidos")
    .update({
      condicao_pagamento: maiusculo(txt(form, "condicao_pagamento")),
      nota_fiscal: txt(form, "nota_fiscal")?.toUpperCase() ?? null,
      ...(form.has("recebido_em") ? { recebido_em: recebido, status: recebido ? "recebido" : "emitido" } : {}),
    })
    .eq("id", pedidoId)
    .eq("obra_id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}/compras`);
  revalidatePath(`/obras/${obraId}/compras/${cotacaoId}/pedido`);
}

// Chave PIX do fornecedor, digitada no pedido: fica salva no cadastro e vale para os próximos pedidos.
export async function salvarPixFornecedor(obraId: string, cotacaoId: string, fornecedorId: string, form: FormData) {
  const { supabase } = await exigirEmpresa();
  const { error } = await supabase.from("fornecedores").update({ chave_pix: txt(form, "chave_pix") }).eq("id", fornecedorId);
  if (error) throw new Error(error.message);
  revalidatePath(`/obras/${obraId}/compras/${cotacaoId}/pedido`);
  revalidatePath(`/obras/${obraId}/a-pagar`);
}

// Estorna o pedido (só administrador): apaga o pedido e as parcelas a pagar, a cotação volta a ficar aberta
// e editável, aguardando aprovação de novo. Se alguma parcela já foi paga, não estorna: o pagamento precisa
// ser desfeito antes em A pagar / Lançamentos.
export async function estornarPedido(obraId: string, cotacaoId: string, voltar: "mapa" | "pedido") {
  const { supabase, admin } = await exigirEmpresa();
  const destino = voltar === "pedido" ? `/obras/${obraId}/compras/${cotacaoId}/pedido` : `/obras/${obraId}/compras/${cotacaoId}`;
  const falha = (msg: string) => redirect(`${destino}?erro=${encodeURIComponent(msg)}`);
  if (!admin) falha("Só o administrador pode estornar o pedido.");

  const { data: ped } = await supabase.from("pedidos").select("id").eq("cotacao_id", cotacaoId).eq("obra_id", obraId).maybeSingle();
  if (ped) {
    const { count } = await supabase.from("lancamentos").select("id", { count: "exact", head: true }).eq("pedido_id", ped.id).eq("status", "pago");
    if (count) falha(`Este pedido já tem ${count} parcela(s) paga(s). Desmarque o pagamento em A pagar ou Lançamentos e tente de novo.`);
    const { error: e1 } = await supabase.from("lancamentos").delete().eq("pedido_id", ped.id);
    if (e1) falha(e1.message);
    const { error: e2 } = await supabase.from("pedidos").delete().eq("id", ped.id);
    if (e2) falha(e2.message);
  }
  const { error } = await supabase.from("cotacoes").update({ status: "aberta", aprovado_em: null }).eq("id", cotacaoId).eq("obra_id", obraId);
  if (error) falha(error.message);

  revalidatePath(`/obras/${obraId}`, "layout");
  revalidatePath("/aprovacoes");
  redirect(`/obras/${obraId}/compras/${cotacaoId}?estornado=1`);
}
