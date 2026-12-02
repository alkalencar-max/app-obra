-- Usuários da empresa: o administrador (master) convida colaboradores e escolhe o que cada um pode alterar.
-- Cotações e pedidos feitos por colaborador ficam "aguardando aprovação" até o administrador aprovar;
-- só depois de aprovados saem com a assinatura no PDF.
--
-- Áreas de permissão (membros.permissoes):
--   orcamento   etapas, itens do orçamento e apropriações
--   compras     cotações, mapa, pedidos de compra (e as parcelas a pagar geradas pelo pedido)
--   lancamentos lançamentos, A pagar e pagamentos
--   contratos   contratos do empreiteiro e medições
--   cronograma  cronograma físico-financeiro
-- Todo membro continua vendo os dados da empresa; o administrador pode tudo.
-- Tudo aqui é idempotente: pode rodar mais de uma vez.

-- ---------------------------------------------------------------------------
-- Papéis e permissões
-- ---------------------------------------------------------------------------

alter table public.membros drop constraint if exists membros_papel_check;
alter table public.membros add constraint membros_papel_check
  check (papel in ('admin', 'colaborador', 'engenheiro', 'comprador', 'campo'));
alter table public.membros add column if not exists permissoes text[] not null default '{}';
alter table public.membros add column if not exists email text;

update public.membros m set email = u.email
from auth.users u
where u.id = m.user_id and m.email is null;

-- O usuário logado é administrador desta empresa?
create or replace function public.sou_admin(p_empresa uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.membros
    where empresa_id = p_empresa and user_id = auth.uid() and papel = 'admin'
  )
$$;

