import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

// Archivo com eixo de largura: a mesma família larga e pesada da logo Alencar Martins (títulos usam .letra-marca).
const archivo = Archivo({ variable: "--font-archivo", subsets: ["latin", "latin-ext"], axes: ["wdth"] });

export const metadata: Metadata = {
  title: "App Obra · Alencar Martins",
  description: "Gestão de custos de obras: orçamento, cronograma, lançamentos e dashboard.",
  appleWebApp: { capable: true, title: "App Obra · Alencar Martins", statusBarStyle: "black-translucent" },
};

// viewportFit "cover" + safe-area no CSS: no iPhone a barra escura vai até o topo, sem faixa branca.
export const viewport: Viewport = {
  themeColor: "#12283f",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${archivo.variable} h-full antialiased`}>
      <body className="min-h-full bg-stone-200 text-stone-900">{children}</body>
    </html>
  );
}
