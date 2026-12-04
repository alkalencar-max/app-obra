// Curva ABC (Pareto): ordena pelo valor e classifica pelo % acumulado.
export const LIMITE_A = 0.8;
export const LIMITE_B = 0.95;
export type Classe = "A" | "B" | "C";

export function curvaAbc<T extends { nome: string; valor: number }>(linhas: T[]) {
  const comValor = linhas.filter((l) => l.valor > 0).sort((a, b) => b.valor - a.valor || a.nome.localeCompare(b.nome, "pt-BR"));
  const total = comValor.reduce((s, l) => s + l.valor, 0);
  let soma = 0;
  return comValor.map((l, k) => {
    soma += l.valor;
    const acumulado = total ? soma / total : 0;
    // Como na planilha: A enquanto o acumulado fica até 80%, B até 95%, C o resto (o maior item é sempre A).
    const classe: Classe = k === 0 || acumulado <= LIMITE_A + 1e-9 ? "A" : acumulado <= LIMITE_B + 1e-9 ? "B" : "C";
    return { ...l, pct: total ? l.valor / total : 0, acumulado, classe };
  });
}
