import { exigirEmpresa } from "@/lib/sessao";
import { gerarPlanilhaEmpreiteiro } from "@/lib/planilha-empreiteiro";

// Baixa a planilha (.xlsx) para enviar ao empreiteiro preencher. Com ?proposta=, já vem com os dados e preços dele.
export async function GET(req: Request, ctx: RouteContext<"/obras/[id]/empreiteiro/[cot]/planilha">) {
  const { id, cot } = await ctx.params;
  const { supabase, empresaNome } = await exigirEmpresa();
  const { data: cotacao } = await supabase.from("cotacoes").select("numero, titulo, escopo_incluso, escopo_nao_incluso, obras(nome, endereco)").eq("id", cot).eq("obra_id", id).maybeSingle();
  if (!cotacao) return new Response("Cotação não encontrada", { status: 404 });
  const { data: itens } = await supabase.from("cotacao_itens").select("id, descricao, unidade, quantidade, construido, coeficiente").eq("cotacao_id", cot).order("ordem");
  const propostaId = new URL(req.url).searchParams.get("proposta");
  let empreiteiro = null;
  if (propostaId) {
    const [{ data: p }, { data: precos }] = await Promise.all([
      supabase.from("cotacao_propostas").select("prazo_entrega, condicao_pagamento, validade, fornecedores(nome)").eq("id", propostaId).eq("cotacao_id", cot).maybeSingle(),
      supabase.from("cotacao_precos").select("item_id, valor_unitario").eq("proposta_id", propostaId),
    ]);
    if (p)
      empreiteiro = {
        nome: (p.fornecedores as unknown as { nome: string } | null)?.nome ?? "",
        prazo: p.prazo_entrega,
        condicao: p.condicao_pagamento,
        validade: p.validade,
        precos: (itens ?? []).map((i) => {
          const v = precos?.find((x) => x.item_id === i.id)?.valor_unitario;
          return v == null ? null : Number(v);
        }),
      };
  }
  const obra = cotacao.obras as unknown as { nome: string; endereco: string | null } | null;
  const arquivo = await gerarPlanilhaEmpreiteiro({
    empresa: empresaNome || "Martins Engenharia",
    obra: [obra?.nome, obra?.endereco].filter(Boolean).join(" – "),
    titulo: cotacao.titulo,
    numero: cotacao.numero,
    itens: (itens ?? []).map((i) => ({ descricao: i.descricao, unidade: i.unidade, quantidade: Number(i.quantidade), construido: !!i.construido, coeficiente: i.coeficiente == null ? 1 : Number(i.coeficiente) })),
    incluso: cotacao.escopo_incluso,
    naoIncluso: cotacao.escopo_nao_incluso,
    empreiteiro,
  });
  const nome = `Cotacao_Empreiteiro_COT${cotacao.numero}${empreiteiro?.nome ? `_${empreiteiro.nome}` : ""}_${obra?.nome ?? ""}`.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w-]+/g, "_");
  return new Response(new Uint8Array(arquivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nome}.xlsx"`,
    },
  });
}
