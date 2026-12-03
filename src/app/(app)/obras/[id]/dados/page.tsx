import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { txt, valorBr } from "@/lib/campos";
import { SITUACOES_OBRA } from "@/lib/formato";
import { CampoLogo } from "@/components/campo-logo";
import { ExcluirObra } from "@/components/excluir-obra";
import { vinculosObra } from "@/lib/vinculos-obra";
import { logoDoForm } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";

// Edição dos dados cadastrais da obra.
async function salvarDados(obraId: string, form: FormData) {
  "use server";
  const { supabase } = await exigirEmpresa();
  const nome = txt(form, "nome");
  if (!nome) throw new Error("Informe o nome da obra.");
  const area = valorBr(txt(form, "area"));
  const status = String(form.get("status") ?? "");
  const logo = logoDoForm(form, "logo_cliente");
  const { error } = await supabase
    .from("obras")
    .update({
      nome,
      endereco: txt(form, "endereco"),
      cliente: txt(form, "cliente"),
      area_m2: area > 0 ? area : null,
      inicio_planejado: txt(form, "inicio_planejado"),
      fim_planejado: txt(form, "fim_planejado"),
      fim_atualizado: txt(form, "fim_atualizado"),
      status: SITUACOES_OBRA.some((s) => s.valor === status) ? status : "em_andamento",
      ...(logo !== undefined ? { logo_cliente: logo } : {}),
    })
    .eq("id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  redirect(`/obras/${obraId}`);
}

export default async function DadosObra({ params }: PageProps<"/obras/[id]/dados">) {
  const { id } = await params;
  const { supabase, admin } = await exigirEmpresa();
  const { data: obra } = await supabase
    .from("obras")
    .select("nome, endereco, cliente, area_m2, inicio_planejado, fim_planejado, fim_atualizado, status")
    .eq("id", id)
    .maybeSingle();
  if (!obra) notFound();
  // Separado: se a coluna da logo ainda não existir no banco, a tela continua funcionando.
  const { data: logo } = await supabase.from("obras").select("logo_cliente").eq("id", id).maybeSingle();
  const vinculos = admin ? await vinculosObra(supabase, id) : [];

  return (
    <div className="space-y-4">
      <form action={salvarDados.bind(null, id)} className="cartao grid gap-3 sm:grid-cols-3">
        <h2 className="sm:col-span-3">Editar dados da obra</h2>
        <div>
          <label className="rotulo" htmlFor="nome">Nome</label>
          <input className="campo" id="nome" name="nome" defaultValue={obra.nome} required />
        </div>
        <div>
          <label className="rotulo" htmlFor="cliente">Cliente</label>
          <input className="campo" id="cliente" name="cliente" defaultValue={obra.cliente ?? ""} />
        </div>
        <div>
          <label className="rotulo" htmlFor="endereco">Endereço</label>
          <input className="campo" id="endereco" name="endereco" defaultValue={obra.endereco ?? ""} />
        </div>
        <div>
          <label className="rotulo" htmlFor="area">Área construída (m²)</label>
          <input
            className="campo"
            id="area"
            name="area"
            inputMode="decimal"
            defaultValue={obra.area_m2 ? Number(obra.area_m2).toLocaleString("pt-BR") : ""}
          />
        </div>
        <div>
          <label className="rotulo" htmlFor="status">Situação</label>
          <select className="campo" id="status" name="status" defaultValue={obra.status}>
            {SITUACOES_OBRA.map((s) => <option key={s.valor} value={s.valor}>{s.nome}</option>)}
          </select>
        </div>
        <div />
        <div>
          <label className="rotulo" htmlFor="inicio_planejado">Início</label>
          <input className="campo" id="inicio_planejado" name="inicio_planejado" type="date" defaultValue={obra.inicio_planejado ?? ""} />
        </div>
        <div>
          <label className="rotulo" htmlFor="fim_planejado">Término previsto</label>
          <input className="campo" id="fim_planejado" name="fim_planejado" type="date" defaultValue={obra.fim_planejado ?? ""} />
        </div>
        <div>
          <label className="rotulo" htmlFor="fim_atualizado">Término reprogramado</label>
          <input className="campo" id="fim_atualizado" name="fim_atualizado" type="date" defaultValue={obra.fim_atualizado ?? ""} />
        </div>
        <div className="sm:col-span-3">
          <CampoLogo nome="logo_cliente" rotulo="Logo do cliente (sai à direita no topo dos relatórios, boletins e orçamentos desta obra)" atual={(logo?.logo_cliente as string | null) ?? null} />
        </div>
        <div className="flex gap-2 sm:col-span-3">
          <button className="botao">Salvar</button>
          <Link href={`/obras/${id}`} className="botao-secundario">Cancelar</Link>
        </div>
      </form>
      {admin && (
        <section className="cartao">
          <h2>Excluir obra</h2>
          <ExcluirObra obraId={id} nome={obra.nome} vinculos={vinculos} voltar="inicio" />
        </section>
      )}
    </div>
  );
}
