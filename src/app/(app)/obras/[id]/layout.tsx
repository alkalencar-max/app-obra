import Link from "next/link";
import { notFound } from "next/navigation";
import { dataBr, nomeSituacaoObra } from "@/lib/formato";
import { garantirApropriacoes } from "@/lib/apropriacoes";
import { exigirEmpresa } from "@/lib/sessao";
import { Abas } from "./abas";

export default async function LayoutObra({ children, params }: LayoutProps<"/obras/[id]">) {
  const { id } = await params;
  const { supabase, empresaId } = await exigirEmpresa();
  const { data: obra } = await supabase.from("obras").select("nome, endereco, cliente, area_m2, inicio_planejado, fim_planejado, fim_atualizado, status").eq("id", id).maybeSingle();
  if (!obra) notFound();
  await garantirApropriacoes(supabase, empresaId, id);

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl bg-stone-800 text-white shadow-md print:hidden">
        <div className="px-4 pt-3 pb-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-2xl font-bold">{obra.nome}</h1>
            <Link href={`/obras/${id}/cabecalho`} className="botao-mini">
              Editar cabeçalho
            </Link>
            <Link href={`/obras/${id}/relatorio-cliente`} className="botao-mini">
              Gerar relatório para o cliente
            </Link>
          </div>
          <p className="text-sm text-stone-300">
            {[
              obra.cliente ? `Cliente: ${obra.cliente}` : null,
              obra.endereco,
              obra.area_m2 ? `${Number(obra.area_m2).toLocaleString("pt-BR")} m²` : null,
              obra.inicio_planejado ? `início ${dataBr(obra.inicio_planejado)}` : null,
              obra.fim_atualizado || obra.fim_planejado ? `término ${dataBr(obra.fim_atualizado || obra.fim_planejado)}` : null,
              obra.status !== "em_andamento" ? nomeSituacaoObra(obra.status) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        <Abas id={id} />
      </div>
      {children}
    </div>
  );
}
