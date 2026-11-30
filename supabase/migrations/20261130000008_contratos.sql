-- Medições de contrato (empreiteiros): contrato com itens (planilha de preços) e boletins de medição.
-- Cada medição guarda a quantidade executada no período por item; acumulado e saldo saem da soma.

create table if not exists public.contratos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  numero int not null,
  empreiteiro text not null,
  objeto text not null,
  retencao_pct numeric(5, 2) not null default 0 check (retencao_pct >= 0 and retencao_pct <= 100),
  apropriacao_id uuid references public.apropriacoes (id) on delete set null,
  status text not null default 'ativo' check (status in ('ativo', 'encerrado')),
  created_at timestamptz not null default now(),
  unique (obra_id, numero),
  unique (id, empresa_id),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade
);

create table if not exists public.contrato_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  contrato_id uuid not null,
  ordem int not null default 0,
  descricao text not null,
  unidade text,
  quantidade numeric(14, 4) not null default 0,
  preco_unitario numeric(14, 4) not null default 0,
  total numeric(14, 2) generated always as (round(quantidade * preco_unitario, 2)) stored,
  created_at timestamptz not null default now(),
  foreign key (contrato_id, empresa_id) references public.contratos (id, empresa_id) on delete cascade
);
create index if not exists contrato_itens_contrato_idx on public.contrato_itens (contrato_id, ordem);

create table if not exists public.contrato_medicoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  contrato_id uuid not null,
  numero int not null,
  periodo_inicio date,
  periodo_fim date,
  obs text,
  lancamento_id uuid references public.lancamentos (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (contrato_id, numero),
  unique (id, empresa_id),
  foreign key (contrato_id, empresa_id) references public.contratos (id, empresa_id) on delete cascade
);

create table if not exists public.contrato_medicao_itens (
  medicao_id uuid not null,
  item_id uuid not null references public.contrato_itens (id) on delete cascade,
  empresa_id uuid not null,
  quantidade numeric(14, 4) not null default 0,
  primary key (medicao_id, item_id),
  foreign key (medicao_id, empresa_id) references public.contrato_medicoes (id, empresa_id) on delete cascade
);

alter table public.contratos enable row level security;
alter table public.contrato_itens enable row level security;
alter table public.contrato_medicoes enable row level security;
alter table public.contrato_medicao_itens enable row level security;

drop policy if exists contratos_all on public.contratos;
create policy contratos_all on public.contratos for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));
drop policy if exists contrato_itens_all on public.contrato_itens;
create policy contrato_itens_all on public.contrato_itens for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));
drop policy if exists contrato_medicoes_all on public.contrato_medicoes;
create policy contrato_medicoes_all on public.contrato_medicoes for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));
drop policy if exists contrato_medicao_itens_all on public.contrato_medicao_itens;
create policy contrato_medicao_itens_all on public.contrato_medicao_itens for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));

grant select, insert, update, delete on public.contratos, public.contrato_itens, public.contrato_medicoes, public.contrato_medicao_itens to authenticated;
