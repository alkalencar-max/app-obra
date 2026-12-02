"use client";

// Quando algo dá errado numa tela ou ação (por exemplo, colaborador tentando alterar uma área que não foi liberada).
export default function Erro({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="cartao max-w-xl space-y-3">
      <h1 className="text-lg font-bold">Não foi possível concluir</h1>
      <p className="text-sm text-stone-600">
        Se você é colaborador, talvez essa parte não esteja liberada para você. Peça ao administrador para conferir as suas permissões em Usuários.
      </p>
      <button className="botao" onClick={() => reset()}>Tentar de novo</button>
    </div>
  );
}
