import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";

// Áreas que o administrador libera para cada colaborador (as mesmas regras valem no banco).
export const AREAS = [
  { id: "orcamento", nome: "Orçamento", detalhe: "etapas, itens e apropriações" },
  { id: "compras", nome: "Cotações e pedidos de compra", detalhe: "precisam da sua aprovação para sair assinados" },
  { id: "lancamentos", nome: "Lançamentos e pagamentos", detalhe: "lançar despesas e marcar pago" },
  { id: "contratos", nome: "Medições de contrato", detalhe: "contratos do empreiteiro e boletins (precisam da sua aprovação para sair assinados)" },
  { id: "cronograma", nome: "Cronograma", detalhe: "cronograma físico-financeiro" },
] as const;
export type Area = (typeof AREAS)[number]["id"];

// Usuário logado e a empresa dele. Quem ainda não tem empresa vai para o primeiro acesso.
export async function exigirEmpresa() {
  const supabase = await criarClienteServidor();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) redirect("/login");

  // "*" para não quebrar se o banco ainda não tiver as colunas novas (permissoes).
  const { data: membro } = await supabase
    .from("membros")
    .select("*, empresas(nome)")
    .eq("user_id", auth.claims.sub)
    .order("created_at")
    .limit(1)
    .maybeSingle();
  if (!membro) redirect("/bem-vindo");

  const empresa = membro.empresas as unknown as { nome: string } | null;
  const papel = (membro.papel as string | null) ?? "admin";
  const admin = papel === "admin";
  const permissoes = ((membro as { permissoes?: string[] | null }).permissoes ?? []) as string[];
  return {
    supabase,
    userId: auth.claims.sub as string,
    email: (auth.claims.email as string | undefined) ?? "",
    empresaId: membro.empresa_id as string,
    empresaNome: empresa?.nome ?? "",
    papel,
    admin,
    pode: (area: Area) => admin || permissoes.includes(area),
  };
}

// Para telas e ações só do administrador.
export async function exigirAdmin() {
  const sessao = await exigirEmpresa();
  if (!sessao.admin) redirect("/");
  return sessao;
}

// Aba Aprovações: o administrador aprova; quem tem acesso a Compras ou a Contratos vê o que está aguardando
// (e quem tem Compras gera o relatório de cotações para o cliente).
export async function exigirAcessoAprovacoes() {
  const sessao = await exigirEmpresa();
  if (!sessao.pode("compras") && !sessao.pode("contratos")) redirect("/");
  return sessao;
}
