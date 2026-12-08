import type { SupabaseClient } from "@supabase/supabase-js";
import { garantirApropriacoes } from "@/lib/apropriacoes";
import { classificar, normalizar, type TipoItem } from "@/lib/orcamento";

// EAP base de orçamento (planilha "ORÇAMENTO GERAL DE OBRA"): etapas e itens que toda obra nova recebe.
// Os itens entram com a quantidade e o preço da planilha e ficam marcados como "preço base"
// (destacados na tela) até serem editados na obra.
type ItemBase = { descricao: string; unidade: string; custo: number; qtd: number; tipo?: TipoItem };
type EtapaBase = { nome: string; itens: ItemBase[] };

const mo = (custo: number, qtd: number, descricao = "Mão de obra empreiteiro"): ItemBase => ({ descricao, unidade: "vb", custo, qtd, tipo: "servico" });

export const EAP_BASE: EtapaBase[] = [
  { nome: "DESPESAS ADMINISTRATIVAS", itens: [
    { descricao: "Taxa condominial", unidade: "mês", custo: 1000, tipo: "servico", qtd: 12 },
    { descricao: "Contabilidade", unidade: "mês", custo: 800, tipo: "servico", qtd: 12 },
    { descricao: "Taxa de administração de obras", unidade: "mês", custo: 10000, tipo: "servico", qtd: 12 },
    { descricao: "Consumo de água, energia e internet", unidade: "mês", custo: 400, tipo: "servico", qtd: 12 },
  ] },
  { nome: "SERVIÇOS INICIAIS E PROJETOS", itens: [
    { descricao: "Sondagem do terreno", unidade: "vb", custo: 3500, tipo: "servico", qtd: 1 },
    { descricao: "Levantamento planialtimétrico", unidade: "vb", custo: 1600, tipo: "servico", qtd: 1 },
    { descricao: "Projeto arquitetônico, estrutural, hidrossanitário, elétrico, lógico e gás c/ impressões físicas", unidade: "vb", custo: 30000, tipo: "servico", qtd: 1 },
    { descricao: "Terraplanagem", unidade: "vb", custo: 10000, tipo: "servico", qtd: 1 },
    { descricao: "Barraco - madeira serrada, telhas metálicas, madeirite plastificado, hidráulica e elétrica", unidade: "vb", custo: 25000, tipo: "material", qtd: 1 },
    mo(8240.76, 1),
  ] },
  { nome: "ESTRUTURA", itens: [
    { descricao: "Execução de hélice contínua - perfuração, aço, concreto, escavadeira e bota-fora", unidade: "vb", custo: 55000, tipo: "servico", qtd: 1 },
    { descricao: "Concreto usinado c/ bomba estacionária", unidade: "m³", custo: 550, tipo: "material", qtd: 92.5 },
    { descricao: "Madeiras serradas de pinus", unidade: "m³", custo: 1200, qtd: 21.25 },
    { descricao: "Madeirite plastificado 17mm", unidade: "pc", custo: 115, qtd: 82.6446 },
    { descricao: "Aços retos", unidade: "kg", custo: 10, qtd: 6275 },
    { descricao: "Telas para lajes", unidade: "m²", custo: 50, qtd: 200 },
    { descricao: "Pregos e arames", unidade: "kg", custo: 15, qtd: 200 },
    { descricao: "Aditivo impermeabilizante para concreto", unidade: "kg", custo: 50, qtd: 277.5 },
    { descricao: "Laje vigotada H8", unidade: "m²", custo: 50, qtd: 0 },
    { descricao: "Laje vigotada H12", unidade: "m²", custo: 60, qtd: 0 },
    { descricao: "Isopor para nervuras", unidade: "pc", custo: 10, qtd: 400 },
    { descricao: "Escoras de madeira 4m", unidade: "pc", custo: 15, qtd: 238.4593 },
    { descricao: "Desmoldantes, espaçadores entre outros itens", unidade: "vb", custo: 3000, qtd: 1 },
    mo(140092.92, 1),
  ] },
  { nome: "COBERTURA", itens: [
    { descricao: "Madeira nobre para cobertura", unidade: "m³", custo: 3000, qtd: 2 },
    { descricao: "Telha de fibrocimento 6mm", unidade: "m²", custo: 30, qtd: 19.73 },
    { descricao: "Calha, rufos e pingadeiras", unidade: "vb", custo: 10000, qtd: 1 },
    mo(5493.84, 1),
  ] },
  { nome: "ALVENARIA", itens: [
    { descricao: "Tijolo 12 furos (14x19x19) - parede interna e externa", unidade: "pc", custo: 1.1, qtd: 11910.75 },
    { descricao: "Argamassa estabilizada - assentamento", unidade: "m³", custo: 470, qtd: 14.7693 },
    { descricao: "Cimento 50kg", unidade: "sc", custo: 35, qtd: 20 },
    { descricao: "Argamassa a granel - areia e cal", unidade: "m³", custo: 150, qtd: 10 },
    { descricao: "Complementos diversos (manta, argamassa AC3, ancoragem, tijolo refratário)", unidade: "vb", custo: 5000, qtd: 1 },
    mo(32963.04, 1),
  ] },
  { nome: "FASE CINZA", itens: [
    { descricao: "Cimento 50kg", unidade: "sc", custo: 35, qtd: 50 },
    { descricao: "Areia média", unidade: "m³", custo: 150, qtd: 20 },
    { descricao: "Areia grossa", unidade: "m³", custo: 150, qtd: 20 },
    { descricao: "Locação de andaimes", unidade: "vb", custo: 3000, tipo: "equipamento", qtd: 1 },
    { descricao: "Argamassa estabilizada - reboco", unidade: "m³", custo: 470, qtd: 39.0072 },
    mo(32963.04, 1, "Mão de obra empreiteiro - reboco"),
    mo(8240.76, 1, "Mão de obra empreiteiro - contrapiso"),
  ] },
  { nome: "MUROS E CALÇADAS", itens: [
    { descricao: "Materiais diversos - cimento, areia e aços", unidade: "vb", custo: 20000, tipo: "material", qtd: 1 },
    mo(10987.68, 1),
  ] },
  { nome: "INSTALAÇÕES ELÉTRICAS", itens: [
    { descricao: "Materiais diversos elétrica", unidade: "vb", custo: 20000, tipo: "material", qtd: 1 },
    mo(15000, 1, "Mão de obra instalação de acabamentos"),
    mo(16481.52, 1, "Mão de obra empreiteiro (infra)"),
  ] },
  { nome: "INSTALAÇÕES HIDROSSANITÁRIAS", itens: [
    { descricao: "Materiais diversos hidrossanitários", unidade: "vb", custo: 15000, tipo: "material", qtd: 1 },
    mo(16481.52, 1),
  ] },
  { nome: "INSTALAÇÕES GÁS E CLIMATIZAÇÃO", itens: [
    mo(10000, 1, "Mão de obra e materiais de infraestrutura de gás de cozinha e ar-condicionado"),
  ] },
  { nome: "IMPERMEABILIZAÇÃO", itens: [mo(20000, 1, "Impermeabilização - mão de obra e materiais")] },
  { nome: "REVESTIMENTO CERÂMICOS", itens: [
    { descricao: "Porcelanatos parede", unidade: "m²", custo: 100, tipo: "material", qtd: 163.8072 },
    { descricao: "Porcelanatos chão", unidade: "m²", custo: 100, tipo: "material", qtd: 196.519 },
    { descricao: "Mão de obra assentamento", unidade: "m²", custo: 80, tipo: "servico", qtd: 360.3263 },
    { descricao: "Argamassa de assentamento", unidade: "kg", custo: 1.5, tipo: "material", qtd: 3603.26 },
    { descricao: "Complementos diversos (clips, cunha, niveladores, rejunte)", unidade: "vb", custo: 3000, tipo: "material", qtd: 1 },
  ] },
  { nome: "FORROS", itens: [{ descricao: "Gesso comum - mão de obra e materiais", unidade: "m²", custo: 100, tipo: "servico", qtd: 193.43 }] },
  { nome: "REVESTIMENTO VINÍLICO E RODAPÉS", itens: [
    { descricao: "Piso vinílico - mão de obra e materiais", unidade: "m²", custo: 150, tipo: "servico", qtd: 109.59 },
    { descricao: "Rodapés", unidade: "vb", custo: 3000, tipo: "material", qtd: 1 },
  ] },
  { nome: "REVESTIMENTO EM PEDRAS NATURAIS", itens: [
    { descricao: "Pedras naturais", unidade: "m²", custo: 250, tipo: "material", qtd: 32.2663 },
    { descricao: "Assentamento pedras naturais", unidade: "m²", custo: 200, tipo: "servico", qtd: 32.2663 },
    { descricao: "Argamassa de assentamento", unidade: "kg", custo: 1.5, tipo: "material", qtd: 645.326 },
  ] },
  { nome: "REVESTIMENTO EM GRANITO", itens: [
    { descricao: "Soleiras e divisórias", unidade: "vb", custo: 15000, tipo: "material", qtd: 1 },
    mo(2746.92, 1),
  ] },
  { nome: "REVESTIMENTO - PINTURA", itens: [
    { descricao: "Materiais diversos pintura", unidade: "vb", custo: 40000, tipo: "material", qtd: 1 },
    mo(45000, 1, "Mão de obra pintura interna e externa"),
  ] },
  { nome: "REVESTIMENTOS EM MADEIRA", itens: [] },
  { nome: "ESQUADRIAS DE ALUMÍNIO", itens: [
    { descricao: "Esquadrias gerais - portas e janelas", unidade: "vb", custo: 80603.29, tipo: "material", qtd: 1 },
    { descricao: "Esquadrias especiais - brises etc", unidade: "m²", custo: 1145.45, tipo: "material", qtd: 110 },
  ] },
  { nome: "ESQUADRIAS DE MADEIRA", itens: [{ descricao: "Portas de madeira", unidade: "pc", custo: 2000, tipo: "material", qtd: 11 }] },
  { nome: "PISCINA", itens: [
    { descricao: "Materiais diversos", unidade: "vb", custo: 5000, tipo: "material", qtd: 1 },
    mo(5000, 1, "Mão de obra de instalação hidráulica e equipamentos"),
  ] },
  { nome: "PAISAGISMO", itens: [
    { descricao: "Materiais diversos jardim", unidade: "vb", custo: 10000, tipo: "material", qtd: 1 },
    mo(5000, 1, "Mão de obra jardineiro"),
  ] },
  { nome: "LOUÇAS E METAIS", itens: [{ descricao: "Materiais louças e metais", unidade: "vb", custo: 10000, tipo: "material", qtd: 1 }] },
  { nome: "SERVIÇOS FINAIS", itens: [
    { descricao: "Limpeza final de obra", unidade: "vb", custo: 4500, tipo: "servico", qtd: 1 },
    { descricao: "Caçamba de entulho", unidade: "vb", custo: 5000, tipo: "equipamento", qtd: 1 },
  ] },
  { nome: "IMPOSTOS", itens: [{ descricao: "INSS", unidade: "vb", custo: 50000, tipo: "servico", qtd: 1 }] },
];

