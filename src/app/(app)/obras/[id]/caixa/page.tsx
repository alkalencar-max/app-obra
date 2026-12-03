import { carregarCaixa, nomeTipoTransferencia } from "@/lib/caixa";
import { bm, dataBr, reais } from "@/lib/formato";
import { exigirEmpresa } from "@/lib/sessao";
import { ProvaReal } from "../prova-real";
import { excluirSaldoBanco, excluirTransferencia } from "./acoes";
import { FormAcumulado, FormSaldoBanco, FormTransferencia } from "./formularios";

type Transferencia = { id: string; data: string; valor: number; tipo: string; conta: string | null; descricao: string; obs: string | null };

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

export default async function Caixa({ params }: PageProps<"/obras/[id]/caixa">) {
  const { id } = await params;
  const { supabase, admin, pode } = await exigirEmpresa();

  const [caixa, { data: obra }, { data: etapas }, { data: transf }, { data: medicoes }, { data: historico }, { data: membros }] = await Promise.all([
    carregarCaixa(supabase, id),
    supabase.from("obras").select("area_m2").eq("id", id).single(),
    supabase.from("v_etapa_resumo").select("pago").eq("obra_id", id),
    supabase.from("transferencias").select("id, data, valor, tipo, conta, descricao, obs").eq("obra_id", id).order("data", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("medicoes").select("numero").eq("obra_id", id).order("numero"),
    supabase.from("obra_acumulado_historico").select("valor_antigo, valor_novo, alterado_por, alterado_em").eq("obra_id", id).order("alterado_em", { ascending: false }),
    supabase.from("membros").select("user_id, email"),
  ]);
  const custoTotal = (etapas ?? []).reduce((s, e) => s + Number(e.pago), 0);
  const area = Number(obra?.area_m2 ?? 0);
  const transferencias = (transf ?? []) as Transferencia[];
  const emailDe = (uid: string | null) => (membros ?? []).find((m) => m.user_id === uid)?.email ?? "—";

  const caminhos = caixa.saldos.map((s) => s.print_path).filter((c): c is string => !!c);
  const { data: assinados } = caminhos.length ? await supabase.storage.from("comprovantes").createSignedUrls(caminhos, 3600) : { data: [] };
  const link = new Map((assinados ?? []).flatMap((a) => (a.path && a.signedUrl ? [[a.path, a.signedUrl] as const] : [])));
  const linkDe = (p: string | null) => (p ? link.get(p) ?? null : null);

  if (!caixa.disponivel) {
    return <ProvaReal obraId={id} caixa={caixa} custoTotal={custoTotal} area={area} linkPrint={null} comLink={false} />;
  }

  return (
    <div className="space-y-6">
      <ProvaReal obraId={id} caixa={caixa} custoTotal={custoTotal} area={area} linkPrint={linkDe(caixa.saldos[0]?.print_path ?? null)} comLink={false} />

      <FormSaldoBanco obraId={id} medicaoPadrao={medicoes?.at(-1)?.numero ?? null} />

      <section className="cartao">
        <h2>Saldos do banco informados</h2>
        {caixa.saldos.length === 0 ? (
          <p className="text-sm text-stone-600">Nenhum saldo informado ainda.</p>
        ) : (
          <ul className="divide-y divide-stone-200">
            {caixa.saldos.map((s) => {
              const app = caixa.saldoAppAte(s.data);
              const div = Math.round((s.saldo - app) * 100) / 100;
              const bate = Math.abs(div) < 0.01;
              const print = linkDe(s.print_path);
              return (
                <li key={s.id} className="space-y-1 py-2 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold">
                      {dataBr(s.data)}
                      {s.medicoes ? ` · ${bm(s.medicoes.numero)}` : ""}
                    </span>
                    <span className={`rounded px-2 py-0.5 font-semibold tabular-nums ${bate ? "bg-emerald-50 text-emerald-800" : "bg-red-600 text-white"}`}>
                      {bate ? "bateu ✓" : `divergência ${reais(div)}`}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 text-stone-700">
                    <span>Banco: <strong className="tabular-nums">{reais(s.saldo)}</strong></span>
                    <span>App: <strong className="tabular-nums">{reais(app)}</strong></span>
                  </div>
                  {s.obs && <p className="text-xs text-stone-500">{s.obs}</p>}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                    <span>por {s.informado_email ?? "—"} em {quando(s.created_at)}</span>
                    {print && <a href={print} target="_blank" rel="noreferrer" className="botao-mini-neutro">📎 print</a>}
                    {admin && (
                      <form action={excluirSaldoBanco.bind(null, id)} className="inline">
                        <input type="hidden" name="id" value={s.id} />
                        <button className="botao-mini-perigo">excluir</button>
                      </form>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {pode("lancamentos") && <FormTransferencia obraId={id} />}

      <section className="cartao">
        <h2>Transferências (fora do custo da obra)</h2>
        <p className="mb-2 text-sm">
          {transferencias.length} transferência{transferencias.length === 1 ? "" : "s"} · saldo <span className="font-semibold tabular-nums">{reais(caixa.transferencias)}</span>
        </p>
        <ul className="divide-y divide-stone-200 border-y border-stone-200">
          {transferencias.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="text-xs text-stone-500">{dataBr(t.data)} · {nomeTipoTransferencia(t.tipo)}{t.conta ? ` · ${t.conta}` : ""}</p>
                <p className="font-medium [overflow-wrap:anywhere]">{t.descricao}</p>
                {t.obs && <p className="text-xs text-stone-500">{t.obs}</p>}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className={`font-semibold tabular-nums ${Number(t.valor) < 0 ? "text-red-600" : "text-emerald-700"}`}>
                  {Number(t.valor) > 0 ? "+" : ""}{reais(t.valor)}
                </span>
                {pode("lancamentos") && (
                  <form action={excluirTransferencia.bind(null, id)}>
                    <input type="hidden" name="id" value={t.id} />
                    <button className="botao-mini-perigo">excluir</button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="cartao space-y-3">
        <h2>Acumulado anterior (valor de correção)</h2>
        <p className="text-sm text-stone-600">
          Saldo de partida que acerta o caixa do app com o banco. Só o administrador altera; depois de definido, a prova real segue sozinha pelos lançamentos e transferências.
        </p>
        <p className="text-lg font-semibold tabular-nums">
          {caixa.acumuladoDefinido ? `🔒 ${reais(caixa.acumulado)}` : "Ainda não definido"}
          {caixa.acumuladoEm && <span className="ml-2 text-xs font-normal text-stone-500">desde {quando(caixa.acumuladoEm)}</span>}
        </p>
        {admin &&
          (caixa.acumuladoDefinido ? (
            <details>
              <summary className="botao-mini-perigo inline-block cursor-pointer list-none">Alterar valor travado</summary>
              <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-3">
                <FormAcumulado obraId={id} atual={caixa.acumulado} definido />
              </div>
            </details>
          ) : (
            <FormAcumulado obraId={id} atual={0} definido={false} />
          ))}
        {(historico ?? []).length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-stone-600">Histórico de alterações</summary>
            <ul className="mt-1 space-y-1 text-xs text-stone-600">
              {(historico ?? []).map((h, i) => (
                <li key={i}>
                  {quando(h.alterado_em)} · {emailDe(h.alterado_por)}: {h.valor_antigo == null ? "—" : reais(h.valor_antigo)} → {reais(h.valor_novo)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </div>
  );
}
