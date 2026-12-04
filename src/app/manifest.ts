import type { MetadataRoute } from "next";

// Permite "Adicionar à Tela de Início" no iPhone/Android: abre em tela cheia, com ícone próprio.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "App Obra · Alencar Martins",
    short_name: "App Obra · Alencar Martins",
    description: "Gestão de obras: orçamento, cronograma, compras, contas a pagar e relatórios.",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f6f8fa",
    theme_color: "#12283f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
