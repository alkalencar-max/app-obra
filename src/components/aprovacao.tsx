import { aprovar, estornarAprovacao, type TabelaAprovacao } from "@/app/(app)/aprovacoes/acoes";

// Faixa na tela da cotação, do pedido e do boletim de medição: aprovado (sai assinado) ou aguardando a aprovação do administrador.
export function FaixaAprovacao({
  tabela,
  id,
  obraId,
  aprovadoEm,
  admin,
}: {
  tabela: TabelaAprovacao;
  id: string;
  obraId: string;
  aprovadoEm: string | null | undefined;
  admin: boolean;
}) {
  const nome = tabela === "cotacoes" ? "Mapa de cotações" : tabela === "pedidos" ? "Pedido de compra" : "Boletim de medição";
  // undefined: banco ainda sem as colunas de aprovação, tudo continua saindo assinado como antes.
  if (aprovadoEm === undefined) return null;
  if (aprovadoEm) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-xs text-emerald-700 print:hidden">
        <span>✓ {nome} aprovado em {new Date(aprovadoEm).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. O PDF sai com a assinatura.</span>
        {admin && (
          <form action={estornarAprovacao.bind(null, tabela, id, obraId)}>
            <button className="botao-secundario !px-2 !py-1 text-xs" title="Volta para aguardando aprovação; o PDF sai sem assinatura">Estornar aprovação</button>
          </form>
        )}
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 print:hidden">
      <span className="mr-auto">
        <strong>Aguardando aprovação.</strong> {nome} feito por colaborador: o PDF sai sem assinatura até o administrador aprovar.
      </span>
      {admin && (
        <form action={aprovar.bind(null, tabela, id, obraId)}>
          <button className="botao">Aprovar e assinar</button>
        </form>
      )}
    </div>
  );
}
