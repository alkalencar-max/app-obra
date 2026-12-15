import { notFound } from "next/navigation";
import { exigirEmpresa } from "@/lib/sessao";
import { EditarLancamento, type LancamentoEdicao } from "./editar";

export default async function PaginaEditarLancamento({ params, searchParams }: PageProps<"/obras/[id]/lancamentos/[lanc]">) {
  const { id, lanc } = await params;
  const { voltar } = await searchParams;
  const { supabase } = await exigirEmpresa();

  const [{ data }, { data: apropriacoes }, { data: grupos }, { data: fornecedores }, { data: obraBm }] = await Promise.all([
    supabase
      .from("lancamentos")
      .select("id, data, vencimento, linha_digitavel, valor, descricao, obs, status, apropriacao_id, grupo_id, pedido_id, fornecedores(nome), medicoes(numero)")
      .eq("id", lanc)
      .eq("obra_id", id)
      .maybeSingle(),
    supabase.from("apropriacoes").select("id, nome").eq("obra_id", id).order("nome"),
    supabase.from("grupos").select("id, nome").order("ordem").order("nome"),
    supabase.from("fornecedores").select("nome").order("nome"),
    supabase.from("obras").select("bm_inicio").eq("id", id).single(),
  ]);
  if (!data) notFound();

  const lancamento: LancamentoEdicao = {
    id: data.id,
    data: data.data,
    vencimento: data.vencimento,
    linha_digitavel: data.linha_digitavel,
    valor: Number(data.valor),
    descricao: data.descricao,
    obs: data.obs,
    status: data.status,
    apropriacao_id: data.apropriacao_id,
    grupo_id: data.grupo_id,
    fornecedor: (data.fornecedores as unknown as { nome: string } | null)?.nome ?? "",
    medicao: (data.medicoes as unknown as { numero: number } | null)?.numero ?? null,
    pedido: !!data.pedido_id,
  };

  return (
    <EditarLancamento
      obraId={id}
      lancamento={lancamento}
      apropriacoes={apropriacoes ?? []}
      grupos={grupos ?? []}
      fornecedores={(fornecedores ?? []).map((f) => f.nome)}
      voltar={voltar === "a-pagar" ? "a-pagar" : "lancamentos"}
      bmInicio={(obraBm?.bm_inicio as string | null) ?? null}
    />
  );
}
