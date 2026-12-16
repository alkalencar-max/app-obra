"use client";

import Link from "next/link";
import { useActionState } from "react";
import { dataBr, reais } from "@/lib/formato";
import { gerarPagamento, marcarJaNoFinanceiro } from "../contratos/acoes";
import type { MedicaoParaConfirmar } from "../contratos/para-confirmar";

type Opcao = { id: string; nome: string };

// Uma medição de contrato aprovada esperando ir para A pagar: confirma vencimento e apropriação e lança.
export function ConfirmarMedicao({ obraId, m, apropriacoes, grupoPadrao, hoje }: { obraId: string; m: MedicaoParaConfirmar; apropriacoes: Opcao[]; grupoPadrao: string; hoje: string }) {
  const [estado, acao, salvando] = useActionState(gerarPagamento.bind(null, obraId, m.contratoId, m.id), {});
  const n2 = (n: number) => String(n).padStart(2, "0");
  return (
    <tr>
      <td className="whitespace-nowrap font-medium">
        <Link href={`/obras/${obraId}/contratos/${m.contratoId}/${m.id}`} className="underline decoration-stone-300 hover:decoration-amber-500">BM{n2(m.numero)}</Link>
      </td>
      <td data-label="Empreiteiro">
        {m.empreiteiro}
        <span className="block text-xs text-stone-500">Contrato {n2(m.contratoNumero)} · {m.periodoInicio ? `${dataBr(m.periodoInicio)} a ` : "até "}{dataBr(m.periodoFim)}</span>
      </td>
      <td data-label="Líquido" className="whitespace-nowrap text-right tabular-nums">{reais(m.liquido)}</td>
      <td data-label="" colSpan={3}>
        {estado.ok ? (
          <span className="text-sm text-emerald-700">✓ Lançada em A pagar.</span>
        ) : (
          <form action={acao} className="flex flex-wrap items-center justify-end gap-2">
            <input type="hidden" name="grupo_id" value={grupoPadrao} />
            <input className="campo !w-auto" type="date" name="vencimento" defaultValue={hoje} required aria-label="Vencimento" />
            {m.precisaApropriacao ? (
              <select className="campo !w-auto max-w-[14rem]" name="apropriacao_id" defaultValue={m.apropriacaoId} required aria-label="Apropriação">
                <option value="" disabled>Apropriação dos itens sem etapa…</option>
                {apropriacoes.map((a) => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            ) : (
              <span className="max-w-[18rem] text-xs text-stone-600" title="Dividida pela etapa/apropriação de cada item do contrato">
                {m.apropriacoes.length > 1 ? "Por etapa: " : ""}{m.apropriacoes.join(", ")}
              </span>
            )}
            <button className="botao-mini-ok" disabled={salvando}>{salvando ? "Lançando…" : "Confirmar e lançar"}</button>
            <button
              formAction={marcarJaNoFinanceiro.bind(null, obraId, m.id)}
              formNoValidate
              className="botao-mini-neutro"
              title="Já foi lançada à mão ou veio da planilha: sai desta lista sem gerar outro lançamento"
            >
              já está no financeiro
            </button>
            {estado.erro && <span className="w-full text-right text-xs text-red-600">{estado.erro}</span>}
          </form>
        )}
      </td>
    </tr>
  );
}
