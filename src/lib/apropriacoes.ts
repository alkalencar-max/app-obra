import type { SupabaseClient } from "@supabase/supabase-js";

// Toda etapa do orçamento precisa de ao menos uma apropriação ligada a ela, senão ela não aparece
// para escolher em cotações e lançamentos. Cria a que faltar, com o mesmo nome da etapa.
export async function garantirApropriacoes(supabase: SupabaseClient, empresaId: string, obraId: string) {
  const [{ data: etapas }, { data: apropriacoes }] = await Promise.all([
    supabase.from("etapas").select("id, nome").eq("obra_id", obraId),
    supabase.from("apropriacoes").select("etapa_id").eq("obra_id", obraId),
  ]);
  const ligadas = new Set((apropriacoes ?? []).map((a) => a.etapa_id));
  const faltando = (etapas ?? []).filter((e) => !ligadas.has(e.id));
  if (!faltando.length) return;
  await supabase.from("apropriacoes").upsert(
    faltando.map((e) => ({ empresa_id: empresaId, obra_id: obraId, nome: e.nome, etapa_id: e.id })),
    { onConflict: "obra_id,nome", ignoreDuplicates: true },
  );
}
