-- Medições de contrato (boletins do empreiteiro) também passam pela aprovação do administrador,
-- como as cotações e os pedidos: o que o colaborador faz fica "aguardando aprovação", sai sem assinatura
-- no PDF e não pode ser lançado em A pagar até o administrador aprovar.
-- As medições que já existiam ficam aguardando aprovação (pedido do Alencar em 16/12/2026).
-- Idempotente: pode rodar mais de uma vez.

alter table public.contrato_medicoes add column if not exists criado_por uuid references auth.users (id) on delete set null;
alter table public.contrato_medicoes add column if not exists aprovado_por uuid references auth.users (id) on delete set null;
alter table public.contrato_medicoes add column if not exists aprovado_em timestamptz;

-- Só na primeira vez: todas as medições já feitas vão para a fila de aprovação.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'contrato_medicoes_aprovacao') then
    update public.contrato_medicoes set aprovado_em = null, aprovado_por = null;
  end if;
end;
$$;

-- Regras no banco:
--  * medição criada pelo administrador já nasce aprovada; pelo colaborador, aguardando aprovação;
--  * só o administrador aprova;
--  * colaborador mudou período, observação ou desconto de medição aprovada: volta a aguardar;
--  * colaborador não lança em A pagar medição sem aprovação.
create or replace function public.controlar_aprovacao_medicao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean;
  v_fora text[] := array['lancamento_id', 'aprovado_em', 'aprovado_por', 'criado_por', 'created_at'];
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

drop trigger if exists contrato_medicoes_aprovacao on public.contrato_medicoes;
create trigger contrato_medicoes_aprovacao before insert or update on public.contrato_medicoes
for each row execute function public.controlar_aprovacao_medicao();

-- Colaborador mudou quantidades de uma medição aprovada: volta a aguardar aprovação.
-- Salvar sem mudar nada (a tela regrava todas as linhas) não tira a aprovação.
create or replace function public.medicao_alterada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_med uuid;
  v_empresa uuid;
begin
  if auth.uid() is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and to_jsonb(new) = to_jsonb(old) then
    return null;
  end if;
  if tg_op = 'DELETE' then
    v_med := old.medicao_id;
    v_empresa := old.empresa_id;
  else
    v_med := new.medicao_id;
    v_empresa := new.empresa_id;
  end if;
  if public.sou_admin(v_empresa) then
    return null;
  end if;
  update public.contrato_medicoes set aprovado_em = null, aprovado_por = null
  where id = v_med and aprovado_em is not null;
  return null;
end;
$$;

drop trigger if exists contrato_medicao_itens_aprovacao on public.contrato_medicao_itens;
create trigger contrato_medicao_itens_aprovacao after insert or update or delete on public.contrato_medicao_itens
for each row execute function public.medicao_alterada();
