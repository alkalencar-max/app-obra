import type { TipoItem } from "./orcamento.ts";

// Categorias de item (orçamento e cotações). Fica fora dos componentes "use client"
// para poder ser usada também nas páginas do servidor.
export const TIPOS_ITEM: { id: TipoItem; nome: string }[] = [
  { id: "material", nome: "Material" },
  { id: "servico", nome: "Serviço" },
  { id: "equipamento", nome: "Equipamento" },
];
