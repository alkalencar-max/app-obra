-- Prova real do caixa da obra: saldo do app x saldo do banco.
--
-- Saldo do app = acumulado anterior (valor de correção, só o administrador altera)
--              + transferências (entrada +, saída -)
--              - lançamentos pagos.
-- Transferências (entre caixas, obras, pessoal, aportes, empréstimos) ficam numa tabela própria:
-- contam no saldo de caixa, mas nunca no custo da obra, no R$/m², nas apropriações ou nos relatórios.
-- O colaborador informa o saldo do extrato do banco numa data, com o print; a divergência aparece no dashboard.
-- Tudo aqui é idempotente.

-- ---------------------------------------------------------------------------
-- Acumulado anterior (valor de correção) na obra, com registro de quem/quando
-- ---------------------------------------------------------------------------

alter table public.obras add column if not exists acumulado_anterior numeric(14, 2);
alter table public.obras add column if not exists acumulado_anterior_por uuid references auth.users (id) on delete set null;
alter table public.obras add column if not exists acumulado_anterior_em timestamptz;

create table if not exists public.obra_acumulado_historico (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  obra_id uuid not null references public.obras (id) on delete cascade,
  valor_antigo numeric(14, 2),
  valor_novo numeric(14, 2),
  alterado_por uuid references auth.users (id) on delete set null,
  alterado_em timestamptz not null default now()
);
alter table public.obra_acumulado_historico enable row level security;
drop policy if exists obra_acumulado_historico_ler on public.obra_acumulado_historico;
create policy obra_acumulado_historico_ler on public.obra_acumulado_historico for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
-- Só o gatilho grava o histórico; ninguém altera nem apaga pela API.
revoke insert, update, delete on public.obra_acumulado_historico from authenticated;
grant select on public.obra_acumulado_historico to authenticated;

create or replace function public.obra_acumulado_registrar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.acumulado_anterior is distinct from old.acumulado_anterior then
    if auth.uid() is not null and not public.sou_admin(old.empresa_id) then
      raise exception 'Só o administrador altera o acumulado anterior.';
    end if;
    new.acumulado_anterior_por := auth.uid();
    new.acumulado_anterior_em := now();
    insert into public.obra_acumulado_historico (empresa_id, obra_id, valor_antigo, valor_novo, alterado_por)
    values (old.empresa_id, old.id, old.acumulado_anterior, new.acumulado_anterior, auth.uid());
  else
    -- Quem/quando só mudam junto com o valor.
    new.acumulado_anterior_por := old.acumulado_anterior_por;
    new.acumulado_anterior_em := old.acumulado_anterior_em;
  end if;
  return new;
end;
$$;

drop trigger if exists obras_acumulado on public.obras;
create trigger obras_acumulado before update on public.obras
for each row execute function public.obra_acumulado_registrar();

-- ---------------------------------------------------------------------------
-- Transferências (fora do custo da obra)
-- ---------------------------------------------------------------------------

create table if not exists public.transferencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  data date not null,
  valor numeric(14, 2) not null check (valor <> 0),
  tipo text not null default 'entre_contas'
    check (tipo in ('entre_contas', 'entre_obras', 'pessoal', 'aporte', 'emprestimo', 'recebimento', 'outros')),
  conta text,
  descricao text not null,
  obs text,
  comprovante_path text,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade
);
create index if not exists transferencias_obra_data_idx on public.transferencias (obra_id, data);

alter table public.transferencias enable row level security;
drop policy if exists transferencias_ler on public.transferencias;
drop policy if exists transferencias_incluir on public.transferencias;
drop policy if exists transferencias_alterar on public.transferencias;
drop policy if exists transferencias_excluir on public.transferencias;
create policy transferencias_ler on public.transferencias for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy transferencias_incluir on public.transferencias for insert to authenticated
  with check (public.posso(empresa_id, array['lancamentos']));
create policy transferencias_alterar on public.transferencias for update to authenticated
  using (public.posso(empresa_id, array['lancamentos'])) with check (public.posso(empresa_id, array['lancamentos']));
create policy transferencias_excluir on public.transferencias for delete to authenticated
  using (public.posso(empresa_id, array['lancamentos']));
grant select, insert, update, delete on public.transferencias to authenticated;

-- ---------------------------------------------------------------------------
-- Saldo do banco informado (extrato), com o print
-- ---------------------------------------------------------------------------

create table if not exists public.saldos_banco (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  data date not null,
  saldo numeric(14, 2) not null,
  medicao_id uuid,
  print_path text,
  obs text,
  informado_por uuid default auth.uid() references auth.users (id) on delete set null,
  informado_email text,
  created_at timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  foreign key (medicao_id, obra_id) references public.medicoes (id, obra_id) on delete set null (medicao_id)
);
create index if not exists saldos_banco_obra_data_idx on public.saldos_banco (obra_id, data);

-- Guarda quem informou (não dá para se passar por outra pessoa).
create or replace function public.saldos_banco_autor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.informado_por := auth.uid();
  select email into new.informado_email from auth.users where id = auth.uid();
  new.created_at := now();
  return new;
end;
$$;
drop trigger if exists saldos_banco_autor on public.saldos_banco;
create trigger saldos_banco_autor before insert on public.saldos_banco
for each row execute function public.saldos_banco_autor();

alter table public.saldos_banco enable row level security;
drop policy if exists saldos_banco_ler on public.saldos_banco;
drop policy if exists saldos_banco_incluir on public.saldos_banco;
drop policy if exists saldos_banco_excluir on public.saldos_banco;
-- Todo membro lê e informa; o registro não se altera, só o administrador apaga.
create policy saldos_banco_ler on public.saldos_banco for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy saldos_banco_incluir on public.saldos_banco for insert to authenticated
  with check (empresa_id in (select public.minhas_empresas()));
create policy saldos_banco_excluir on public.saldos_banco for delete to authenticated
  using (public.sou_admin(empresa_id));
revoke update on public.saldos_banco from authenticated;
grant select, insert, delete on public.saldos_banco to authenticated;

-- ---------------------------------------------------------------------------
-- Movimento de caixa por dia (para o saldo do app em qualquer data)
-- ---------------------------------------------------------------------------

create or replace view public.v_caixa_dia with (security_invoker = true) as
select obra_id, data, sum(despesas) as despesas, sum(transferencias) as transferencias
from (
  select obra_id, data, valor as despesas, 0::numeric as transferencias
  from public.lancamentos where status = 'pago'
  union all
  select obra_id, data, 0, valor from public.transferencias
) m
group by obra_id, data;
grant select on public.v_caixa_dia to authenticated;
