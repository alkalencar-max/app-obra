// Dados básicos que toda proposta precisa ter antes de salvar preços ou fechar a cotação.
export type DadosBasicos = { condicao?: string | null; prazo?: string | null };

export function faltaBasico(p: DadosBasicos, empreiteiro = false): string[] {
  const falta: string[] = [];
  if (!p.condicao?.trim()) falta.push("condição de pagamento");
  if (!p.prazo?.trim()) falta.push(empreiteiro ? "prazo de execução" : "prazo de entrega");
  return falta;
}

// Mensagem única com o que falta em cada fornecedor; vazia quando está tudo preenchido.
export function avisoBasico(lista: (DadosBasicos & { fornecedor: string })[], empreiteiro = false): string {
  const partes = lista
    .map((p) => ({ nome: p.fornecedor, falta: faltaBasico(p, empreiteiro) }))
    .filter((x) => x.falta.length)
    .map((x) => `${x.nome}: ${x.falta.join(" e ")}`);
  return partes.length ? `Preencha antes de salvar. Falta ${partes.join("; ")}.` : "";
}
