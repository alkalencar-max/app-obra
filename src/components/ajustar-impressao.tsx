"use client";

import { useEffect } from "react";

// Impressão / PDF sem quebra no meio dos relatórios e sem páginas em branco. Vale para todos os relatórios do app.
//
// Na hora de imprimir (botão "Imprimir / PDF" ou Ctrl+P) a página é montada como sai no papel
// (classe .modo-impressao, que liga os estilos print: e põe a largura da folha A4) e cada bloco
// (cartão, section, bloco marcado com break-inside-avoid) é medido:
// - cabe na folha: fica inteiro na mesma página (se não couber no resto da página, vai inteiro para a próxima);
// - é mais alto ou mais largo que a folha: é reduzido (zoom) até caber inteiro numa página;
// - só se tiver de ficar menor que ESCALA_MINIMA (ilegível, ex.: lista com centenas de linhas) ele quebra,
//   e mesmo assim os blocos de dentro e as linhas das tabelas não são cortadas e o cabeçalho da tabela se repete.
// Dentro de .uma-pagina (ex.: dashboard) cada relatório fica sempre numa página só, reduzindo mais se preciso.
const ESCALA_MINIMA = 0.55;
const ESCALA_MINIMA_UMA_PAGINA = 0.3;
// Folga para o arredondamento do zoom no navegador (sem ela sobrava uma linha na página seguinte).
const FOLGA = 0.96;
const PX_POR_MM = 96 / 25.4;

type Folha = { largura: number; altura: number };

// A4 em pé com margem de 12 mm (globals.css) ou deitada, quando o relatório pede (<style> com @page landscape).
function folhaDaPagina(): Folha {
  let deitada = false;
  let margem = 12;
  document.querySelectorAll("style").forEach((s) => {
    const m = /@page\s*\{[^}]*landscape[^}]*\}/.exec(s.textContent ?? "");
    if (m) {
      deitada = true;
      const mg = /margin:\s*([\d.]+)mm/.exec(m[0]);
      if (mg) margem = Number(mg[1]);
    }
  });
  const [l, a] = deitada ? [297, 210] : [210, 297];
  // Uma pequena folga para arredondamentos do navegador.
  return { largura: Math.floor((l - 2 * margem) * PX_POR_MM) - 2, altura: Math.floor((a - 2 * margem) * PX_POR_MM) - 6 };
}

const SELETOR_BLOCO = ".cartao, section, [class*='break-inside-avoid']";

function visivel(el: HTMLElement) {
  return el.offsetParent !== null || getComputedStyle(el).position === "fixed";
}

export function AjustarImpressao() {
  useEffect(() => {
    const html = document.documentElement;
    const ajustados: { el: HTMLElement; zoom: string }[] = [];
    const livres: HTMLElement[] = [];
    let ativo = false;

    // Mede todos os blocos do mesmo nível antes de mudar algum (lado a lado numa grade a altura de um
    // depende do outro) e depois aplica a redução de cada um.
    const ajustar = (blocos: HTMLElement[], folha: Folha) => {
      const medidas = blocos.map((b) => ({
        b,
        altura: b.offsetHeight,
        largura: Math.max(b.scrollWidth, b.offsetWidth),
      }));
      for (const { b: bloco, altura, largura } of medidas) {
        if (!altura) continue;
        const porAltura = (folha.altura * FOLGA) / altura;
        const porLargura = folha.largura / largura;
        const escala = Math.min(1, porAltura, porLargura);
        if (escala >= 1) continue; // cabe como está
        const minima = bloco.closest(".uma-pagina") ? ESCALA_MINIMA_UMA_PAGINA : ESCALA_MINIMA;
        if (escala >= minima) {
          ajustados.push({ el: bloco, zoom: bloco.style.zoom });
          bloco.style.zoom = String(Math.floor(escala * 1000) / 1000);
          continue;
        }
        // Grande demais para uma página legível: pode quebrar entre partes, mas nunca cortado de lado.
        bloco.classList.add("quebra-livre");
        livres.push(bloco);
        if (porLargura < 1) {
          ajustados.push({ el: bloco, zoom: bloco.style.zoom });
          bloco.style.zoom = String(Math.max(0.4, Math.floor(porLargura * 1000) / 1000));
        }
        ajustar(filhosDiretos(bloco), folha);
      }
    };

    // Blocos de dentro deste que não estão dentro de outro bloco intermediário.
    const filhosDiretos = (raiz: HTMLElement | Document) =>
      Array.from((raiz as ParentNode).querySelectorAll<HTMLElement>(SELETOR_BLOCO)).filter((el) => {
        if (!visivel(el)) return false;
        let p = el.parentElement;
        while (p && p !== raiz) {
          if (p.matches(SELETOR_BLOCO)) return false;
          p = p.parentElement;
        }
        return true;
      });

    const antes = () => {
      if (ativo) return;
      ativo = true;
      const folha = folhaDaPagina();
      html.classList.add("modo-impressao");
      html.style.setProperty("--largura-folha", `${folha.largura}px`);
      ajustar(filhosDiretos(document), folha);
    };
    const depois = () => {
      if (!ativo) return;
      ativo = false;
      ajustados.splice(0).reverse().forEach(({ el, zoom }) => (el.style.zoom = zoom));
      livres.splice(0).forEach((el) => el.classList.remove("quebra-livre"));
      html.classList.remove("modo-impressao");
      html.style.removeProperty("--largura-folha");
    };
    window.addEventListener("beforeprint", antes);
    window.addEventListener("afterprint", depois);
    return () => {
      window.removeEventListener("beforeprint", antes);
      window.removeEventListener("afterprint", depois);
    };
  }, []);
  return null;
}
