import Link from "next/link";
import { sair } from "@/app/login/acoes";
import { exigirEmpresa } from "@/lib/sessao";

export default async function LayoutApp({ children }: LayoutProps<"/">) {
  const { supabase, empresaNome, email, admin } = await exigirEmpresa();
  // Quantas cotações e pedidos esperam a aprovação do administrador (0 se o banco ainda não tiver a aprovação).
  let pendentes = 0;
  if (admin) {
    const [c, p] = await Promise.all([
      supabase.from("cotacoes").select("id", { count: "exact", head: true }).is("aprovado_em", null).neq("status", "cancelada"),
      supabase.from("pedidos").select("id", { count: "exact", head: true }).is("aprovado_em", null).neq("status", "cancelado"),
    ]);
    pendentes = (c.error ? 0 : c.count ?? 0) + (p.error ? 0 : p.count ?? 0);
  }
  return (
    <div className="min-h-screen">
      <header className="print:hidden border-b-4 border-amber-500 bg-stone-900 pt-[env(safe-area-inset-top)] text-stone-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 py-3 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]">
          <Link href="/" className="font-bold text-amber-400">
            App Obra
          </Link>
          <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link href="/" className="hover:text-amber-300">Obras</Link>
            <Link href="/painel" className="hover:text-amber-300">Painel geral</Link>
            <Link href="/cadastros" className="hover:text-amber-300">Cadastros</Link>
            {admin && <Link href="/importar" className="hover:text-amber-300">Importar planilha</Link>}
            {admin && <Link href="/usuarios" className="hover:text-amber-300">Usuários</Link>}
            {admin && (
              <Link href="/aprovacoes" className="hover:text-amber-300">
                Aprovações{pendentes > 0 && <span className="ml-1 rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">{pendentes}</span>}
              </Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-3 text-xs text-stone-400">
            <span className="hidden sm:inline">{empresaNome} · {email}{admin ? "" : " · colaborador"}</span>
            <form action={sair}>
              <button className="rounded border border-stone-600 px-2 py-1 hover:bg-stone-800">Sair</button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-3 py-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-4 sm:py-6 print:max-w-none print:p-0">{children}</main>
    </div>
  );
}