// Completa a obra com a EAP base sem mexer no que já existe: cria as etapas que faltam (pelo nome,
// ignorando acento e espaço) e inclui em cada etapa os itens base que ela ainda não tem, marcados como preço base.
export async function aplicarEapBase(supabase: SupabaseClient, empresaId: string, obraId: string) {
  const [{ data: etapas, error: e1 }, { data: itens, error: e2 }] = await Promise.all([
    supabase.from("etapas").select("id, nome, ordem").eq("obra_id", obraId),
    supabase.from("orcamento_itens").select("etapa_id, descricao, ordem").eq("obra_id", obraId),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);

  const porNome = new Map((etapas ?? []).map((e) => [normalizar(e.nome), e.id as string]));
  let ordem = Math.max(0, ...(etapas ?? []).map((e) => Number(e.ordem)));
  const novas = EAP_BASE.filter((b) => !porNome.has(normalizar(b.nome))).map((b) => ({ empresa_id: empresaId, obra_id: obraId, nome: b.nome, ordem: ++ordem }));
  if (novas.length) {
    const { data, error } = await supabase.from("etapas").insert(novas).select("id, nome");
    if (error) throw new Error(error.message);
    for (const e of data ?? []) porNome.set(normalizar(e.nome), e.id);
  }

  const linhas = EAP_BASE.flatMap((b) => {
    const etapaId = porNome.get(normalizar(b.nome))!;
    const daEtapa = (itens ?? []).filter((i) => i.etapa_id === etapaId);
    const jaTem = new Set(daEtapa.map((i) => normalizar(i.descricao)));
    let n = Math.max(0, ...daEtapa.map((i) => Number(i.ordem)));
    return b.itens
      .filter((i) => !jaTem.has(normalizar(i.descricao)))
      .map((i) => ({
        empresa_id: empresaId, obra_id: obraId, etapa_id: etapaId, ordem: ++n,
        descricao: i.descricao, tipo: i.tipo ?? classificar(i.descricao), quantidade: i.qtd, unidade: i.unidade, custo_unitario: i.custo, preco_base: true,
      }));
  });
  if (linhas.length) {
    const { error } = await supabase.from("orcamento_itens").insert(linhas);
    if (error) throw new Error(error.message);
  }
  await garantirApropriacoes(supabase, empresaId, obraId);
  return { etapas: novas.length, itens: linhas.length };
}
