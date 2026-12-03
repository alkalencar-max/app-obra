import type { SupabaseClient } from "@supabase/supabase-js";

// Lê a logo enviada pelo formulário: null = remover, undefined = não mexer.
export function logoDoForm(form: FormData, campo: string): string | null | undefined {
  if (!form.has(campo)) return undefined;
  const v = String(form.get(campo) ?? "");
  if (!v) return null;
  if (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(v) || v.length > 1_500_000) throw new Error("Logo inválida ou grande demais.");
  return v;
}

// Logos dos impressos. Consultas separadas: se as colunas ainda não existirem no banco, só não aparece logo.
export async function carregarLogos(supabase: SupabaseClient, empresaId: string, obraId: string) {
  const [{ data: e }, { data: o }, { data: a }] = await Promise.all([
    supabase.from("empresas").select("nome, logo").eq("id", empresaId).maybeSingle(),
    supabase.from("obras").select("cliente, logo_cliente").eq("id", obraId).maybeSingle(),
    supabase.from("empresas").select("assinatura, assinatura_nome").eq("id", empresaId).maybeSingle(),
  ]);
  return {
    assinatura: { img: (a?.assinatura as string | null | undefined) ?? null, nome: (a?.assinatura_nome as string | null | undefined) ?? null } as DadosAssinatura,
    empresa: { nome: (e?.nome as string | undefined) ?? "", logo: (e?.logo as string | null | undefined) ?? null },
    cliente: { nome: (o?.cliente as string | null | undefined) ?? "", logo: (o?.logo_cliente as string | null | undefined) ?? null },
  };
}

type Lado = { nome: string; logo: string | null };
export type DadosAssinatura = { img: string | null; nome: string | null };

// Faixa com as duas logos no topo do papel: empresa à esquerda, cliente à direita.
// Sem logo cadastrada, o espaço fica reservado com o nome. Só aparece na impressão/PDF.
export function CabecalhoLogos({ logos, titulo }: { logos: { empresa: Lado; cliente: Lado }; titulo?: string }) {
  return (
    <div className="hidden items-center justify-between gap-4 border-b-2 border-amber-500 pb-2 print:flex">
      <Logo lado={logos.empresa} />
      {titulo && <p className="text-center text-sm font-bold uppercase tracking-wide">{titulo}</p>}
      <Logo lado={logos.cliente} direita />
    </div>
  );
}

function Logo({ lado, direita }: { lado: Lado; direita?: boolean }) {
  return (
    <div className={`flex h-14 w-44 items-center ${direita ? "justify-end text-right" : "justify-start"}`}>
      {lado.logo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={lado.logo} alt={lado.nome} className="max-h-full max-w-full object-contain" />
      ) : (
        <span className="text-sm font-semibold text-stone-500">{lado.nome}</span>
      )}
    </div>
  );
}
