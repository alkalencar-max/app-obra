import Link from "next/link";
import { dataBr, nomeSituacaoObra, porcento, reais } from "@/lib/formato";

export type LinhaObra = {
  id: string;
  nome: string;
  cliente: string | null;
  endereco: string | null;
  status: string;
  area: number;
  orcado: number;
  pago: number;
  aPagar: number;
  previsto: number;
  fisico: number | null;
  caixa: { disponivel: boolean; saldoApp: number };
  ultimo: { data: string; saldo: number } | null;
  divergencia: number | null;
  bate: boolean;
};

export function CartaoObra({ o }: { o: LinhaObra }) {
  const financeiro = o.orcado ? o.pago / o.orcado : null;
  const previstoPct = o.orcado ? o.previsto / o.orcado : null;
  const estourou = o.orcado > 0 && o.pago > o.orcado;
  const divergente = o.divergencia != null && !o.bate;
  const corSituacao =
    o.status === "concluida" ? "bg-stone-200 text-stone-700" : o.status === "pausada" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800";

  return (
    <Link href={`/obras/${o.id}`} className={`cartao block min-w-0 hover:border-amber-400 ${divergente ? "border-red-500 ring-1 ring-red-500" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 font-semibold leading-tight">{o.nome}</h3>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${corSituacao}`}>{nomeSituacaoObra(o.status)}</span>
      </div>
      <p className="truncate text-xs text-stone-500">{[o.cliente, o.endereco].filter(Boolean).join(" · ") || " "}</p>

      <dl className="mt-3 space-y-1 text-sm">
        <Linha nome="Custo total" valor={reais(o.pago)} forte />
        <Linha nome="Orçado" valor={reais(o.orcado)} />
        <Linha nome="Saldo do orçamento" valor={reais(o.orcado - o.pago)} cor={estourou ? "font-semibold text-red-600" : undefined} />
        <Linha nome="R$/m²" valor={o.area ? reais(o.pago / o.area) : "sem área"} />
        <Linha nome="A pagar" valor={reais(o.aPagar)} cor={o.aPagar > 0 ? "text-orange-700" : undefined} />
      </dl>

      <div className="mt-3 space-y-2">
        <Barra rotulo="Financeiro (pago ÷ orçado)" valor={financeiro} marca={previstoPct} />
        <Barra rotulo="Físico (medições de empreiteiro)" valor={o.fisico} azul />
        {previstoPct != null && previstoPct > 0 && <p className="text-[11px] text-stone-500">Previsto no cronograma até este mês: {porcento(previstoPct)} (traço na barra)</p>}
      </div>

      <div className="mt-3 border-t border-stone-100 pt-2 text-sm">
        <Linha nome="Saldo de caixa (app)" valor={o.caixa.disponivel ? reais(o.caixa.saldoApp) : "—"} />
        {divergente ? (
          <div className="mt-2 rounded-lg bg-red-600 px-3 py-1.5 text-white">
            <p className="text-[11px] font-semibold uppercase">Prova real não bate em {dataBr(o.ultimo!.data)}</p>
            <p className="text-lg font-bold tabular-nums">{reais(o.divergencia)}</p>
          </div>
        ) : (
          <Linha
            nome="Prova real"
            valor={o.ultimo ? `bate ✓ (${dataBr(o.ultimo.data)})` : "banco não informado"}
            cor={o.ultimo ? "text-emerald-700" : "text-stone-400"}
          />
        )}
      </div>
    </Link>
  );
}

function Linha({ nome, valor, forte, cor }: { nome: string; valor: string; forte?: boolean; cor?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-stone-600">{nome}</dt>
      <dd className={`text-right tabular-nums ${forte ? "font-semibold" : ""} ${cor ?? ""}`}>{valor}</dd>
    </div>
  );
}

function Barra({ rotulo, valor, marca, azul }: { rotulo: string; valor: number | null; marca?: number | null; azul?: boolean }) {
  const estouro = valor != null && valor > 1;
  return (
    <div>
      <div className="flex justify-between text-[11px] text-stone-500">
        <span>{rotulo}</span>
        <span className={`tabular-nums ${estouro ? "font-semibold text-red-600" : ""}`}>{valor == null ? "—" : porcento(valor)}</span>
      </div>
      <div className="relative mt-0.5 h-2 rounded bg-stone-100">
        {valor != null && (
          <div
            className={`h-2 rounded ${estouro ? "bg-red-500" : azul ? "bg-[#12283f]" : "bg-amber-500"}`}
            style={{ width: `${Math.min(valor, 1) * 100}%` }}
          />
        )}
        {marca != null && marca > 0 && (
          <div className="absolute -top-0.5 h-3 w-0.5 bg-stone-800" style={{ left: `calc(${Math.min(marca, 1) * 100}% - 1px)` }} />
        )}
      </div>
    </div>
  );
}

export function Kpi({ rotulo, valor, forte, tom, cor, extra }: { rotulo: string; valor: string; forte?: boolean; tom?: string; cor?: string; extra?: string }) {
  return (
    <div className={`kpi ${forte ? "kpi-forte" : tom ?? ""}`}>
      <p>{rotulo}</p>
      <p className={forte ? "" : cor}>{valor}</p>
      {extra && <p className="text-xs text-red-600">{extra}</p>}
    </div>
  );
}
