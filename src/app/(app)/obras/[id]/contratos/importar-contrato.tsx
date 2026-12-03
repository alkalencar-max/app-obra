"use client";

import { useRouter } from "next/navigation";
import readExcelFile from "read-excel-file/browser";
import { useState, useTransition } from "react";
import { lerMedicoesAbas, lerPlanilhaContrato, type Celula, type ContratoImportado, type MedicaoImportada } from "@/lib/contrato-planilha";
import { reais } from "@/lib/formato";
import { importarContrato, type MedicaoParaGravar } from "./acoes";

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
  const [nf, setNf] = useState("100");
  const [inicio, setInicio] = useState("");
  const [apropriacao, setApropriacao] = useState("");
  const [mesesMedidos, setMesesMedidos] = useState(0);
  // Medições anteriores que vieram nas abas (BM1, BM2…) e até qual delas importar.
  const [bms, setBms] = useState<MedicaoImportada[]>([]);
  const [ateBm, setAteBm] = useState(0);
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
    const m = lerMedicoesAbas(lista, r.itens);
    setBms(m);
    setAteBm(m.length ? m[m.length - 1].numero : 0);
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

  // Medições a criar: as das abas (valor em R$ vira fração de cada item) ou, sem abas, o previsto de cada mês.
  function paraGravar(): MedicaoParaGravar[] {
    if (!lido) return [];
    if (bms.length)
      return bms
        .filter((m) => m.numero <= ateBm)
        .map((m) => ({
          numero: m.numero,
          inicio: null,
          fim: m.data,
          obs: `IMPORTADA DA PLANILHA (ABA ${m.aba})`.toUpperCase(),
          q: lido.itens.map((i, n) => (i.preco_unitario ? m.valores[n] / i.preco_unitario : 0)),
        }));
    return Array.from({ length: mesesMedidos }, (_, k) => {
      const mes = k + 1;
      let periodo: [string | null, string | null] = [null, null];
      if (inicio) {
        const [a, mm] = inicio.split("-").map(Number);
        periodo = [new Date(Date.UTC(a, mm - 2 + mes, 1)).toISOString().slice(0, 10), new Date(Date.UTC(a, mm - 1 + mes, 0)).toISOString().slice(0, 10)];
      }
      return { numero: mes, inicio: periodo[0], fim: periodo[1], obs: `IMPORTADA DA PLANILHA (MÊS ${String(mes).padStart(2, "0")})`, q: lido.itens.map((i) => (i.previsto?.[k] ?? 0) * i.quantidade) };
    });
  }

  function gravar() {
    if (!lido) return;
    setErro(null);
    iniciar(async () => {
      const r = await importarContrato(obraId, {
        empreiteiro,
        objeto,
        retencao_pct: num(retencao),
        imposto_pct: num(imposto),
        nf_pct: nf.trim() ? num(nf) : 100,
        inicio: inicio || null,
        apropriacao_id: apropriacao || null,
        itens: lido.itens,
        medicoes: paraGravar(),
      });
      if (r.erro) setErro(r.erro);
      else router.push(`/obras/${obraId}/contratos/${r.id}`);
    });
  }

  const total = lido?.itens.reduce((s, i) => s + i.quantidade * i.preco_unitario, 0) ?? 0;
  const bmsAte = bms.filter((m) => m.numero <= ateBm);
  const medidoBm = (n?: number) => bmsAte.reduce((s, m) => s + (n == null ? m.total : m.valores[n]), 0);
  const medidoAte = (k: number) => lido?.itens.reduce((s, i) => s + i.quantidade * i.preco_unitario * (i.previsto ?? []).slice(0, k).reduce((a, b) => a + b, 0), 0) ?? 0;

  return (
    <section className="cartao">
      <h2>Importar planilha do empreiteiro</h2>
      <div className="space-y-3 text-sm">
        <p className="text-stone-600">
          Envie o .xlsx com o cronograma físico-financeiro do empreiteiro (SERVIÇO, R$ TOTAL e MÊS 01, MÊS 02… com a fração de cada mês na linha de cima)
          ou uma planilha de preços (DESCRIÇÃO, UND, QUANT., PREÇO UNIT.). Se tiver as abas das medições (BM1, BM2…), trago as já feitas. Você confere tudo antes de gravar.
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
                    <label className="rotulo" htmlFor="imp-nf">% da medição em NF</label>
                    <input className="campo" id="imp-nf" inputMode="decimal" value={nf} onChange={(e) => setNf(e.target.value)} />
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
                  {bms.length > 0 && (
                    <div className="sm:col-span-2">
                      <label className="rotulo" htmlFor="imp-bms">Medições já feitas (abas da planilha)</label>
                      <select className="campo" id="imp-bms" value={ateBm} onChange={(e) => setAteBm(Number(e.target.value))}>
                        <option value={0}>Não importar</option>
                        {bms.map((m) => (
                          <option key={m.numero} value={m.numero}>Até a BM{String(m.numero).padStart(2, "0")}{m.data ? ` (${m.data.split("-").reverse().join("/")})` : ""}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {lido.meses > 0 && !bms.length && (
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
                {bmsAte.length > 0 && (
                  <p className="text-stone-600">
                    Vou criar {bmsAte.length} {bmsAte.length > 1 ? "medições" : "medição"} (BM{String(bmsAte[0].numero).padStart(2, "0")} a BM{String(ateBm).padStart(2, "0")}) com os valores das abas: acumulado{" "}
                    <strong>{reais(medidoBm())}</strong> ({(total ? medidoBm() / total : 0).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 })}), saldo {reais(total - medidoBm())}. A próxima será a BM
                    {String(ateBm + 1).padStart(2, "0")}.
                  </p>
                )}
                {mesesMedidos > 0 && !bms.length && (
                  <p className="text-stone-600">
                    Vou criar {mesesMedidos} {mesesMedidos > 1 ? "medições" : "medição"} com o previsto de cada mês ({reais(medidoAte(mesesMedidos))} no total). Depois dá para ajustar cada uma.
                  </p>
                )}
                <div className="max-h-72 overflow-auto rounded border border-stone-200">
                  <table className="tabela tabela-cartoes text-xs">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Descrição</th>
                        <th>Und.</th>
                        <th className="text-right">Quant.</th>
                        <th className="text-right">Preço unit.</th>
                        <th className="text-right">Total</th>
                        {bmsAte.length > 0 ? <th className="text-right">Medido</th> : lido.meses > 0 && <th>Previsto por mês</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {lido.itens.map((i, n) => (
                        <tr key={n}>
                          <td data-label="Item">{n + 1}</td>
                          <td>{i.descricao}</td>
                          <td data-label="Und.">{i.unidade}</td>
                          <td data-label="Quant." className="text-right tabular-nums">{i.quantidade.toLocaleString("pt-BR")}</td>
                          <td data-label="Preço unit." className="text-right tabular-nums">{reais(i.preco_unitario)}</td>
                          <td data-label="Total" className="text-right tabular-nums">{reais(i.quantidade * i.preco_unitario)}</td>
                          {bmsAte.length > 0 ? (
                            <td data-label="Medido" className="whitespace-nowrap text-right tabular-nums text-stone-500">
                              {reais(medidoBm(n))} · {i.preco_unitario ? Math.round((medidoBm(n) / (i.quantidade * i.preco_unitario)) * 100) : 0}%
                            </td>
                          ) : lido.meses > 0 && (
                            <td data-label="Previsto por mês" className="whitespace-nowrap tabular-nums text-stone-500">
                              {(i.previsto ?? []).map((f, k) => (f ? `M${String(k + 1).padStart(2, "0")} ${Math.round(f * 100)}%` : null)).filter(Boolean).join(" · ")}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr className="font-semibold">
                        <td colSpan={5}>{lido.itens.length} itens</td>
                        <td data-label="Total" className="text-right tabular-nums">{reais(total)}</td>
                        {bmsAte.length > 0 ? <td data-label="Medido" className="text-right tabular-nums">{reais(medidoBm())}</td> : lido.meses > 0 && <td />}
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
