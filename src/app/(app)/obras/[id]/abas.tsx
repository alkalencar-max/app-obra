"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function Abas({ id }: { id: string }) {
  const caminho = usePathname();
  const barra = useRef<HTMLElement>(null);
  // No celular as abas rolam para o lado: deixa a aba aberta sempre à vista.
  useEffect(() => {
    const ativa = barra.current?.querySelector<HTMLElement>("[aria-current=page]");
    if (ativa && barra.current && barra.current.scrollWidth > barra.current.clientWidth) {
      barra.current.scrollLeft = ativa.offsetLeft - (barra.current.clientWidth - ativa.offsetWidth) / 2;
    }
  }, [caminho]);
  const abas = [
    { href: `/obras/${id}`, nome: "Dashboard" },
    // Mesma sequência da planilha: cabeçalho → EAP → quantitativo → empreiteiro → orçamento → cronograma...
    { href: `/obras/${id}/cabecalho`, nome: "Cabeçalho" },
    { href: `/obras/${id}/eap`, nome: "EAP" },
    { href: `/obras/${id}/quantitativo`, nome: "Quantitativo" },
    { href: `/obras/${id}/empreiteiro`, nome: "Empreiteiro" },
    { href: `/obras/${id}/orcamento`, nome: "Orçamento" },
    { href: `/obras/${id}/cronograma`, nome: "Cronograma" },
    { href: `/obras/${id}/compras`, nome: "Compras" },
    { href: `/obras/${id}/contratos`, nome: "Medições de contrato" },
    { href: `/obras/${id}/a-pagar`, nome: "A pagar" },
    { href: `/obras/${id}/lancamentos`, nome: "Lançamentos" },
    { href: `/obras/${id}/caixa`, nome: "Caixa" },
    { href: `/obras/${id}/relatorio`, nome: "Relatório" },
    { href: `/obras/${id}/apropriacoes`, nome: "Etapas e apropriações" },
  ];
  const ativa = (href: string) => (href === `/obras/${id}` ? caminho === href : caminho.startsWith(href));
  return (
    <nav ref={barra} className="relative flex gap-1 overflow-x-auto border-b-4 border-amber-500 bg-stone-900 px-2 pt-2 text-sm print:hidden">
      {abas.map((a) => (
        <Link
          key={a.href}
          href={a.href}
          aria-current={ativa(a.href) ? "page" : undefined}
          className={`whitespace-nowrap rounded-t-lg px-3 py-2 ${ativa(a.href) ? "bg-amber-500 font-semibold text-stone-950" : "text-stone-300 hover:bg-stone-700 hover:text-white"}`}
        >
          {a.nome}
        </Link>
      ))}
    </nav>
  );
}
