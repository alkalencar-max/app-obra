-- Medição de contrato que já está no financeiro por fora (lançada à mão ou importada da planilha):
-- marcada aqui, ela sai da lista "Medições de contrato para confirmar" de A pagar sem gerar outro lançamento.
-- As medições feitas antes de 16/12/2026 já entram marcadas (histórico importado, pago pelos lançamentos da obra).
-- Idempotente.

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'contrato_medicoes' and column_name = 'ja_no_financeiro') then
    alter table public.contrato_medicoes add column ja_no_financeiro boolean not null default false;
    update public.contrato_medicoes set ja_no_financeiro = true
    where lancamento_id is null and created_at < '2026-12-16';
  end if;
end;
$$;

-- Marcar "já está no financeiro" não tira a aprovação.
create or replace function public.controlar_aprovacao_medicao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean;
  v_fora text[] := array['lancamento_id', 'ja_no_financeiro', 'aprovado_em', 'aprovado_por', 'criado_por', 'created_at'];
begin
  if auth.uid() is null then
    return new; -- SQL Editor / manutenção
  end if;
  v_admin := public.sou_admin(new.empresa_id);

  if tg_op = 'INSERT' then
    new.criado_por := auth.uid();
    if v_admin then
      new.aprovado_por := auth.uid();
      new.aprovado_em := now();
    else
      new.aprovado_por := null;
      new.aprovado_em := null;
    end if;
    return new;
  end if;

  new.criado_por := old.criado_por;

  if new.aprovado_em is distinct from old.aprovado_em or new.aprovado_por is distinct from old.aprovado_por then
    if new.aprovado_em is not null then
      if not v_admin then
        raise exception 'Só o administrador pode aprovar.';
      end if;
      new.aprovado_por := auth.uid();
    else
      new.aprovado_por := null;
    end if;
  end if;

  if not v_admin and new.lancamento_id is not null and old.lancamento_id is null and new.aprovado_em is null then
    raise exception 'A medição ainda não foi aprovada pelo administrador: só pode ir para A pagar depois da aprovação.';
  end if;

  if not v_admin and new.aprovado_em is not null
     and (to_jsonb(new) - v_fora) is distinct from (to_jsonb(old) - v_fora) then
    new.aprovado_em := null;
    new.aprovado_por := null;
  end if;
  return new;
end;
$$;
