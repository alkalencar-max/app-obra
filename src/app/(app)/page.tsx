import Link from "next/link";
import { redirect } from "next/navigation";
import { nomeSituacaoObra, reais } from "@/lib/formato";
import { aplicarEapBase } from "@/lib/eap-base";
import { exigirEmpresa } from "@/lib/sessao";

async function novaObra(form: FormData) {
  "use server";
  const { supabase, empresaId } = await exigirEmpresa();
  const area = Number(String(form.get("area") ?? "").replace(",", "."));
  const { data, error } = await supabase
    .from("obras")
    .insert({
      empresa_id: empresaId,
      nome: String(form.get("nome")).trim(),
      endereco: String(form.get("endereco") ?? "").trim() || null,
      cliente: String(form.get("cliente") ?? "").trim() || null,
      area_m2: area > 0 ? area : null,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  if (form.get("eap_base")) {
    await aplicarEapBase(supabase, empresaId, data.id);
    redirect(`/obras/${data.id}/orcamento`);
  }
  redirect(`/obras/${data.id}/apropriacoes`);
}

export default async function Obras() {
  const { supabase, admin } = await exigirEmpresa();
  const [{ data: obras }, { data: resumo }] = await Promise.all([
    supabase.from("obras").select("id, nome, endereco, cliente, area_m2, status").order("nome"),
    supabase.from("v_etapa_resumo").select("obra_id, orcado, pago"),
  ]);

  const totais = new Map<string, { orcado: number; pago: number }>();
  for (const r of resumo ?? []) {
    const t = totais.get(r.obra_id) ?? { orcado: 0, pago: 0 };
    t.orcado += Number(r.orcado);
    t.pago += Number(r.pago);
    totais.set(r.obra_id, t);
  }

  type Obra = NonNullable<typeof obras>[number];
  const cartao = (o: Obra) => {
    const t = totais.get(o.id) ?? { orcado: 0, pago: 0 };
    const pct = t.orcado ? Math.min(t.pago / t.orcado, 1) : 0;
    return (
      <Link key={o.id} href={`/obras/${o.id}`} className="cartao block hover:border-amber-400">
        <h2 className="flex items-baseline justify-between gap-2 font-semibold">
          {o.nome}
          {o.status !== "em_andamento" && <span className="text-xs font-normal text-stone-500">{nomeSituacaoObra(o.status)}</span>}
        </h2>
        <p className="truncate text-xs text-stone-500">{[o.cliente, o.endereco].filter(Boolean).join(" · ")}</p>
        <div className="mt-3 flex justify-between text-sm">
          <span>Realizado</span>
          <span className="font-semibold">{reais(t.pago)}</span>
        </div>
        <div className="flex justify-between text-xs text-stone-500">
          <span>Orçado</span>
          <span>{reais(t.orcado)}</span>
        </div>
        <div className="mt-2 h-1.5 rounded bg-stone-100">
          <div className="h-1.5 rounded bg-amber-500" style={{ width: `${pct * 100}%` }} />
        </div>
      </Link>
    );
  };
  // Concluídas ficam guardadas num bloco recolhido, para a lista mostrar só as obras ativas.
  const ativas = (obras ?? []).filter((o) => o.status !== "concluida");
  const concluidas = (obras ?? []).filter((o) => o.status === "concluida");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="titulo-pagina">Obras</h1>
        <div className="flex flex-wrap gap-2">
          <Link href="/painel" className="botao">Painel geral das obras</Link>
          {admin && <Link href="/importar" className="botao-secundario">Importar planilha de obra</Link>}
        </div>
      </div>

      {obras?.length ? (
        <>
          {ativas.length > 0 && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{ativas.map(cartao)}</div>}
          {concluidas.length > 0 && (
            <details className="cartao" open={!ativas.length}>
              <summary className="cursor-pointer text-sm font-semibold">Obras concluídas ({concluidas.length})</summary>
              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{concluidas.map(cartao)}</div>
            </details>
          )}
        </>
      ) : (
        <p className="cartao text-sm text-stone-600">
          Nenhuma obra ainda. O jeito mais rápido é <Link href="/importar" className="underline">importar a sua planilha de centro de custos</Link>.
        </p>
      )}

      {admin && <details className="cartao">
        <summary className="cursor-pointer text-sm font-semibold">Cadastrar obra do zero</summary>
        <form action={novaObra} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="rotulo" htmlFor="nome">Nome</label>
            <input className="campo" id="nome" name="nome" required />
          </div>
          <div>
            <label className="rotulo" htmlFor="cliente">Cliente</label>
            <input className="campo" id="cliente" name="cliente" />
          </div>
          <div>
            <label className="rotulo" htmlFor="endereco">Endereço</label>
            <input className="campo" id="endereco" name="endereco" />
          </div>
          <div>
            <label className="rotulo" htmlFor="area">Área construída (m²)</label>
            <input className="campo" id="area" name="area" inputMode="decimal" />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-4">
            <input type="checkbox" name="eap_base" defaultChecked />
            Começar com a EAP base de orçamento (etapas e itens padrão com preço base, destacados até você editar)
          </label>
          <div className="flex items-end">
            <button className="botao">Criar obra</button>
          </div>
        </form>
      </details>}
    </div>
  );
}
