import { headers } from "next/headers";
import { AREAS, exigirAdmin } from "@/lib/sessao";
import { cancelarConvite, removerUsuario, salvarPermissoes } from "./acoes";
import { FormConvite } from "./form-convite";

type Membro = { user_id: string; papel: string; email?: string | null; permissoes?: string[] | null };
type Convite = { email: string; permissoes: string[]; created_at: string };

const nomeArea = (id: string) => AREAS.find((a) => a.id === id)?.nome ?? id;

// Usuários da empresa: o administrador (master) convida colaboradores e escolhe o que cada um pode alterar.
export default async function Usuarios() {
  const { supabase, empresaId, userId } = await exigirAdmin();
  const [{ data: membros }, { data: convites, error: erroConvites }] = await Promise.all([
    supabase.from("membros").select("*").eq("empresa_id", empresaId).order("created_at"),
    supabase.from("convites").select("email, permissoes, created_at").eq("empresa_id", empresaId).order("created_at"),
  ]);
  const origem = (await headers()).get("host") ?? "";
  const lista = (membros ?? []) as Membro[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="titulo-pagina">Usuários</h1>
        <p className="text-sm text-stone-600">
          Você é o administrador: pode tudo e aprova as cotações e pedidos feitos pelos colaboradores. Todo usuário vê as obras da empresa; só altera o que você liberar.
        </p>
      </div>

      {erroConvites && (
        <p className="cartao text-sm text-red-700">O banco ainda não tem usuários e aprovação. Rode o SQL novo no Supabase (SQL Editor) e recarregue esta página.</p>
      )}

      <section className="cartao overflow-x-auto">
        <h2 className="mb-2 font-semibold">Quem usa o app</h2>
        <table className="tabela tabela-cartoes">
          <thead>
            <tr><th>E-mail</th><th>Papel</th><th>Pode alterar</th><th></th></tr>
          </thead>
          <tbody>
            {lista.map((m) => (
              <tr key={m.user_id}>
                <td>{m.email ?? "—"}{m.user_id === userId ? " (você)" : ""}</td>
                <td data-label="Papel">{m.papel === "admin" ? "Administrador" : "Colaborador"}</td>
                <td data-label="Pode alterar">
                  {m.papel === "admin" ? (
                    <span className="text-xs text-stone-500">tudo</span>
                  ) : (
                    <form action={salvarPermissoes.bind(null, m.user_id)} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {AREAS.map((a) => (
                        <label key={a.id} className="flex items-center gap-1 text-xs">
                          <input type="checkbox" name="permissoes" value={a.id} defaultChecked={(m.permissoes ?? []).includes(a.id)} />
                          {a.nome}
                        </label>
                      ))}
                      <button className="text-xs text-amber-700 underline">salvar</button>
                    </form>
                  )}
                </td>
                <td data-label="" className="text-right">
                  {m.user_id !== userId && (
                    <form action={removerUsuario.bind(null, m.user_id)}>
                      <button className="text-xs text-stone-400 hover:text-red-600">remover</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {(convites ?? []).length > 0 && (
        <section className="cartao overflow-x-auto">
          <h2 className="mb-2 font-semibold">Convites esperando a pessoa criar a conta</h2>
          <table className="tabela">
            <thead>
              <tr><th>E-mail</th><th>Vai poder alterar</th><th></th></tr>
            </thead>
            <tbody>
              {(convites as Convite[]).map((c) => (
                <tr key={c.email}>
                  <td>{c.email}</td>
                  <td className="text-xs">{c.permissoes.map(nomeArea).join(", ")}</td>
                  <td className="text-right">
                    <form action={cancelarConvite.bind(null, c.email)}>
                      <button className="text-xs text-stone-400 hover:text-red-600">cancelar</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="cartao space-y-3">
        <h2 className="font-semibold">Adicionar colaborador</h2>
        <FormConvite areas={AREAS.map((a) => ({ ...a }))} />
        <div className="rounded-md bg-stone-50 p-3 text-sm text-stone-700">
          <p className="font-semibold">Depois de convidar, mande para o colaborador:</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5">
            <li>Abrir <strong>{origem || "o site do app"}</strong> e tocar em <strong>Primeiro acesso? Criar conta</strong>.</li>
            <li>Usar exatamente o e-mail que você cadastrou aqui e criar uma senha.</li>
            <li>Confirmar pelo link que chega no e-mail e entrar. Ele já cai na sua empresa, com as permissões que você marcou.</li>
          </ol>
        </div>
      </section>
    </div>
  );
}
