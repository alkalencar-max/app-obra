import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { txt, valorBr } from "@/lib/campos";
import { exigirEmpresa } from "@/lib/sessao";

// Edição dos dados cadastrais da obra (os mesmos campos do "Cadastrar obra do zero").
async function salvarDados(obraId: string, form: FormData) {
  "use server";
  const { supabase } = await exigirEmpresa();
  const nome = txt(form, "nome");
  if (!nome) throw new Error("Informe o nome da obra.");
  const area = valorBr(txt(form, "area"));
  const { error } = await supabase
    .from("obras")
    .update({
      nome,
      endereco: txt(form, "endereco"),
      area_m2: area > 0 ? area : null,
    })
    .eq("id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  redirect(`/obras/${obraId}`);
}

export default async function DadosObra({ params }: PageProps<"/obras/[id]/dados">) {
  const { id } = await params;
  const { supabase } = await exigirEmpresa();
  const { data: obra } = await supabase.from("obras").select("nome, endereco, area_m2").eq("id", id).maybeSingle();
  if (!obra) notFound();

  return (
    <form action={salvarDados.bind(null, id)} className="cartao grid gap-3 sm:grid-cols-3">
      <h2 className="sm:col-span-3">Editar dados da obra</h2>
      <div>
        <label className="rotulo" htmlFor="nome">Nome</label>
        <input className="campo" id="nome" name="nome" defaultValue={obra.nome} required />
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
      <div className="flex gap-2 sm:col-span-3">
        <button className="botao">Salvar</button>
        <Link href={`/obras/${id}`} className="botao-secundario">Cancelar</Link>
      </div>
    </form>
  );
}
