"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { reduzirFoto } from "@/lib/ler-comprovante-local";
import { TIPOS_TRANSFERENCIA } from "@/lib/caixa";
import { definirAcumulado, informarSaldoBanco, salvarTransferencia, type EstadoCaixa } from "./acoes";

const hoje = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

function Retorno({ estado, ok }: { estado: EstadoCaixa; ok: string }) {
  if (estado.erro) return <span className="text-sm text-red-600">{estado.erro}</span>;
  if (estado.ok) return <span className="text-sm text-emerald-700">{ok}</span>;
  return null;
}

// O colaborador informa o saldo do extrato do banco no dia, com o print.
export function FormSaldoBanco({ obraId, medicaoPadrao }: { obraId: string; medicaoPadrao: number | null }) {
  const [estado, acao, salvando] = useActionState<EstadoCaixa, FormData>(informarSaldoBanco.bind(null, obraId), {});
  const [preparando, setPreparando] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (estado.ok) form.current?.reset();
  }, [estado.ok]);

  return (
    <form
      ref={form}
      className="cartao grid gap-3 sm:grid-cols-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const dados = new FormData(e.currentTarget);
        const arquivo = dados.get("print");
        setPreparando(true);
        if (arquivo instanceof File && arquivo.size > 0) dados.set("print", await reduzirFoto(arquivo));
        setPreparando(false);
        startTransition(() => acao(dados));
      }}
    >
      <h2 className="sm:col-span-4">Informar saldo do banco</h2>
      <p className="text-sm text-stone-600 sm:col-span-4">
        Abra o extrato no app do banco, anote o saldo do dia e anexe o print. O app compara com o saldo calculado pelos lançamentos.
      </p>
      <div>
        <label className="rotulo" htmlFor="sb-data">Data do extrato</label>
        <input className="campo" id="sb-data" name="data" type="date" defaultValue={hoje()} required />
      </div>
      <div>
        <label className="rotulo" htmlFor="sb-saldo">Saldo no banco (R$)</label>
        <input className="campo" id="sb-saldo" name="saldo" inputMode="decimal" placeholder="0,00 (use - se negativo)" required />
      </div>
      <div>
        <label className="rotulo" htmlFor="sb-medicao">Nº medição</label>
        <input className="campo" id="sb-medicao" name="medicao" inputMode="numeric" defaultValue={medicaoPadrao ?? ""} />
      </div>
      <div>
        <label className="rotulo" htmlFor="sb-print">Print do extrato</label>
        <input className="campo !py-1.5 text-sm" id="sb-print" name="print" type="file" accept="image/*,application/pdf" required />
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="sb-obs">Obs</label>
        <input className="campo" id="sb-obs" name="obs" />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <button className="botao" disabled={salvando || preparando}>{salvando || preparando ? "Enviando…" : "Informar saldo"}</button>
        <Retorno estado={estado} ok="Saldo informado!" />
      </div>
    </form>
  );
}

// Transferência: entra no saldo do caixa, mas não no custo da obra.
export function FormTransferencia({ obraId }: { obraId: string }) {
  const [estado, acao, salvando] = useActionState<EstadoCaixa, FormData>(salvarTransferencia.bind(null, obraId), {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!estado.ok || !form.current) return;
    for (const campo of ["valor", "descricao", "obs"]) {
      const el = form.current.elements.namedItem(campo) as HTMLInputElement | null;
      if (el) el.value = "";
    }
  }, [estado.ok]);

  return (
    <form ref={form} action={acao} className="cartao grid gap-3 sm:grid-cols-6">
      <h2 className="sm:col-span-6">Nova transferência</h2>
      <p className="text-sm text-stone-600 sm:col-span-6">
        Dinheiro que entra ou sai da conta sem ser custo da obra: entre caixas e obras, pessoal, aporte de investidor, empréstimo.
        Conta para o saldo do banco, mas fica fora do custo, do R$/m² e dos relatórios.
      </p>
      <div>
        <label className="rotulo" htmlFor="tr-sentido">Sentido</label>
        <select className="campo" id="tr-sentido" name="sentido" defaultValue="entrada">
          <option value="entrada">Entrada (+)</option>
          <option value="saida">Saída (−)</option>
        </select>
      </div>
      <div>
        <label className="rotulo" htmlFor="tr-data">Data</label>
        <input className="campo" id="tr-data" name="data" type="date" defaultValue={hoje()} required />
      </div>
      <div>
        <label className="rotulo" htmlFor="tr-valor">Valor (R$)</label>
        <input className="campo" id="tr-valor" name="valor" inputMode="decimal" placeholder="0,00" required />
      </div>
      <div className="sm:col-span-3">
        <label className="rotulo" htmlFor="tr-tipo">Tipo</label>
        <select className="campo" id="tr-tipo" name="tipo" defaultValue="entre_contas">
          {TIPOS_TRANSFERENCIA.map((t) => <option key={t.valor} value={t.valor}>{t.nome}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <label className="rotulo" htmlFor="tr-conta">Conta / origem ou destino</label>
        <input className="campo" id="tr-conta" name="conta" placeholder="ex.: C6BANK, NUBANK, OBRA ÉVORA" />
      </div>
      <div className="sm:col-span-4">
        <label className="rotulo" htmlFor="tr-descricao">Descrição</label>
        <input className="campo" id="tr-descricao" name="descricao" placeholder="ex.: TRANSF. ENTRE CONTAS" required />
      </div>
      <div className="sm:col-span-4">
        <label className="rotulo" htmlFor="tr-obs">Obs</label>
        <input className="campo" id="tr-obs" name="obs" />
      </div>
      <div className="flex flex-wrap items-end gap-3 sm:col-span-2">
        <button className="botao" disabled={salvando}>{salvando ? "Salvando…" : "Lançar transferência"}</button>
        <Retorno estado={estado} ok="Lançada!" />
      </div>
    </form>
  );
}

// Acumulado anterior: só o administrador. Depois de definido fica travado; alterar pede confirmação e fica registrado.
export function FormAcumulado({ obraId, atual, definido }: { obraId: string; atual: number; definido: boolean }) {
  const [estado, acao, salvando] = useActionState<EstadoCaixa, FormData>(definirAcumulado.bind(null, obraId), {});
  return (
    <form action={acao} className="grid gap-2 sm:grid-cols-[1fr_auto]">
      <div>
        <label className="rotulo" htmlFor="ac-valor">{definido ? "Novo valor do acumulado anterior (R$)" : "Acumulado anterior (R$)"}</label>
        <input className="campo" id="ac-valor" name="acumulado" inputMode="decimal" defaultValue={definido ? String(atual).replace(".", ",") : ""} placeholder="0,00 (use - se negativo)" required />
      </div>
      <div className="flex items-end">
        <button className="botao" disabled={salvando}>{salvando ? "Salvando…" : definido ? "Alterar" : "Definir"}</button>
      </div>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="confirmo" value="sim" required className="mt-1" />
        <span>Confirmo: este valor corrige o saldo inicial do caixa e muda a prova real de todas as datas. A alteração fica registrada com meu usuário e a hora.</span>
      </label>
      <div className="sm:col-span-2"><Retorno estado={estado} ok="Acumulado anterior gravado." /></div>
    </form>
  );
}
