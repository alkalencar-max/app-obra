import { reais } from "@/lib/formato";
import { COR, Legenda } from "../graficos";

// Colunas lado a lado, mês a mês: previsto acumulado (cronograma do empreiteiro) x medido acumulado (medição N = mês N).
export function PrevistoMedido({ previsto, medido }: { previsto: number[]; medido: number[] }) {
  const n = Math.max(previsto.length, medido.length);
  const acumPrev: number[] = [];
  previsto.forEach((v, i) => acumPrev.push((acumPrev[i - 1] ?? 0) + v));
  const max = Math.max(1, ...acumPrev, ...medido);
  const meses = Array.from({ length: n }, (_, i) => i);
  return (
    <div>
      <div className="flex h-36 items-end gap-1 border-b border-stone-200">
        {meses.map((i) => {
          const p = acumPrev[i] ?? acumPrev.at(-1) ?? 0;
          const m = medido[i];
          return (
            <div key={i} className="flex h-full min-w-0 flex-1 items-end justify-center gap-px" title={`Mês ${i + 1}: previsto ${reais(p)}${m != null ? ` · medido ${reais(m)}` : ""}`}>
              <div className="w-1/2 max-w-4 rounded-t" style={{ height: `${(p / max) * 100}%`, background: COR.previsto }} />
              <div className="w-1/2 max-w-4 rounded-t" style={{ height: `${((m ?? 0) / max) * 100}%`, background: COR.realizado }} />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-1">
        {meses.map((i) => (
          <span key={i} className="min-w-0 flex-1 truncate text-center text-[10px] text-stone-500">M{String(i + 1).padStart(2, "0")}</span>
        ))}
      </div>
      <Legenda itens={[{ cor: COR.previsto, nome: "Previsto acumulado" }, { cor: COR.realizado, nome: "Medido acumulado" }]} />
    </div>
  );
}
