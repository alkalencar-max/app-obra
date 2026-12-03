"use server";

import Anthropic from "@anthropic-ai/sdk";
import { exigirEmpresa } from "@/lib/sessao";
import { extrairFornecedor, extrairItens, extrairTotais, type ItemLido } from "@/lib/extrair-itens";
import { textoPdfServidor } from "@/lib/texto-pdf-servidor";

export type LeituraLista = {
  erro?: string;
  // true quando não há chave da IA: o navegador lê o arquivo de graça (texto do PDF ou OCR).
  semIA?: boolean;
  fornecedor?: string | null;
  itens?: ItemLido[];
  frete?: number;
  desconto?: number;
};

const TIPOS: Record<string, "image/jpeg" | "image/png" | "image/webp"> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
};

const ESQUEMA = {
  type: "object",
  properties: {
    fornecedor: { type: ["string", "null"], description: "Nome da empresa que fez a cotação/orçamento (razão social/nome fantasia do cabeçalho, nunca o cliente nem o vendedor). null se não aparecer ou em lista de pedido da obra (WhatsApp)." },
    frete: { type: "number", description: "Frete/entrega/taxa de entrega da cotação em reais (inclua itens de frete como 'FR. KG.'). 0 se não houver." },
    desconto: { type: "number", description: "Desconto total da cotação em reais (soma dos descontos dos itens e do total). 0 se não houver." },
    itens: {
      type: "array",
      items: {
        type: "object",
        properties: {
          descricao: { type: "string", description: "Descrição do item, como aparece, sem quantidade nem preço" },
          quantidade: { type: ["number", "null"], description: "Quantidade pedida/cotada" },
          unidade: { type: ["string", "null"], description: "Unidade abreviada em maiúsculas: UN, SC, M, M², M³, KG, L, CX, BR, RL, PC, VB, DIA, MES, H..." },
          valor_unitario: { type: ["number", "null"], description: "Preço unitário em reais, se houver" },
          tipo: { type: "string", enum: ["material", "servico", "equipamento"], description: "material, servico (mão de obra, empreitada, frete de serviço) ou equipamento (locação/aluguel de máquina, andaime, caçamba)" },
        },
        required: ["descricao", "quantidade", "unidade", "valor_unitario", "tipo"],
        additionalProperties: false,
      },
    },
  },
  required: ["fornecedor", "frete", "desconto", "itens"],
  additionalProperties: false,
} as const;

// Lê a lista de itens de uma cotação de fornecedor (PDF/foto) ou de um print do WhatsApp com o Claude.
// Sem chave da IA, devolve semIA e a leitura é feita no navegador.
export async function lerListaItens(form: FormData): Promise<LeituraLista> {
  await exigirEmpresa();
  const arquivo = form.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o PDF, a foto ou o print." };
  const ehPdf = arquivo.type === "application/pdf" || (!arquivo.type && /\.pdf$/i.test(arquivo.name));
  if (!ehPdf && !TIPOS[arquivo.type]) return { erro: "Envie um PDF ou uma imagem (JPG/PNG)." };
  const bruto = new Uint8Array(await arquivo.arrayBuffer());

  // PDF com texto: lê no servidor, sem IA (o navegador do celular nem sempre consegue abrir PDF).
  // Com chave da IA, só usa este resultado se a IA falhar.
  const lerPdfAqui = async (): Promise<LeituraLista> => {
    try {
      const texto = await textoPdfServidor(bruto.slice());
      if (texto.replace(/\s/g, "").length < 20) return { semIA: true }; // PDF escaneado: OCR no navegador
      const { itens, totais } = extrairTotais(texto, extrairItens(texto));
      return { fornecedor: itens.some((i) => i.valor_unitario != null) ? extrairFornecedor(texto) : null, itens, ...totais };
    } catch (e) {
      console.error("textoPdfServidor", e);
      return { semIA: true };
    }
  };
  if (!process.env.ANTHROPIC_API_KEY) return ehPdf ? lerPdfAqui() : { semIA: true };

  const bytes = Buffer.from(bruto).toString("base64");
  const anexo: Anthropic.Beta.BetaContentBlockParam = ehPdf
    ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: bytes } }
    : { type: "image", source: { type: "base64", media_type: TIPOS[arquivo.type], data: bytes } };

  try {
    const client = new Anthropic();
    const resposta = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: ESQUEMA } },
      messages: [
        {
          role: "user",
          content: [
            anexo,
            {
              type: "text",
              text:
                "Este arquivo é de uma obra no Brasil: ou a cotação/orçamento de um fornecedor, ou o print de uma conversa de WhatsApp com a lista de materiais/serviços que a obra pediu. " +
                "Liste todos os itens pedidos ou cotados, na ordem, com quantidade e preço unitário nas colunas certas (confira: quantidade × unitário = total do item). " +
                "Frete (inclusive linhas como 'FR. KG. INT.') e descontos não são itens: informe-os em frete e desconto. Ignore totais, impostos, saudações e mensagens que não são itens. " +
                "Classifique cada item como material, servico ou equipamento. Use null no que não aparecer.",
            },
          ],
        },
      ],
    });
    if (resposta.stop_reason === "refusal") return ehPdf ? lerPdfAqui() : { erro: "Não consegui ler este arquivo. Digite os itens à mão." };
    const texto = resposta.content.find((b) => b.type === "text");
    const lido = JSON.parse(texto && texto.type === "text" ? texto.text : "{}") as { fornecedor: string | null; frete?: number; desconto?: number; itens: ItemLido[] };
    if (!lido.itens?.length && ehPdf) return lerPdfAqui();
    return {
      fornecedor: lido.fornecedor?.trim().toUpperCase() || null,
      frete: lido.frete ?? 0,
      desconto: lido.desconto ?? 0,
      itens: (lido.itens ?? []).map((i) => ({ ...i, descricao: i.descricao.trim().toUpperCase(), unidade: i.unidade?.trim().toUpperCase() || null })),
    };
  } catch (e) {
    console.error("lerListaItens", e);
    return ehPdf ? lerPdfAqui() : { semIA: true };
  }
}
