import { reais } from "@/lib/formato";
import type { DadosAssinatura } from "@/lib/logos";

// Quem assina os impressos quando nada foi cadastrado em Cadastros > Empresa.
export const ASSINATURA = "Eng. Alencar Martins";

// Linha de assinatura dos impressos: imagem da assinatura (se cadastrada) sobre a linha e o nome embaixo.
// Sem a aprovação do administrador, sai sem assinatura e sem nome.
export function Assinatura({ aprovado = true, assinatura, className = "flex" }: { aprovado?: boolean; assinatura?: DadosAssinatura; className?: string }) {
  const img = aprovado ? assinatura?.img : null;
  return (
    <div className={`${className} justify-center text-center text-sm ${img ? "pt-2" : "pt-14"}`}>
      <div className="w-72">
        {img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="Assinatura" className="mx-auto -mb-2 h-16 max-w-full object-contain" />
        )}
        <div className="border-t border-stone-500 pt-1">
          {aprovado ? assinatura?.nome || ASSINATURA : <span className="font-semibold uppercase tracking-wide text-red-700">Aguardando aprovação</span>}
        </div>
      </div>
    </div>
  );
}

export type DadosFolhaPedido = {
  empresa: string;
  numero: number;
  titulo: string;
  data: string;
  obra: string;
  etapa: string | null;
  tipo: string | null;
  endereco: string | null;
  fornecedor: { nome: string; cnpj: string | null; telefone: string | null; chave_pix: string | null } | null;
  linhas: { id: string; descricao: string; quantidade: number; unidade: string | null; unit: number; total: number }[];
  soma: number;
  frete: number;
  descontoInicial: number;
  subtotal: number;
  desconto: number;
  total: number;
  condicao: string | null;
  prazo: string | null;
  obs: string | null;
  aprovado: boolean;
  assinatura?: DadosAssinatura;
};

// Pedido de compra no mesmo padrão do mapa de cotações e do boletim de medição:
// faixa escura de título, dados em duas colunas, tabela com bordas e totais em cinza.
export function FolhaPedido({ d }: { d: DadosFolhaPedido }) {
  const f = d.fornecedor;
  const linha = (rotulo: string, valor: string, classe = "") => (
    <tr className={classe}>
      <td colSpan={4}>{rotulo}</td>
      <td className="text-right tabular-nums">{valor}</td>
    </tr>
  );
  return (
    <article className="cartao space-y-3 print:shadow-none">
      <div className="cartao-cab flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">Pedido de compra · PED{d.numero} - {d.titulo}</h2>
        <span className="text-sm">{d.data}</span>
      </div>
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
        <div><dt className="inline text-stone-500">Empresa: </dt><dd className="inline font-medium">{d.empresa}</dd></div>
        <div><dt className="inline text-stone-500">Obra: </dt><dd className="inline font-medium">{d.obra}</dd></div>
        <div><dt className="inline text-stone-500">Etapa: </dt><dd className="inline font-medium">{d.etapa ?? "—"}</dd></div>
        <div><dt className="inline text-stone-500">Tipo: </dt><dd className="inline font-medium">{d.tipo ?? "—"}</dd></div>
        <div><dt className="inline text-stone-500">Fornecedor: </dt><dd className="inline font-medium">{f?.nome}{f?.cnpj ? ` · CNPJ ${f.cnpj}` : ""}</dd></div>
        <div><dt className="inline text-stone-500">Endereço de entrega: </dt><dd className="inline font-medium">{d.endereco ?? "—"}</dd></div>
        {f?.telefone && <div><dt className="inline text-stone-500">Telefone: </dt><dd className="inline font-medium">{f.telefone}</dd></div>}
      </dl>

      <div className="overflow-x-auto print:overflow-visible">
      <table className="tabela">
        <thead>
          <tr>
            <th>Descrição</th>
            <th className="text-right">Qtde</th>
            <th>Un</th>
            <th className="text-right">R$ unit</th>
            <th className="text-right">R$ total</th>
          </tr>
        </thead>
        <tbody>
          {d.linhas.map((l) => (
            <tr key={l.id}>
              <td>{l.descricao}</td>
              <td className="text-right tabular-nums">{l.quantidade.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</td>
              <td>{l.unidade}</td>
              <td className="text-right tabular-nums">{reais(l.unit)}</td>
              <td className="text-right tabular-nums">{reais(l.total)}</td>
            </tr>
          ))}
          {linha("Soma", reais(d.soma), "font-semibold")}
          {d.frete > 0 && linha("Adicional de frete", reais(d.frete))}
          {d.descontoInicial > 0 && linha("Desconto inicial", `- ${reais(d.descontoInicial)}`)}
          {d.desconto > 0 && linha("Subtotal (valor normal)", reais(d.subtotal), "!bg-stone-200 font-bold text-stone-900")}
          {d.desconto > 0 && linha("Desconto à vista ou PIX", `- ${reais(d.desconto)}`)}
          {linha("Total do pedido", reais(d.total), "!bg-stone-300 text-base font-bold text-stone-900")}
        </tbody>
      </table>
      </div>

      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 print:grid-cols-2">
        <div><dt className="inline text-stone-500">Condição de pagamento: </dt><dd className="inline font-medium">{d.condicao ?? "—"}</dd></div>
        <div><dt className="inline text-stone-500">Prazo de entrega: </dt><dd className="inline font-medium">{d.prazo ?? "—"}</dd></div>
        <div><dt className="inline text-stone-500">Chave PIX: </dt><dd className="inline font-medium">{f?.chave_pix ?? "—"}</dd></div>
        {d.obs && <div><dt className="inline text-stone-500">Obs.: </dt><dd className="inline font-medium">{d.obs}</dd></div>}
      </dl>

      <Assinatura aprovado={d.aprovado} assinatura={d.assinatura} />
    </article>
  );
}
