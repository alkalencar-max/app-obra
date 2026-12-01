import type { exigirEmpresa } from "@/lib/sessao";
import type { VinculosOrdem } from "./editar-ordem";

type Supabase = Awaited<ReturnType<typeof exigirEmpresa>>["supabase"];

// O que está ligado à ordem de compra, para avisar antes de excluir.
export async function vinculosOrdem(supabase: Supabase, pedido: { id: string; status: string } | null): Promise<VinculosOrdem> {
  const vazio = { n: 0, total: 0 };
  if (!pedido) return { temPedido: false, recebido: false, aPagar: vazio, pagos: vazio };
  const { data } = await supabase.from("lancamentos").select("valor, status").eq("pedido_id", pedido.id);
  const soma = (status: string) => {
    const l = (data ?? []).filter((x) => x.status === status);
    return { n: l.length, total: l.reduce((s, x) => s + Number(x.valor), 0) };
  };
  return { temPedido: true, recebido: pedido.status === "recebido", aPagar: soma("a_pagar"), pagos: soma("pago") };
}