-- O usuário logado pode alterar alguma destas áreas nesta empresa? (administrador pode tudo)
create or replace function public.posso(p_empresa uuid, p_areas text[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.membros
    where empresa_id = p_empresa and user_id = auth.uid() and (papel = 'admin' or permissoes && p_areas)
  )
$$;

revoke execute on function public.sou_admin(uuid) from public, anon;
revoke execute on function public.posso(uuid, text[]) from public, anon;
grant execute on function public.sou_admin(uuid) to authenticated;
grant execute on function public.posso(uuid, text[]) to authenticated;

-- Membros: só o administrador muda permissões ou remove alguém, e nunca a si mesmo.
-- Ninguém entra como membro direto pela API: só por criar_empresa ou aceitar_convite.
revoke insert, update on public.membros from authenticated;
grant update (permissoes) on public.membros to authenticated;

drop policy if exists membros_update on public.membros;
drop policy if exists membros_delete on public.membros;
create policy membros_update on public.membros for update to authenticated
  using (public.sou_admin(empresa_id) and user_id <> auth.uid())
  with check (public.sou_admin(empresa_id) and user_id <> auth.uid());
create policy membros_delete on public.membros for delete to authenticated
  using (public.sou_admin(empresa_id) and user_id <> auth.uid());

drop policy if exists empresas_update on public.empresas;
create policy empresas_update on public.empresas for update to authenticated
  using (public.sou_admin(id)) with check (public.sou_admin(id));

-- ---------------------------------------------------------------------------
-- Convites: o administrador cadastra o e-mail; quando a pessoa cria a conta com esse e-mail
-- (e confirma), ela entra na empresa como colaborador com as permissões escolhidas.
-- ---------------------------------------------------------------------------

create table if not exists public.convites (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%@%'),
  permissoes text[] not null default '{}',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (empresa_id, email)
);

alter table public.convites enable row level security;
drop policy if exists convites_admin on public.convites;
create policy convites_admin on public.convites for all to authenticated
  using (public.sou_admin(empresa_id)) with check (public.sou_admin(empresa_id));
grant select, insert, update, delete on public.convites to authenticated;

create or replace function public.aceitar_convite()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_conv public.convites;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;

  -- Só vale e-mail confirmado: ninguém entra na empresa digitando o e-mail de outra pessoa.
  select lower(email) into v_email from auth.users where id = auth.uid() and email_confirmed_at is not null;
  if v_email is null then
    return null;
  end if;

  select * into v_conv from public.convites where email = v_email order by created_at limit 1;
  if not found then
    return null;
  end if;

  insert into public.membros (empresa_id, user_id, papel, permissoes, email)
  values (v_conv.empresa_id, auth.uid(), 'colaborador', v_conv.permissoes, v_email)
  on conflict (empresa_id, user_id) do nothing;
  delete from public.convites where empresa_id = v_conv.empresa_id and email = v_email;
  return v_conv.empresa_id;
end;
$$;

revoke execute on function public.aceitar_convite() from public, anon;
grant execute on function public.aceitar_convite() to authenticated;

-- Quem cria a empresa já fica com o e-mail guardado na lista de usuários.
create or replace function public.guardar_email_membro()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is null then
    select email into new.email from auth.users where id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists membros_email on public.membros;
create trigger membros_email before insert on public.membros
for each row execute function public.guardar_email_membro();

-- ---------------------------------------------------------------------------
-- Regras de acesso: todo membro lê; para gravar precisa da permissão da área.
-- ---------------------------------------------------------------------------

do $$
declare
  r record;
  v_cond text;
begin
  for r in
    select * from (values
      ('obras', null::text[]),
      ('grupos', null),
      ('etapas', array['orcamento']),
      ('orcamento_itens', array['orcamento']),
      ('apropriacoes', array['orcamento', 'lancamentos']),
      ('fornecedores', array['compras', 'lancamentos', 'contratos']),
      ('cronograma', array['cronograma']),
      ('medicoes', array['lancamentos', 'contratos']),
      ('cotacoes', array['compras']),
      ('cotacao_itens', array['compras']),
      ('cotacao_propostas', array['compras']),
      ('cotacao_precos', array['compras']),
      ('pedidos', array['compras']),
      ('contratos', array['contratos']),
      ('contrato_itens', array['contratos']),
      ('contrato_medicoes', array['contratos']),
      ('contrato_medicao_itens', array['contratos'])
    ) as t (tabela, areas)
  loop
    v_cond := case
      when r.areas is null then 'public.sou_admin(empresa_id)'
      else format('public.posso(empresa_id, %L::text[])', r.areas)
    end;
    execute format('drop policy if exists %I on public.%I', r.tabela || '_all', r.tabela);
    execute format('drop policy if exists %I on public.%I', r.tabela || '_ler', r.tabela);
    execute format('drop policy if exists %I on public.%I', r.tabela || '_incluir', r.tabela);
    execute format('drop policy if exists %I on public.%I', r.tabela || '_alterar', r.tabela);
    execute format('drop policy if exists %I on public.%I', r.tabela || '_excluir', r.tabela);
    execute format(
      'create policy %I on public.%I for select to authenticated using (empresa_id in (select public.minhas_empresas()))',
      r.tabela || '_ler', r.tabela);
    execute format('create policy %I on public.%I for insert to authenticated with check (%s)', r.tabela || '_incluir', r.tabela, v_cond);
    execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', r.tabela || '_alterar', r.tabela, v_cond, v_cond);
    execute format('create policy %I on public.%I for delete to authenticated using (%s)', r.tabela || '_excluir', r.tabela, v_cond);
  end loop;
end;
$$;

-- Lançamentos: quem tem "lancamentos" mexe em tudo; quem tem só "compras" mexe nas parcelas dos pedidos
-- (o pedido gera as parcelas a pagar), mas não marca pagamento nem apaga o que já foi pago.
drop policy if exists lancamentos_all on public.lancamentos;
drop policy if exists lancamentos_ler on public.lancamentos;
drop policy if exists lancamentos_incluir on public.lancamentos;
drop policy if exists lancamentos_alterar on public.lancamentos;
drop policy if exists lancamentos_excluir on public.lancamentos;
create policy lancamentos_ler on public.lancamentos for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy lancamentos_incluir on public.lancamentos for insert to authenticated
  with check (public.posso(empresa_id, array['lancamentos']) or (pedido_id is not null and public.posso(empresa_id, array['compras'])));
create policy lancamentos_alterar on public.lancamentos for update to authenticated
  using (public.posso(empresa_id, array['lancamentos']) or (pedido_id is not null and public.posso(empresa_id, array['compras'])))
  with check (public.posso(empresa_id, array['lancamentos', 'compras']));
create policy lancamentos_excluir on public.lancamentos for delete to authenticated
  using (public.posso(empresa_id, array['lancamentos'])
    or (pedido_id is not null and status = 'a_pagar' and public.posso(empresa_id, array['compras'])));

create or replace function public.proteger_pagamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or public.posso(new.empresa_id, array['lancamentos']) then
    return new;
  end if;
  if (tg_op = 'INSERT' and new.status = 'pago')
     or (tg_op = 'UPDATE' and (new.status is distinct from old.status or (old.status = 'pago' and new.valor is distinct from old.valor))) then
    raise exception 'Você não tem permissão para registrar ou alterar pagamentos. Peça ao administrador.';
  end if;
  return new;
end;
$$;

drop trigger if exists lancamentos_proteger_pagamento on public.lancamentos;
create trigger lancamentos_proteger_pagamento before insert or update on public.lancamentos
for each row execute function public.proteger_pagamento();

-- ---------------------------------------------------------------------------
-- Aprovação de cotações e pedidos
-- ---------------------------------------------------------------------------

alter table public.cotacoes add column if not exists criado_por uuid references auth.users (id) on delete set null;
alter table public.cotacoes add column if not exists aprovado_por uuid references auth.users (id) on delete set null;
alter table public.cotacoes add column if not exists aprovado_em timestamptz;
alter table public.pedidos add column if not exists criado_por uuid references auth.users (id) on delete set null;
alter table public.pedidos add column if not exists aprovado_por uuid references auth.users (id) on delete set null;
alter table public.pedidos add column if not exists aprovado_em timestamptz;

-- O que já existe foi feito pelo administrador: conta como aprovado (só na primeira vez que este SQL roda).
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'cotacoes_aprovacao') then
    update public.cotacoes c set aprovado_em = now(), aprovado_por = (
      select m.user_id from public.membros m where m.empresa_id = c.empresa_id and m.papel = 'admin' order by m.created_at limit 1)
    where c.aprovado_em is null;
    update public.pedidos p set aprovado_em = now(), aprovado_por = (
      select m.user_id from public.membros m where m.empresa_id = p.empresa_id and m.papel = 'admin' order by m.created_at limit 1)
    where p.aprovado_em is null;
  end if;
