import Link from "next/link";
import { bm, dataBr, reais } from "@/lib/formato";
import { garantirApropriacoes } from "@/lib/apropriacoes";
import { exigirEmpresa } from "@/lib/sessao";
import { estornarPagamento, excluirLancamento, marcarPago } from "../acoes";
import { FormLancamento } from "./form-lancamento";
import { LoteComprovantes } from "./lote-comprovantes";

type Linha = {
  id: string;
  data: string;
  valor: number;
  descricao: string;
  obs: string | null;
  status: "pago" | "a_pagar";
  comprovante_path: string | null;
  fornecedores: { nome: string } | null;
  apropriacoes: { nome: string } | null;
  grupos: { nome: string } | null;
  medicoes: { numero: number } | null;
};

const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
const dataIso = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : "");
// "1.234,56" ou "1234.56" -> 1234.56; vazio ou inválido -> null.
const numero = (v: string) => {
  if (!v) return null;
  const n = Number(v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v);
  return Number.isFinite(n) ? n : null;
};

export default async function Lancamentos({ params, searchParams }: PageProps<"/obras/[id]/lancamentos">) {
  const { id } = await params;
  const sp = await searchParams;
  const f = {
    bm: texto(sp.bm),
    q: texto(sp.q),
    de: dataIso(texto(sp.de)),
    ate: dataIso(texto(sp.ate)),
    forn: texto(sp.forn),
    etapa: texto(sp.etapa),
    aprop: texto(sp.aprop),
    grupo: texto(sp.grupo),
    sit: texto(sp.sit),
    vmin: texto(sp.vmin),
    vmax: texto(sp.vmax),
  };
  const filtrando = Object.values(f).some(Boolean);
  // Ordem da lista: mais recentes (padrão), maior valor ou menor valor. Não conta como filtro.
  const ordem = texto(sp.ordem);
  const { supabase, empresaId, admin } = await exigirEmpresa();
  await garantirApropriacoes(supabase, empresaId, id);

  const [{ data: apropriacoes }, { data: grupos }, { data: fornecedores }, { data: medicoes }, { data: etapas }] = await Promise.all([
    supabase.from("apropriacoes").select("id, nome, etapa_id").eq("obra_id", id).order("nome"),
    supabase.from("grupos").select("id, nome").order("ordem").order("nome"),
    supabase.from("fornecedores").select("id, nome").order("nome"),
    supabase.from("medicoes").select("id, numero").eq("obra_id", id).order("numero"),
    supabase.from("etapas").select("id, nome").eq("obra_id", id).order("ordem"),
  ]);

  let consulta = supabase
    .from("lancamentos")
    .select("id, data, valor, descricao, obs, status, comprovante_path, fornecedores(nome), apropriacoes(nome), grupos(nome), medicoes(numero)")
    .eq("obra_id", id)
    .order(ordem === "maior" || ordem === "menor" ? "valor" : "data", { ascending: ordem === "menor" })
    .order("created_at", { ascending: false })
    .limit(1000);
  const medicaoFiltro = medicoes?.find((m) => String(m.numero) === f.bm);
  if (f.bm === "sem") consulta = consulta.is("medicao_id", null);
  else if (medicaoFiltro) consulta = consulta.eq("medicao_id", medicaoFiltro.id);
  if (f.q) {
    // Procura na descrição e nas observações. Vírgula e parênteses quebrariam o filtro "or" do Supabase.
    const termo = f.q.replace(/[,()]/g, " ").trim();
    if (termo) consulta = consulta.or(`descricao.ilike.%${termo}%,obs.ilike.%${termo}%`);
  }
  if (f.de) consulta = consulta.gte("data", f.de);
  if (f.ate) consulta = consulta.lte("data", f.ate);
  if (f.forn === "sem") consulta = consulta.is("fornecedor_id", null);
  else if (fornecedores?.some((x) => x.id === f.forn)) consulta = consulta.eq("fornecedor_id", f.forn);
  if (apropriacoes?.some((x) => x.id === f.aprop)) consulta = consulta.eq("apropriacao_id", f.aprop);
  // Etapa: lançamentos de todas as apropriações dela ("sem" = apropriações ainda sem etapa).
  const etapaFiltro = f.etapa === "sem" ? { id: "sem", nome: "SEM ETAPA" } : etapas?.find((x) => x.id === f.etapa);
  if (etapaFiltro) {
    const daEtapa = (apropriacoes ?? []).filter((a) => (f.etapa === "sem" ? !a.etapa_id : a.etapa_id === f.etapa)).map((a) => a.id as string);
    consulta = consulta.in("apropriacao_id", daEtapa.length ? daEtapa : ["00000000-0000-0000-0000-000000000000"]);
  }
  if (f.grupo === "sem") consulta = consulta.is("grupo_id", null);
  else if (grupos?.some((x) => x.id === f.grupo)) consulta = consulta.eq("grupo_id", f.grupo);
  if (f.sit === "pago" || f.sit === "a_pagar") consulta = consulta.eq("status", f.sit);
  const vmin = numero(f.vmin);
  const vmax = numero(f.vmax);
  if (vmin !== null) consulta = consulta.gte("valor", vmin);
  if (vmax !== null) consulta = consulta.lte("valor", vmax);
  const [{ data }, { data: obraBm }] = await Promise.all([consulta, supabase.from("obras").select("bm_inicio").eq("id", id).single()]);
  const linhas = (data ?? []) as unknown as Linha[];
  const total = linhas.reduce((s, l) => s + Number(l.valor), 0);
  const totalAPagar = linhas.filter((l) => l.status === "a_pagar").reduce((s, l) => s + Number(l.valor), 0);
  // Com etapa ou grupo escolhido, um resumo de quanto foi em cada apropriação.
  const grupoFiltro = f.grupo === "sem" ? { nome: "SEM GRUPO" } : grupos?.find((x) => x.id === f.grupo);
  const porApropriacao = [...linhas.reduce((m, l) => m.set(l.apropriacoes?.nome ?? "Sem apropriação", (m.get(l.apropriacoes?.nome ?? "Sem apropriação") ?? 0) + Number(l.valor)), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);

  // Links temporários (1 h) para abrir os comprovantes guardados.
  const caminhos = linhas.map((l) => l.comprovante_path).filter((c): c is string => !!c);
  const { data: assinados } = caminhos.length
    ? await supabase.storage.from("comprovantes").createSignedUrls(caminhos, 3600)
    : { data: [] };
  const linkComprovante = new Map((assinados ?? []).flatMap((a) => (a.path && a.signedUrl ? [[a.path, a.signedUrl] as const] : [])));

  const acoes = (l: Linha) => (
    <div className="flex flex-wrap items-center gap-1 sm:justify-end">
      {l.comprovante_path && linkComprovante.get(l.comprovante_path) && (
        <a href={linkComprovante.get(l.comprovante_path)} target="_blank" rel="noreferrer" className="botao-mini-neutro" title="Ver comprovante">
          📎 comprovante
        </a>
      )}
      {l.status === "a_pagar" && (
        <form action={marcarPago.bind(null, id)} className="inline">
          <input type="hidden" name="id" value={l.id} />
          <button className="botao-mini-ok">marcar pago</button>
        </form>
      )}
      {admin && l.status === "pago" && (
        <details className="inline-block align-middle">
          <summary className="botao-mini-perigo cursor-pointer list-none">estornar</summary>
          <form action={estornarPagamento.bind(null, id)} className="mt-1 rounded border border-red-200 bg-red-50 p-2 text-xs text-red-900">
            <input type="hidden" name="id" value={l.id} />
            Volta para a pagar. <button className="botao-mini-perigo ml-1">confirmar</button>
          </form>
        </details>
      )}
      <Link href={`/obras/${id}/lancamentos/${l.id}`} className="botao-mini-neutro">editar</Link>
      <form action={excluirLancamento.bind(null, id)} className="inline">
        <input type="hidden" name="id" value={l.id} />
        <button className="botao-mini-perigo" title="Excluir lançamento">excluir</button>
      </form>
    </div>
  );

  return (
    <div className="space-y-6">
      <FormLancamento
        obraId={id}
        bmInicio={(obraBm?.bm_inicio as string | null) ?? null}
        apropriacoes={apropriacoes ?? []}
        grupos={grupos ?? []}
        fornecedores={(fornecedores ?? []).map((x) => x.nome)}
      />

      <LoteComprovantes obraId={id} apropriacoes={apropriacoes ?? []} grupos={grupos ?? []} />

      <section className="cartao">
        <h2>Lançamentos</h2>
        <form className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          <div className="col-span-2">
            <label className="rotulo" htmlFor="q">Descrição ou obs</label>
            <input id="q" name="q" defaultValue={f.q} className="campo" placeholder="ex.: PED86" />
          </div>
          <div>
            <label className="rotulo" htmlFor="de">Data de</label>
            <input id="de" name="de" type="date" defaultValue={f.de} className="campo" />
          </div>
          <div>
            <label className="rotulo" htmlFor="ate">Data até</label>
            <input id="ate" name="ate" type="date" defaultValue={f.ate} className="campo" />
          </div>
          <div>
            <label className="rotulo" htmlFor="bm">BM</label>
            <select id="bm" name="bm" defaultValue={f.bm} className="campo">
              <option value="">Todas</option>
              {(medicoes ?? []).map((m) => <option key={m.id} value={m.numero}>{bm(m.numero)}</option>)}
              <option value="sem">Sem BM</option>
            </select>
          </div>
          <div>
            <label className="rotulo" htmlFor="sit">Situação</label>
            <select id="sit" name="sit" defaultValue={f.sit} className="campo">
              <option value="">Todas</option>
              <option value="pago">Pago</option>
              <option value="a_pagar">A pagar</option>
            </select>
          </div>
          <div className="col-span-2">
            <label className="rotulo" htmlFor="forn">Fornecedor</label>
            <select id="forn" name="forn" defaultValue={f.forn} className="campo">
              <option value="">Todos</option>
              {(fornecedores ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              <option value="sem">Sem fornecedor</option>
            </select>
          </div>
          <div className="col-span-2">
            <label className="rotulo" htmlFor="etapa">Etapa</label>
            <select id="etapa" name="etapa" defaultValue={f.etapa} className="campo">
              <option value="">Todas</option>
              {(etapas ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              <option value="sem">Sem etapa</option>
            </select>
          </div>
          <div className="col-span-2">
            <label className="rotulo" htmlFor="aprop">Apropriação</label>
            <select id="aprop" name="aprop" defaultValue={f.aprop} className="campo">
              <option value="">Todas</option>
              {(apropriacoes ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
            </select>
          </div>
          <div>
            <label className="rotulo" htmlFor="grupo">Grupo</label>
            <select id="grupo" name="grupo" defaultValue={f.grupo} className="campo">
              <option value="">Todos</option>
              {(grupos ?? []).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              <option value="sem">Sem grupo</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-1">
            <div>
              <label className="rotulo" htmlFor="vmin">Valor de</label>
              <input id="vmin" name="vmin" inputMode="decimal" defaultValue={f.vmin} className="campo px-2" placeholder="0,00" />
            </div>
            <div>
              <label className="rotulo" htmlFor="vmax">até</label>
              <input id="vmax" name="vmax" inputMode="decimal" defaultValue={f.vmax} className="campo px-2" placeholder="0,00" />
            </div>
          </div>
          <div>
            <label className="rotulo" htmlFor="ordem">Ordenar</label>
            <select id="ordem" name="ordem" defaultValue={ordem} className="campo">
              <option value="">Mais recentes</option>
              <option value="maior">Maior valor</option>
              <option value="menor">Menor valor</option>
            </select>
          </div>
          <div className="col-span-2 flex flex-wrap items-end gap-2 sm:col-span-4 lg:col-span-6">
            <button className="botao">Filtrar</button>
            {filtrando && <Link href={`/obras/${id}/lancamentos`} className="botao-secundario">Limpar filtros</Link>}
            <p className="ml-auto text-right text-sm">
              {linhas.length} lançamento{linhas.length === 1 ? "" : "s"}{filtrando ? " filtrados" : ""} · <span className="font-semibold">{reais(total)}</span>
              {totalAPagar !== 0 && (
                <span className="block text-xs text-stone-500">
                  pago {reais(total - totalAPagar)} · a pagar {reais(totalAPagar)}
                </span>
              )}
            </p>
          </div>
        </form>
        {(etapaFiltro || grupoFiltro) && porApropriacao.length > 0 && (
          <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50/60 p-3 text-sm">
            <p className="mb-1.5 font-semibold">
              {[etapaFiltro && `Etapa ${etapaFiltro.nome}`, grupoFiltro && `Grupo ${grupoFiltro.nome}`].filter(Boolean).join(" · ")}: {reais(total)} por apropriação
            </p>
            <ul className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
              {porApropriacao.map(([nome, valor]) => (
                <li key={nome} className="flex justify-between gap-3 border-b border-amber-100">
                  <span className="break-words">{nome}</span>
                  <span className="tabular-nums">{reais(valor)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {/* No celular e tablet em pé: um cartão por lançamento. No computador e no papel, a tabela, que cabe na largura sem rolar para o lado. */}
        <ul className="divide-y divide-stone-200 border-y border-stone-200 md:hidden print:hidden">
          {linhas.map((l) => (
            <li key={l.id} className={`space-y-0.5 px-1 py-2 text-sm ${l.status === "a_pagar" ? "bg-amber-50" : ""}`}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs text-stone-500">{dataBr(l.data)}{l.medicoes ? ` · ${bm(l.medicoes.numero)}` : ""}{l.status === "a_pagar" ? " · a pagar" : ""}</span>
                <span className="font-semibold tabular-nums">{reais(l.valor)}</span>
              </div>
              <p className="font-medium">{l.descricao}</p>
              {l.fornecedores?.nome && <p className="text-stone-600">{l.fornecedores.nome}</p>}
              <p className="text-xs text-stone-500">{[l.apropriacoes?.nome, l.grupos?.nome].filter(Boolean).join(" · ")}</p>
              {l.obs && <p className="text-xs text-stone-500">{l.obs}</p>}
              <div className="pt-1">
                {acoes(l)}
              </div>
            </li>
          ))}
        </ul>
        <table className="tabela hidden table-fixed md:table print:table">
          <thead>
            <tr>
              <th className="w-[6.5rem]">Data</th>
              <th className="w-[7.5rem] text-right">Valor</th>
              <th>Fornecedor</th>
              <th>Descrição</th>
              <th>Apropriação</th>
              <th className="w-[11rem] print:hidden"></th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id} className={l.status === "a_pagar" ? "bg-amber-50" : ""}>
                <td className="whitespace-nowrap">
                  {dataBr(l.data)}
                  <span className="block text-xs text-stone-500">
                    {[bm(l.medicoes?.numero), l.status === "a_pagar" ? "a pagar" : ""].filter(Boolean).join(" · ")}
                  </span>
                </td>
                <td className="whitespace-nowrap text-right tabular-nums">{reais(l.valor)}</td>
                <td className="[overflow-wrap:anywhere]">{l.fornecedores?.nome}</td>
                <td className="[overflow-wrap:anywhere]">
                  {l.descricao}
                  {l.obs && <span className="block text-xs text-stone-500">{l.obs}</span>}
                </td>
                <td className="[overflow-wrap:anywhere]">
                  {l.apropriacoes?.nome}
                  {l.grupos?.nome && <span className="block text-xs text-stone-500">{l.grupos.nome}</span>}
                </td>
                <td className="print:hidden">{acoes(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
