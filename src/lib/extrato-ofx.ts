// Extrato bancário em OFX (o arquivo que todo banco exporta) e conciliação com as contas a pagar.

export type MovimentoExtrato = { id: string; data: string; valor: number; descricao: string };
export type ContaAberta = { id: string; valor: number; vencimento: string };
export type Baixa = { contaId: string; movimento: MovimentoExtrato; dias: number };

const campo = (bloco: string, nome: string) => bloco.match(new RegExp(`<${nome}>\\s*([^<\\r\\n]*)`, "i"))?.[1]?.trim() ?? "";

function numero(s: string) {
  const t = s.replace(/\s/g, "");
  // Alguns bancos exportam com vírgula decimal ("-1.234,56").
  return Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
}

// Lê os lançamentos do extrato. Débito vem negativo, crédito positivo, como no arquivo.
export function lerOfx(texto: string): MovimentoExtrato[] {
  const blocos = texto.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  return blocos.flatMap((b, i) => {
    const dt = campo(b, "DTPOSTED").replace(/\D/g, "");
    const valor = numero(campo(b, "TRNAMT"));
    if (dt.length < 8 || !Number.isFinite(valor) || valor === 0) return [];
    const descricao = [campo(b, "NAME"), campo(b, "MEMO")].filter(Boolean).join(" · ");
    return [{ id: campo(b, "FITID") || `${dt}-${i}`, data: `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}`, valor: Math.round(valor * 100) / 100, descricao }];
  });
}

const dia = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;

// Encontra no extrato o débito de cada conta a pagar: mesmo valor, debitado entre 5 dias antes
// e 7 depois do vencimento (fim de semana e feriado empurram o débito). Cada débito baixa uma conta só;
// quando há mais de um candidato, fica o mais perto do vencimento.
export function conciliar(contas: ContaAberta[], extrato: MovimentoExtrato[]): Baixa[] {
  const debitos = extrato.filter((m) => m.valor < 0);
  const usados = new Set<string>();
  const pares: Baixa[] = [];
  const ordem = [...contas].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  for (const c of ordem) {
    let melhor: MovimentoExtrato | null = null;
    let melhorDias = Infinity;
    for (const m of debitos) {
      if (usados.has(m.id) || Math.abs(-m.valor - Number(c.valor)) >= 0.005) continue;
      const d = dia(m.data) - dia(c.vencimento);
      if (d < -5 || d > 7) continue;
      if (Math.abs(d) < Math.abs(melhorDias)) {
        melhor = m;
        melhorDias = d;
      }
    }
    if (melhor) {
      usados.add(melhor.id);
      pares.push({ contaId: c.id, movimento: melhor, dias: melhorDias });
    }
  }
  return pares;
}