end;
$$;

-- Regras, valendo no banco (não dá para burlar pela tela):
--  * o que o administrador cria já nasce aprovado; o que o colaborador cria nasce aguardando aprovação;
--  * pedido gerado de uma cotação aprovada já sai aprovado;
--  * só o administrador aprova;
--  * se o colaborador mudar algo que sai no impresso depois de aprovado, volta a aguardar aprovação.
create or replace function public.controlar_aprovacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin boolean;
  v_fora text[] := array['status', 'recebido_em', 'nota_fiscal', 'aprovado_em', 'aprovado_por', 'criado_por', 'created_at'];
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
    elsif tg_table_name = 'pedidos' then
      select c.aprovado_por, case when c.aprovado_em is not null then now() end
      into new.aprovado_por, new.aprovado_em
      from public.cotacoes c
      where c.id = new.cotacao_id and c.aprovado_em is not null;
      if new.aprovado_em is null then
        new.aprovado_por := null;
      end if;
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

  if not v_admin and new.aprovado_em is not null
     and (to_jsonb(new) - v_fora) is distinct from (to_jsonb(old) - v_fora) then
    new.aprovado_em := null;
    new.aprovado_por := null;
  end if;
  return new;
end;
$$;

drop trigger if exists cotacoes_aprovacao on public.cotacoes;
create trigger cotacoes_aprovacao before insert or update on public.cotacoes
for each row execute function public.controlar_aprovacao();
drop trigger if exists pedidos_aprovacao on public.pedidos;
create trigger pedidos_aprovacao before insert or update on public.pedidos
for each row execute function public.controlar_aprovacao();

-- Colaborador mexeu em itens, fornecedores ou preços de uma cotação aprovada: volta a aguardar aprovação.
create or replace function public.cotacao_alterada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cot uuid;
  v_empresa uuid;
begin
  if auth.uid() is null then
    return null;
  end if;
  if tg_op = 'DELETE' then
    v_cot := old.cotacao_id;
    v_empresa := old.empresa_id;
  else
    v_cot := new.cotacao_id;
    v_empresa := new.empresa_id;
  end if;
  if public.sou_admin(v_empresa) then
    return null;
  end if;
  update public.cotacoes set aprovado_em = null, aprovado_por = null
  where id = v_cot and aprovado_em is not null;
  return null;
end;
$$;

drop trigger if exists cotacao_itens_aprovacao on public.cotacao_itens;
create trigger cotacao_itens_aprovacao after insert or update or delete on public.cotacao_itens
for each row execute function public.cotacao_alterada();
drop trigger if exists cotacao_propostas_aprovacao on public.cotacao_propostas;
create trigger cotacao_propostas_aprovacao after insert or update or delete on public.cotacao_propostas
for each row execute function public.cotacao_alterada();
drop trigger if exists cotacao_precos_aprovacao on public.cotacao_precos;
create trigger cotacao_precos_aprovacao after insert or update or delete on public.cotacao_precos
for each row execute function public.cotacao_alterada();
