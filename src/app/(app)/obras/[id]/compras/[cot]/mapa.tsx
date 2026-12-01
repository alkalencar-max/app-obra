"use client";

import { useActionState, useMemo, useState } from "react";
import { reais } from "@/lib/formato";
import { dividirParcelas, valorBr } from "@/lib/campos";
import { gerarPedido, salvarMapa, type Estado } from "../acoes";

export type ItemMapa = { id: string; descricao: string; quantidade: number; unidade: string | null };
export type PropostaMapa = {
  id: string;
  fornecedor: string;
  frete: number;
  descontoInicial: number;
  desconto: number;
  condicao: string | null;
  prazo: string | null;
  obs: string | null;
  precos: Record<string, number>;
};

const num = (s: string) => {
  const v = valorBr(s);
  return s.trim() && Number.isFinite(v) ? v : null;
};
const br = (v: number | null | undefined) => (v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false }));

// Mapa de cotações: uma coluna por fornecedor, totais ao vivo e o menor total destacado.
export type CabecalhoMapa = { empresa: string; data: string; obra: string; titulo: string };

export function Mapa({ obraId, cotacaoId, cabecalho, itens, propostas, editavel, escolhida = null }: { obraId: string; cotacaoId: string; cabecalho: CabecalhoMapa; itens: ItemMapa[]; propostas: PropostaMapa[]; editavel: boolean; escolhida?: string | null }) {
  const [estado, acao, salvando] = useActionState<Estado, FormData>(salvarMapa.bind(null, obraId, cotacaoId), {});
  const [valores, setValores] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const p of propostas) {
      for (const i of itens) v[`preco_${p.id}_${i.id}`] = br(p.precos[i.id]);
      v[`frete_${p.id}`] = p.frete ? br(p.frete) : "";
      v[`descini_${p.id}`] = p.descontoInicial ? br(p.descontoInicial) : "";
      v[`desconto_${p.id}`] = p.desconto ? br(p.desconto) : "";
    }
    return v;
  });
  const [alterado, setAlterado] = useState(false);
  const muda = (k: string, v: string) => {
    setValores((o) => ({ ...o, [k]: v }));
    setAlterado(true);
  };

  const totais = useMemo(
    () =>
      propostas.map((p) => {
        let soma = 0, cotados = 0;
        for (const i of itens) {
          const u = num(valores[`preco_${p.id}_${i.id}`] ?? "");
          if (u != null) { soma += Math.round(u * i.quantidade * 100) / 100; cotados++; }
        }
        const frete = num(valores[`frete_${p.id}`] ?? "") ?? 0;
        const descontoInicial = num(valores[`descini_${p.id}`] ?? "") ?? 0;
        const desconto = num(valores[`desconto_${p.id}`] ?? "") ?? 0;
        const subtotal = soma + frete - descontoInicial;
        return { soma, subtotal, total: subtotal - desconto, completo: cotados === itens.length };
      }),
    [propostas, itens, valores],
  );
  const completos = totais.filter((t) => t.completo && t.soma > 0).map((t) => t.total);
  const menor = completos.length ? Math.min(...completos) : null;

  // Destaque: o fornecedor escolhido no pedido; sem pedido, o menor total à vista.
  const vence = (n: number) => (escolhida ? propostas[n].id === escolhida : menor != null && totais[n].completo && totais[n].total === menor);
  // A coluna inteira do destacado fica verde clara.
  const cor = (n: number) => (vence(n) ? "bg-emerald-50" : "");
  // Linhas de valor final (Subtotal e Total à vista/PIX): fundo leve e verde um pouco mais forte no destacado.
  const corFinal = (n: number) => (vence(n) ? "bg-emerald-100 text-emerald-950" : "bg-amber-50");

  // Valor em reais no estilo da planilha: "R$" à esquerda e o número à direita.
  const moeda = (v: number | null, forte = false) =>
    v == null ? null : (
      <span className={`flex justify-between gap-1 tabular-nums ${forte ? "font-bold" : ""}`}>
        <span>R$</span>
        <span>{v === 0 ? "-" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
      </span>
    );

  // Na tela é campo editável; no impresso sai só o valor, sem a caixa do campo.
  const campo = (k: string, placeholder = "") => {
    const v = num(valores[k] ?? "");
    if (!editavel) return moeda(v);
    return (
      <>
        <input
          className="w-full min-w-[5.5rem] rounded border border-stone-300 bg-white px-1.5 py-1 text-right tabular-nums outline-none focus:border-amber-500 print:hidden"
          name={k}
          value={valores[k] ?? ""}
          onChange={(e) => muda(k, e.target.value)}
          inputMode="decimal"
          placeholder={placeholder}
        />
        <span className="hidden print:block">{moeda(v)}</span>
      </>
    );
  };
  const texto = (k: string, inicial: string | null, placeholder: string) =>
    editavel ? (
      <>
        <input className="w-full rounded border border-stone-300 bg-white px-1.5 py-1 text-center text-xs uppercase print:hidden" name={k} defaultValue={inicial ?? ""} placeholder={placeholder} onChange={(e) => muda(k, e.target.value)} />
        <span className="hidden print:block">{(valores[k] ?? inicial ?? "").toUpperCase()}</span>
      </>
    ) : (
      <span className="uppercase">{inicial}</span>
    );

  const th = "border border-stone-600 bg-stone-900 px-2 py-1 text-xs font-bold uppercase text-white";
  const rot = "border border-stone-300 px-2 py-1";
  const cel = "border border-stone-300 px-2 py-1";
  const linhaValor = (rotulo: string, chave: string, classe = "") => (
    <tr className={classe}>
      <td colSpan={3} className={rot}>{rotulo}</td>
      {propostas.map((p, n) => <td key={p.id} colSpan={2} className={`${cel} ${cor(n)}`}>{campo(`${chave}_${p.id}`, "0,00")}</td>)}
    </tr>
  );

  return (
    <form action={acao} className="cartao space-y-3 overflow-x-auto print:overflow-visible print:border-0 print:p-0" onSubmit={() => setAlterado(false)}>
      <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
      <table className="w-full min-w-[720px] border-collapse border border-stone-800 text-sm print:min-w-0 print:text-[11px]">
        <thead>
          <tr>
            <th colSpan={3 + propostas.length * 2} className="bg-stone-950 px-2 py-1.5 text-center text-base font-bold uppercase text-white print:text-sm">
              {cabecalho.empresa} - Mapa de cotações
            </th>
          </tr>
          <tr>
            <th colSpan={3 + propostas.length * 2} className="border-x border-stone-800 bg-white px-2 pt-1 text-left text-xs font-bold uppercase text-stone-900">
              Data: {cabecalho.data}
              <br />
              Obra: {cabecalho.obra}
            </th>
          </tr>
          <tr>
            <th colSpan={3 + propostas.length * 2} className="border-x border-stone-800 bg-amber-400 px-2 py-0.5 text-left text-xs font-bold uppercase text-stone-950">
              {cabecalho.titulo}
            </th>
          </tr>
          <tr>
            <th rowSpan={2} className={`${th} text-left`}>Descrição</th>
            <th rowSpan={2} className={`${th} text-right`}>Qtde</th>
            <th rowSpan={2} className={`${th} text-center`}>Un</th>
            {propostas.map((p, n) => (
              <th key={p.id} colSpan={2} className={`${th} text-center ${vence(n) ? "!bg-emerald-100 !text-emerald-900" : "!text-amber-400"}`}>
                {p.fornecedor}
              </th>
            ))}
          </tr>
          <tr>
            {propostas.map((p, n) => [
              <th key={`${p.id}u`} className={`${th} text-center ${vence(n) ? "!bg-emerald-100 !text-emerald-900" : ""}`}>R$ unit</th>,
              <th key={`${p.id}t`} className={`${th} text-center ${vence(n) ? "!bg-emerald-100 !text-emerald-900" : ""}`}>R$ total</th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {itens.map((i, k) => (
            <tr key={i.id} className={k % 2 ? "bg-white" : "bg-stone-100"}>
              <td className={`${cel} min-w-[14rem] uppercase`}>{i.descricao}</td>
              <td className={`${cel} text-right tabular-nums`}>{i.quantidade.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}</td>
              <td className={`${cel} text-center uppercase`}>{i.unidade}</td>
              {propostas.map((p, n) => {
                const u = num(valores[`preco_${p.id}_${i.id}`] ?? "");
                return [
                  <td key={`${p.id}u`} className={`${cel} min-w-[6.5rem] ${cor(n)}`}>{campo(`preco_${p.id}_${i.id}`)}</td>,
                  <td key={`${p.id}t`} className={`${cel} min-w-[6.5rem] ${cor(n)}`}>{moeda(u == null ? null : Math.round(u * i.quantidade * 100) / 100)}</td>,
                ];
              })}
            </tr>
          ))}
          <tr className="border-t-2 border-stone-800 bg-stone-100 font-bold">
            <td colSpan={3} className={rot}>Soma</td>
            {totais.map((t, n) => <td key={n} colSpan={2} className={`${cel} ${cor(n)}`}>{moeda(t.soma)}</td>)}
          </tr>
          {linhaValor("Adicional de frete", "frete")}
          {linhaValor("Desconto inicial", "descini", "bg-stone-100")}
          <tr className="border-y-2 border-stone-800 text-base font-bold print:text-[13px]">
            <td colSpan={3} className={`${rot} bg-amber-50 uppercase`}>Subtotal <span className="text-xs font-semibold normal-case text-stone-500">(valor normal)</span></td>
            {totais.map((t, n) => <td key={n} colSpan={2} className={`${cel} ${corFinal(n)}`}>{moeda(t.subtotal)}</td>)}
          </tr>
          <tr className="bg-stone-100">
            <td colSpan={3} className={rot}>Condição de pagamento</td>
            {propostas.map((p, n) => <td key={p.id} colSpan={2} className={`${cel} text-center ${cor(n)}`}>{texto(`condicao_${p.id}`, p.condicao, "ex.: 30/60/90")}</td>)}
          </tr>
          {linhaValor("Desconto à vista ou PIX", "desconto", "border-t-2 border-stone-800")}
          <tr className="border-y-2 border-stone-800 text-base font-bold print:text-[13px]">
            <td colSpan={3} className={`${rot} bg-amber-50 uppercase`}>Total à vista ou PIX</td>
            {totais.map((t, n) => (
              <td key={n} colSpan={2} className={`${cel} ${corFinal(n)}`}>
                {moeda(t.total, true)}
                {vence(n) && <span className="block text-right text-[10px] font-semibold uppercase text-emerald-800">{escolhida ? "✓ escolhido" : "✓ menor preço"}</span>}
                {!t.completo && t.soma > 0 && <span className="block text-right text-[10px] font-normal text-red-700">faltam itens</span>}
              </td>
            ))}
          </tr>
          <tr>
            <td colSpan={3} className={rot}>Prazo de entrega</td>
            {propostas.map((p, n) => <td key={p.id} colSpan={2} className={`${cel} text-center ${cor(n)}`}>{texto(`prazo_${p.id}`, p.prazo, "ex.: 5 dias")}</td>)}
          </tr>
          <tr className="border-t-2 border-stone-800 bg-stone-100">
            <td colSpan={3} className={`${rot} align-top font-bold uppercase`}>Observações</td>
            {propostas.map((p, n) => (
              <td key={p.id} colSpan={2} className={`${cel} align-top text-xs ${cor(n)}`}>
                {editavel ? (
                  <>
                    <textarea className="w-full rounded border border-stone-300 bg-white px-1.5 py-1 text-xs print:hidden" name={`obs_${p.id}`} rows={2} defaultValue={p.obs ?? ""} onChange={(e) => muda(`obs_${p.id}`, e.target.value)} />
                    <span className="hidden whitespace-pre-line print:block">{valores[`obs_${p.id}`] ?? p.obs}</span>
                  </>
                ) : (
                  <span className="whitespace-pre-line">{p.obs}</span>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      {editavel && (
        <div className="flex flex-wrap items-end gap-3 print:hidden">
          <div>
            <label className="rotulo" htmlFor="novo_fornecedor">Incluir fornecedor</label>
            <input className="campo w-56" id="novo_fornecedor" name="novo_fornecedor" list="fornecedores-cot" autoComplete="off" placeholder="nome do fornecedor" onChange={() => setAlterado(true)} />
          </div>
          <button className="botao" disabled={salvando}>{salvando ? "Salvando..." : "Salvar preços"}</button>
          {alterado && !salvando && <span className="text-xs text-amber-700">Há alterações não salvas.</span>}
          {estado.erro && <span className="text-sm text-red-600">{estado.erro}</span>}
        </div>
      )}
    </form>
  );
}

// Escolhe o fornecedor, a forma de pagamento e gera o pedido com as parcelas a pagar.
export function GerarPedido({
  obraId,
  cotacaoId,
  opcoes,
  semApropriacao,
}: {
  obraId: string;
  cotacaoId: string;
  opcoes: { id: string; fornecedor: string; total: number; subtotal: number; condicao: string | null }[];
  semApropriacao: boolean;
}) {
  const [estado, acao, gerando] = useActionState<Estado, FormData>(gerarPedido.bind(null, obraId, cotacaoId), {});
  const menor = [...opcoes].sort((a, b) => a.total - b.total)[0];
  const [escolhida, setEscolhida] = useState(menor?.id ?? "");
  const [parcelas, setParcelas] = useState("1");
  const [intervalo, setIntervalo] = useState("30");
  const [vencimento, setVencimento] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [avista, setAvista] = useState("1");
  const opcao = opcoes.find((o) => o.id === escolhida);
  const total = (avista === "1" ? opcao?.total : opcao?.subtotal) ?? 0;
  const previa = total > 0 && vencimento ? dividirParcelas(total, Math.max(1, Math.min(60, Number(parcelas) || 1)), vencimento, Number(intervalo) || 30) : [];

  if (opcoes.length === 0) return <p className="cartao text-sm text-stone-600">Preencha e salve os preços de pelo menos um fornecedor para gerar o pedido.</p>;

  return (
    <form action={acao} className="cartao space-y-3 print:hidden">
      <h2 className="font-semibold">Gerar pedido de compra</h2>
      {semApropriacao && <p className="text-sm text-amber-700">Escolha a apropriação da cotação (acima) antes de gerar o pedido.</p>}
      <div className="grid gap-3 sm:grid-cols-6">
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="proposta_id">Fornecedor</label>
          <select className="campo" id="proposta_id" name="proposta_id" value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
            {opcoes.map((o) => (
              <option key={o.id} value={o.id}>{o.fornecedor} · {reais(o.total)}{o.id === menor?.id ? " (menor)" : ""}</option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2">
          <label className="rotulo" htmlFor="avista">Preço</label>
          <select className="campo" id="avista" name="avista" value={avista} onChange={(e) => setAvista(e.target.value)}>
            <option value="1">À vista ou PIX · {reais(opcao?.total ?? 0)}</option>
            <option value="0">Condição normal (subtotal) · {reais(opcao?.subtotal ?? 0)}</option>
          </select>
        </div>
        <div>
          <label className="rotulo" htmlFor="parcelas">Parcelas</label>
          <input className="campo" id="parcelas" name="parcelas" inputMode="numeric" value={parcelas} onChange={(e) => setParcelas(e.target.value)} />
        </div>
        <div>
          <label className="rotulo" htmlFor="primeiro_vencimento">1º vencimento</label>
          <input className="campo" id="primeiro_vencimento" name="primeiro_vencimento" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} />
        </div>
        <div>
          <label className="rotulo" htmlFor="intervalo">A cada (dias)</label>
          <input className="campo" id="intervalo" name="intervalo" inputMode="numeric" value={intervalo} onChange={(e) => setIntervalo(e.target.value)} />
        </div>
        <div>
          <label className="rotulo" htmlFor="condicao">Condição (texto)</label>
          <input className="campo" id="condicao" name="condicao" key={`${escolhida}${avista}`} defaultValue={avista === "1" ? "À VISTA / PIX" : (opcao?.condicao ?? "")} placeholder="ex.: PIX à vista" />
        </div>
      </div>
      {previa.length > 0 && (
        <p className="text-xs text-stone-600">
          Vai lançar no financeiro como <b>a pagar</b>: {previa.map((p) => `${p.vencimento.split("-").reverse().join("/")} ${reais(p.valor)}`).join(" · ")}
        </p>
      )}
      {estado.erro && <p className="text-sm text-red-600">{estado.erro}</p>}
      <button className="botao" disabled={gerando || semApropriacao}>{gerando ? "Gerando..." : "Gerar pedido"}</button>
    </form>
  );
}
