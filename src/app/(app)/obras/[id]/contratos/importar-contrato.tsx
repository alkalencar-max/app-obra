"use client";

import { useRouter } from "next/navigation";
import readExcelFile from "read-excel-file/browser";
import { useState, useTransition } from "react";
import { lerPlanilhaContrato, type Celula, type ContratoImportado } from "@/lib/contrato-planilha";
import { reais } from "@/lib/formato";
import { importarContrato } from "./acoes";

type Opcao = { id: string; nome: string };

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

// Importa a planilha do empreiteiro (cronograma físico-financeiro ou planilha de preços), com prévia antes de gravar.
export function ImportarContrato({ obraId, apropriacoes, empreiteiros }: { obraId: string; apropriacoes: Opcao[]; empreiteiros: string[] }) {
  const router = useRouter();
  const [lido, setLido] = useState<ContratoImportado | null>(null);
  const [abas, setAbas] = useState<{ sheet: string; data: Celula[][] }[]>([]);
  const [aba, setAba] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [empreiteiro, setEmpreiteiro] = useState("");
  const [objeto, setObjeto] = useState("");
  const [retencao, setRetencao] = useState("");
  const [imposto, setImposto] = useState("");
  const [inicio, setInicio] = useState("");
  const [apropriacao, setApropriacao] = useState("");
  const [mesesMedidos, setMesesMedidos] = useState(0);
  const [gravando, iniciar] = useTransition();

  function usarAba(lista: { sheet: string; data: Celula[][] }[], nome: string) {
    const a = lista.find((x) => x.sheet === nome);
    if (!a) return;
    setAba(nome);
    const r = lerPlanilhaContrato(a.data);
    setLido(r);
    setObjeto(r.titulo ?? "");
    setRetencao(r.retencao_pct != null ? String(r.retencao_pct).replace(".", ",") : "");
    setMesesMedidos(0);
  }

  async function lerArquivo(arquivo: File) {
    setErro(null);
    try {
      const lista = (await readExcelFile(arquivo)) as unknown as { sheet: string; data: Celula[][] }[];
      setAbas(lista);
      // Procura a aba com o cronograma do empreiteiro; senão, a primeira que tiver itens.
      const lidas = lista.map((a) => ({ a, r: lerPlanilhaContrato(a.data), titulo: a.data.slice(0, 6).some((l) => l.some((c) => typeof c === "string" && normal(c).includes("CRONOGRAMA"))) }));
      const melhor =
        lidas.find((x) => x.r.itens.length > 0 && x.r.meses > 0 && x.titulo) ??
        lidas.find((x) => x.r.itens.length > 0 && x.r.meses > 0) ??
        lidas.find((x) => x.r.itens.length > 0) ??
        lidas[0];
      usarAba(lista, melhor.a.sheet);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ler a planilha.");
    }
  }

  const num = (s: string) => Number(s.replace(/\./g, "").replace(",", ".")) || 0;

  function gravar() {
    if (!lido) return;
    setErro(null);
    iniciar(async () => {
      const r = await importarContrato(obraId, {
        empreiteiro,
        objeto,
        retencao_pct: num(retencao),
        imposto_pct: num(imposto),
        inicio: inicio || null,
        apropriacao_id: apropriacao || null,
        itens: lido.itens,
        mesesMedidos,
      });
      if (r.erro) setErro(r.erro);
      else router.push(`/obras/${obraId}/contratos/${r.id}`);
    });
  }

  const total = lido?.itens.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0) ?? 0;
  const medidoAte = (k: number) => lido?.itens.reduce((s, i) => s + i.quantidade * i.preco_unitario * (i.previsto ?? []).slice(0, k).reduce((a, b) => a + b, 0), 0) ?? 0;

  return (
    <section className="cartao">
      <h2>Importar planilha do empreiteiro</h2>
      <div className="space-y-3 text-sm">
        <p className="text-stone-600">
          Envie o .xlsx com o cronograma físico-financeiro do empreiteiro (SERVIÇO, R$ TOTAL e MÊS 01, MÊS 02… com a fração de cada mês na linha de cima)
          ou uma planilha de preços (DESCRIÇÃO, UND, QUANT., PREÇO UNIT.). Você confere tudo antes de gravar.
        </p>
        <label className="botao cursor-pointer">
          📥 Escolher planilha (.xlsx)
          <input
            type="file"
            accept=".xlsx"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) lerArquivo(f);
            }}
          />
        </label>
        {abas.length > 1 && (
          <label className="flex items-center gap-2">
            <span className="text-stone-600">Aba:</span>
            <select className="campo w-auto" value={aba} onChange={(e) => usarAba(abas, e.target.value)}>
              {abas.map((a) => <option key={a.sheet} value={a.sheet}>{a.sheet}</option>)}
            </select>
          </label>
        )}
        {erro && <p className="text-red-600">{erro}</p>}

        {lido && (
          <div className="space-y-3">
            {lido.avisos.map((a) => <p key={a} className="text-amber-700">{a}</p>)}
            {lido.itens.length > 0 && (
              <>
                <div className="grid gap-3 sm:grid-cols-6">
                  <div className="sm:col-span-2">
                    <label className="rotulo" htmlFor="imp-empreiteiro">Empreiteiro</label>
                    <input className="campo" id="imp-empreiteiro" list="imp-lista-empreiteiros" value={empreiteiro} onChange={(e) => setEmpreiteiro(e.target.value)} required />
                    <datalist id="imp-lista-empreiteiros">{empreiteiros.map((f) => <option key={f} value={f} />)}</datalist>
                  </div>
                  <div className="sm:col-span-4">
                    <label className="rotulo" htmlFor="imp-objeto">Objeto</label>
                    <input className="campo" id="imp-objeto" value={objeto} onChange={(e) => setObjeto(e.target.value)} />
                  </div>
                  <div>
                    <label className="rotulo" htmlFor="imp-ret">Retenção técnica (%)</label>
                    <input className="campo" id="imp-ret" inputMode="decimal" value={retencao} onChange={(e) => setRetencao(e.target.value)} />
                  </div>
                  <div>
                    <label className="rotulo" htmlFor="imp-imp">Retenção impostos (%)</label>
                    <input className="campo" id="imp-imp" inputMode="decimal" placeholder="0" value={imposto} onChange={(e) => setImposto(e.target.value)} />
                  </div>
                  <div>
                    <label className="rotulo" htmlFor="imp-inicio">Início (mês 01)</label>
                    <input className="campo" id="imp-inicio" type="date" value={inicio} onChange={(e) => setInicio(e.target.value)} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="rotulo" htmlFor="imp-aprop">Apropriação (financeiro)</label>
                    <select className="campo" id="imp-aprop" value={apropriacao} onChange={(e) => setApropriacao(e.target.value)}>
                      <option value="">—</option>
                      {apropriacoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
                    </select>
                  </div>
                  {lido.meses > 0 && (
                    <div>
                      <label className="rotulo" htmlFor="imp-meses">Meses já medidos</label>
                      <select className="campo" id="imp-meses" value={mesesMedidos} onChange={(e) => setMesesMedidos(Number(e.target.value))}>
                        <option value={0}>Nenhum</option>
                        {Array.from({ length: lido.meses }, (_, i) => (
                          <option key={i + 1} value={i + 1}>Até o mês {String(i + 1).padStart(2, "0")}</option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                {mesesMedidos > 0 && (
                  <p className="text-stone-600">
                    Vou criar {mesesMedidos} {mesesMedidos > 1 ? "medições" : "medição"} com o previsto de cada mês ({reais(medidoAte(mesesMedidos))} no total). Depois dá para ajustar cada uma.
                  </p>
                )}
                <div className="max-h-72 overflow-auto rounded border border-stone-200">
                  <table className="tabela text-xs">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Descrição</th>
                        <th>Und.</th>
                        <th className="text-right">Quant.</th>
                        <th className="text-right">Preço unit.</th>
                        <th className="text-right">Total</th>
                        {lido.meses > 0 && <th>Previsto por mês</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {lido.itens.map((i, n) => (
                        <tr key={n}>
                          <td>{n + 1}</td>
                          <td>{i.descricao}</td>
                          <td>{i.unidade}</td>
                          <td className="text-right tabular-nums">{i.quantidade.toLocaleString("pt-BR")}</td>
                          <td className="text-right tabular-nums">{reais(i.preco_unitario)}</td>
                          <td className="text-right tabular-nums">{reais(i.quantidade * i.preco_unitario)}</td>
                          {lido.meses > 0 && (
                            <td className="whitespace-nowrap tabular-nums text-stone-500">
                              {(i.previsto ?? []).map((f, k) => (f ? `M${String(k + 1).padStart(2, "0")} ${Math.round(f * 100)}%` : null)).filter(Boolean).join(" · ")}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-semibold">
                        <td colSpan={5}>{lido.itens.length} itens</td>
                        <td className="text-right tabular-nums">{reais(total)}</td>
                        {lido.meses > 0 && <td />}
                      </tr>
                    </tfoot>
                  </table>
                </div>
                <button type="button" className="botao" disabled={gravando || !empreiteiro.trim()} onClick={gravar}>
                  {gravando ? "Importando…" : "Importar contrato"}
                </button>
                {!empreiteiro.trim() && <span className="ml-3 text-amber-700">Informe o empreiteiro.</span>}
              </>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
