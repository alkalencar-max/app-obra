import Link from "next/link";
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { txt, valorBr } from "@/lib/campos";
import { SITUACOES_OBRA, reais } from "@/lib/formato";
import { CampoLogo } from "@/components/campo-logo";
import { ExcluirObra } from "@/components/excluir-obra";
import { vinculosObra } from "@/lib/vinculos-obra";
import { logoDoForm } from "@/lib/logos";
import { exigirEmpresa } from "@/lib/sessao";

// Cabeçalho da obra (aba "Cabeçalho" da planilha): dados que saem no topo de orçamentos, relatórios e boletins.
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
      area_equivalente: valorBr(txt(form, "area_equivalente")) > 0 ? valorBr(txt(form, "area_equivalente")) : null,
      responsavel_tecnico: txt(form, "responsavel_tecnico"),
      uso: txt(form, "uso"),
      inicio_planejado: txt(form, "inicio_planejado"),
      fim_planejado: txt(form, "fim_planejado"),
      fim_atualizado: txt(form, "fim_atualizado"),
      ...(txt(form, "bm_inicio") ? { bm_inicio: `${txt(form, "bm_inicio")}-01` } : {}),
      status: SITUACOES_OBRA.some((s) => s.valor === status) ? status : "em_andamento",
      ...(logo !== undefined ? { logo_cliente: logo } : {}),
    })
    .eq("id", obraId);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  redirect(`/obras/${obraId}/cabecalho?ok=1`);
}

export default async function Cabecalho({ params, searchParams }: PageProps<"/obras/[id]/cabecalho">) {
  const { id } = await params;
  const { ok } = await searchParams;
  const { supabase, admin } = await exigirEmpresa();
  const { data: obra } = await supabase
    .from("obras")
    .select("nome, endereco, cliente, area_m2, bm_inicio, inicio_planejado, fim_planejado, fim_atualizado, status, responsavel_tecnico, uso, area_equivalente")
    .eq("id", id)
    .maybeSingle();
  if (!obra) notFound();
  // Separado: se a coluna da logo ainda não existir no banco, a tela continua funcionando.
  const { data: logo } = await supabase.from("obras").select("logo_cliente").eq("id", id).maybeSingle();
  const vinculos = admin ? await vinculosObra(supabase, id) : [];
  const [{ data: etapas }, { data: empresa }] = await Promise.all([
    supabase.from("etapas").select("valor_orcado").eq("obra_id", id),
    supabase.from("obras").select("empresas(nome)").eq("id", id).maybeSingle(),
  ]);
  const total = (etapas ?? []).reduce((s, e) => s + Number(e.valor_orcado), 0);
  const area = Number(obra.area_m2 ?? 0);

  return (
    <div className="space-y-4">
      {ok && <p className="rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">Cabeçalho salvo.</p>}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="kpi"><p>Empresa</p><p className="text-base">{(empresa?.empresas as unknown as { nome: string } | null)?.nome ?? "—"}</p></div>
        <div className="kpi"><p>Etapas da EAP</p><p>{etapas?.length ?? 0}</p></div>
        <div className="kpi kpi-forte"><p>Orçamento total</p><p>{reais(total)}</p></div>
        <div className="kpi"><p>R$ / m²</p><p>{area ? reais(total / area) : "informe a área"}</p></div>
      </section>
      <form action={salvarDados.bind(null, id)} className="cartao grid gap-3 sm:grid-cols-3">
        <h2 className="sm:col-span-3">Cabeçalho da obra</h2>
        <p className="text-xs text-stone-500 sm:col-span-3">Preenchido uma vez: estes dados saem no topo do orçamento, das cotações, dos boletins de medição e dos relatórios. A área construída é a base do R$/m² em todas as abas.</p>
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
          <label className="rotulo" htmlFor="area_equivalente">Área construída equivalente (m²)</label>
          <input className="campo" id="area_equivalente" name="area_equivalente" inputMode="decimal" defaultValue={obra.area_equivalente ? Number(obra.area_equivalente).toLocaleString("pt-BR") : ""} />
        </div>
        <div>
          <label className="rotulo" htmlFor="uso">Uso</label>
          <input className="campo uppercase" id="uso" name="uso" list="usos" defaultValue={obra.uso ?? ""} placeholder="RESIDENCIAL" />
          <datalist id="usos"><option value="RESIDENCIAL" /><option value="COMERCIAL" /><option value="MISTO" /><option value="INDUSTRIAL" /></datalist>
        </div>
        <div>
          <label className="rotulo" htmlFor="responsavel_tecnico">Responsável técnico</label>
          <input className="campo" id="responsavel_tecnico" name="responsavel_tecnico" defaultValue={obra.responsavel_tecnico ?? ""} placeholder="ENG. NOME - CREA" />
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
        <div>
          <label className="rotulo" htmlFor="bm_inicio">Mês do BM01</label>
          <input className="campo" id="bm_inicio" name="bm_inicio" type="month" defaultValue={obra.bm_inicio ? String(obra.bm_inicio).slice(0, 7) : ""} />
          <p className="mt-1 text-xs text-stone-500">O mês seguinte é o BM02, e assim por diante. Fica no mês do primeiro lançamento se não preencher.</p>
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
