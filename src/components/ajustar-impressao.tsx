"use client";

import { useEffect } from "react";

// Impressão / PDF sem páginas em branco: cartões e blocos pequenos continuam inteiros na mesma página,
// mas um bloco alto (mais de ~meia página) pode quebrar, em vez de pular inteiro para a próxima página
// e deixar a anterior quase vazia. Vale para todos os relatórios e PDFs do app.
const ALTURA_MAXIMA = 450; // px de tela; meia página A4 deitada tem uns 360px e em pé uns 520px

export function AjustarImpressao() {
  useEffect(() => {
    const marcados: HTMLElement[] = [];
    const antes = () => {
      document.querySelectorAll<HTMLElement>(".cartao, section, [class*='break-inside-avoid']").forEach((el) => {
        if (el.offsetHeight > ALTURA_MAXIMA) {
          el.classList.add("quebra-livre");
          marcados.push(el);
        }
      });
    };
    const depois = () => {
      marcados.splice(0).forEach((el) => el.classList.remove("quebra-livre"));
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
