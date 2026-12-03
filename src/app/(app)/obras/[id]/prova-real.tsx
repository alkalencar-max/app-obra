import Link from "next/link";
import type { Caixa } from "@/lib/caixa";
import { dataBr, reais } from "@/lib/formato";

// Bloco "Prova real": saldo do app x último saldo do banco informado, e o custo da obra sem as transferências.
export function ProvaReal({
  obraId,
  caixa,
  custoTotal,
  area,
  linkPrint,
  comLink = true,
}: {
  obraId: string;
  caixa: Caixa;
  custoTotal: number;
  area: number;
  linkPrint: string | null;
  comLink?: boolean;
}) {
  const ultimo = caixa.saldos[0];
  const appNaData = ultimo ? caixa.saldoAppAte(ultimo.data) : null;
  const divergencia = ultimo && appNaData != null ? Math.round((ultimo.saldo - appNaData) * 100) / 100 : null;
  const bate = divergencia != null && Math.abs(divergencia) < 0.01;

  return (
    <section className="cartao print:hidden">
      <div className="cartao-cab">
        <h2>Prova real do caixa</h2>
        {comLink && (
          <Link href={`/obras/${obraId}/caixa`} className="botao-mini">
            Caixa e saldo do banco
          </Link>
        )}
      </div>
      {!caixa.disponivel ? (
        <p className="text-sm text-stone-600">A prova real do caixa ainda está sendo instalada no banco de dados.</p>
      ) : (
        <>
          <dl className="grid grid-cols-1 gap-x-6 text-sm sm:grid-cols-2">
            <Linha nome="Atualizado em" valor={ultimo ? dataBr(ultimo.data) : "saldo do banco ainda não informado"} />
            <Linha nome="Acumulado anterior (correção)" valor={caixa.acumuladoDefinido ? reais(caixa.acumulado) : "não definido"} />
            <Linha nome="Saldo do app (automático, hoje)" valor={reais(caixa.saldoApp)} forte />
            {ultimo && appNaData != null && ultimo.data < hojeIso() && <Linha nome={`Saldo do app em ${dataBr(ultimo.data)}`} valor={reais(appNaData)} />}
            <Linha
              nome="Saldo do banco informado"
              valor={
                ultimo ? (
                  <span>
                    {reais(ultimo.saldo)}
                    {linkPrint && (
                      <a href={linkPrint} target="_blank" rel="noreferrer" className="botao-mini-neutro ml-2">
                        📎 print
                      </a>
                    )}
                  </span>
                ) : (
                  "—"
                )
              }
              forte
            />
            <Linha nome="Custo total da obra" valor={reais(custoTotal)} />
            <Linha nome="R$/m² (sem transferências)" valor={area ? reais(custoTotal / area) : "informe a área"} />
          </dl>
          {divergencia != null && (
            <div className={`mt-3 rounded-lg px-3 py-2 ${bate ? "bg-emerald-50 text-emerald-800" : "bg-red-600 text-white"}`}>
              <p className="text-xs font-semibold uppercase">Divergência entre saldos (banco − app) em {dataBr(ultimo!.data)}</p>
              <p className="text-2xl font-bold tabular-nums">
                {reais(divergencia)} {bate ? "✓" : ""}
              </p>
              {!bate && (
                <p className="text-xs">
                  {divergencia > 0
                    ? "O banco tem mais dinheiro que o app: falta lançar alguma entrada (transferência recebida) ou há despesa lançada a mais."
                    : "O banco tem menos dinheiro que o app: falta lançar alguma despesa ou transferência de saída."}
                </p>
              )}
            </div>
          )}
          {ultimo && (
            <p className="mt-2 text-xs text-stone-500">
              Informado por {ultimo.informado_email ?? "—"} em {new Date(ultimo.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}.
              Transferências somam {reais(caixa.transferencias)} e não entram no custo.
            </p>
          )}
        </>
      )}
    </section>
  );
}

const hojeIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

function Linha({ nome, valor, forte }: { nome: string; valor: React.ReactNode; forte?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-stone-100 py-1.5">
      <dt className="text-stone-600">{nome}</dt>
      <dd className={`text-right tabular-nums ${forte ? "font-semibold" : ""}`}>{valor}</dd>
    </div>
  );
}
