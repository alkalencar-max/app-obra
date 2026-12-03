import { CampoLogo } from "@/components/campo-logo";
import { exigirEmpresa } from "@/lib/sessao";
import { salvarEmpresa, salvarFornecedor, salvarGrupo } from "./acoes";

type Fornecedor = {
  id: string;
  nome: string;
  categoria: string | null;
  cnpj: string | null;
  contato: string | null;
  telefone: string | null;
  chave_pix: string | null;
};

const CAMPOS: { nome: keyof Omit<Fornecedor, "id">; rotulo: string }[] = [
  { nome: "nome", rotulo: "Nome" },
  { nome: "categoria", rotulo: "Categoria" },
  { nome: "cnpj", rotulo: "CNPJ / CPF" },
  { nome: "contato", rotulo: "Contato" },
  { nome: "telefone", rotulo: "Telefone" },
  { nome: "chave_pix", rotulo: "Chave PIX" },
];
const linhaFornecedor = "grid grid-cols-2 items-center gap-1 px-2 py-1 md:grid-cols-[1.6fr_1fr_1fr_1fr_1fr_1.2fr_4rem]";
const discreto = "w-full rounded border border-transparent px-1 py-0.5 hover:border-stone-200 focus:border-amber-500";

// Cadastros que valem para todas as obras: empresa, fornecedores e grupos de custo.
export default async function Cadastros() {
  const { supabase, empresaId, admin } = await exigirEmpresa();
  const [{ data: empresa }, { data: logoEmpresa }, { data: assinatura }, { data: fornecedores }, { data: grupos }] = await Promise.all([
    supabase.from("empresas").select("nome, cnpj").eq("id", empresaId).single(),
    // Separado: se a coluna da logo ainda não existir no banco, o resto da tela continua funcionando.
    supabase.from("empresas").select("logo").eq("id", empresaId).maybeSingle(),
    // Também separado: assinatura dos impressos (colunas novas).
    supabase.from("empresas").select("assinatura, assinatura_nome").eq("id", empresaId).maybeSingle(),
    supabase.from("fornecedores").select("id, nome, categoria, cnpj, contato, telefone, chave_pix").order("nome"),
    supabase.from("grupos").select("id, nome, ordem").order("ordem").order("nome"),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="titulo-pagina">Cadastros</h1>

      {admin && <form action={salvarEmpresa} className="cartao grid gap-3 sm:grid-cols-3">
        <h2 className="sm:col-span-3">Empresa</h2>
        <div>
          <label className="rotulo" htmlFor="empresa-nome">Nome</label>
          <input className="campo" id="empresa-nome" name="nome" defaultValue={empresa?.nome ?? ""} required />
        </div>
        <div>
          <label className="rotulo" htmlFor="empresa-cnpj">CNPJ</label>
          <input className="campo" id="empresa-cnpj" name="cnpj" defaultValue={empresa?.cnpj ?? ""} />
        </div>
        <div className="sm:col-span-3">
          <CampoLogo nome="logo" rotulo="Logo da empresa (sai à esquerda no topo dos relatórios, boletins e orçamentos)" atual={(logoEmpresa?.logo as string | null) ?? null} />
        </div>
        <div className="sm:col-span-3 grid gap-3 border-t border-stone-200 pt-3 sm:grid-cols-3">
          <h3 className="sm:col-span-3 text-sm font-semibold">Assinatura dos impressos (pedidos e mapas de cotação aprovados, boletins de medição)</h3>
          <div className="sm:col-span-2">
            <CampoLogo nome="assinatura" vazio="sem assinatura" rotulo="Imagem da assinatura (foto da assinatura em papel branco ou PNG sem fundo)" atual={(assinatura?.assinatura as string | null) ?? null} />
          </div>
          <div>
            <label className="rotulo" htmlFor="assinatura-nome">Nome embaixo da linha</label>
            <input className="campo" id="assinatura-nome" name="assinatura_nome" defaultValue={(assinatura?.assinatura_nome as string | null) ?? "Eng. Alencar Martins"} />
          </div>
        </div>
        <div className="flex items-end">
          <button className="botao">Salvar empresa</button>
        </div>
      </form>}

      <section className="cartao">
        <h2>Fornecedores</h2>
        <p className="mb-2 text-xs text-stone-500">
          Valem para todas as obras: lançamentos, cotações e pedidos usam este cadastro. Altere o que precisar e clique em salvar na linha.
        </p>
        <div className="text-sm">
          <div className={`${linhaFornecedor} hidden border-b border-stone-200 text-xs font-semibold uppercase tracking-wide text-stone-500 md:grid`}>
            {CAMPOS.map((c) => <span key={c.nome}>{c.rotulo}</span>)}
            <span />
          </div>
          {((fornecedores ?? []) as Fornecedor[]).map((f) => (
            <form key={f.id} action={salvarFornecedor} className={`${linhaFornecedor} border-b border-stone-100`}>
              <input type="hidden" name="id" value={f.id} />
              {CAMPOS.map((c) => (
                <input
                  key={c.nome}
                  name={c.nome}
                  defaultValue={f[c.nome] ?? ""}
                  placeholder={c.rotulo}
                  aria-label={c.rotulo}
                  required={c.nome === "nome"}
                  className={`${discreto} ${c.nome === "nome" ? "col-span-2 font-medium md:col-span-1" : ""}`}
                />
              ))}
              <button className="justify-self-end text-xs text-amber-700 underline">salvar</button>
            </form>
          ))}
          <form action={salvarFornecedor} className={`${linhaFornecedor} mt-2 rounded bg-stone-50`}>
            {CAMPOS.map((c) => (
              <input
                key={c.nome}
                name={c.nome}
                placeholder={c.nome === "nome" ? "Novo fornecedor" : c.rotulo}
                aria-label={c.rotulo}
                required={c.nome === "nome"}
                className={`campo !py-1 ${c.nome === "nome" ? "col-span-2 md:col-span-1" : ""}`}
              />
            ))}
            <button className="botao !px-2 !py-1 text-xs">incluir</button>
          </form>
        </div>
      </section>

      {admin && <section className="cartao max-w-xl">
        <h2>Grupos de custo</h2>
        <p className="mb-2 text-xs text-stone-500">O &quot;Grupo&quot; que você escolhe no lançamento e na cotação. A ordem define a sequência no dashboard.</p>
        <div className="text-sm">
          {(grupos ?? []).map((g) => (
            <form key={g.id} action={salvarGrupo} className="flex items-center gap-2 border-b border-stone-100 py-1">
              <input type="hidden" name="id" value={g.id} />
              <input name="ordem" defaultValue={g.ordem} inputMode="numeric" aria-label="Ordem" className={`${discreto} !w-12 text-right`} />
              <input name="nome" defaultValue={g.nome} aria-label="Nome do grupo" required className={discreto} />
              <button className="text-xs text-amber-700 underline">salvar</button>
            </form>
          ))}
          <form action={salvarGrupo} className="mt-2 flex gap-2">
            <input name="nome" required placeholder="Novo grupo" className="campo !py-1" />
            <button className="botao-secundario !py-1">Adicionar</button>
          </form>
        </div>
      </section>}
    </div>
  );
}
