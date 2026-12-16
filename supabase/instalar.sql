-- App Obra: instalação completa do banco. Cole tudo no SQL Editor do Supabase e clique em Run.
-- Gerado a partir de supabase/migrations (mesmo conteúdo, na ordem).

-- ===== supabase/migrations/20261126000001_base.sql =====
-- App Obra: base do sistema (empresas, obras, etapas, grupos, fornecedores, medições, lançamentos)
-- Cada tabela carrega empresa_id; as políticas de RLS só deixam o usuário ver as empresas de que é membro.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Empresas e membros
-- ---------------------------------------------------------------------------

create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  cnpj text,
  created_at timestamptz not null default now()
);

create table public.membros (
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  papel text not null default 'admin' check (papel in ('admin', 'engenheiro', 'comprador', 'campo')),
  created_at timestamptz not null default now(),
  primary key (empresa_id, user_id)
);

create index membros_user_idx on public.membros (user_id);

-- Empresas do usuário logado. security definer evita recursão de RLS em membros.
create function public.minhas_empresas()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select empresa_id from public.membros where user_id = auth.uid()
$$;

-- ---------------------------------------------------------------------------
-- Cadastros
-- ---------------------------------------------------------------------------

create table public.obras (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null,
  endereco text,
  cliente text,
  area_m2 numeric(12, 2),
  inicio_planejado date,
  fim_planejado date,
  fim_atualizado date,
  status text not null default 'em_andamento' check (status in ('em_andamento', 'concluida', 'pausada')),
  created_at timestamptz not null default now(),
  unique (id, empresa_id)
);

create index obras_empresa_idx on public.obras (empresa_id);

create table public.etapas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  nome text not null,
  ordem int not null default 0,
  quantidade numeric(14, 2),
  unidade text,
  valor_orcado numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  unique (obra_id, nome),
  unique (id, obra_id)
);

create table public.grupos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null,
  ordem int not null default 0,
  unique (empresa_id, nome),
  unique (id, empresa_id)
);

create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null,
  categoria text,
  cnpj text,
  contato text,
  telefone text,
  chave_pix text,
  created_at timestamptz not null default now(),
  unique (empresa_id, nome),
  unique (id, empresa_id)
);

-- Apropriação: a "conta" usada no dia a dia (Canteiro, Projetos, Chapisco e Reboco...).
-- Cada uma pertence a uma etapa do orçamento, o que monta o orçado x realizado sem conta manual.
create table public.apropriacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  nome text not null,
  etapa_id uuid,
  ordem int not null default 0,
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  foreign key (etapa_id, obra_id) references public.etapas (id, obra_id) on delete set null (etapa_id),
  unique (obra_id, nome),
  unique (id, obra_id)
);

-- Cronograma físico-financeiro: percentual do valor orçado da etapa em cada mês.
create table public.cronograma (
  empresa_id uuid not null,
  obra_id uuid not null,
  etapa_id uuid not null,
  mes date not null check (extract(day from mes) = 1),
  percentual numeric(12, 10) not null check (percentual >= 0 and percentual <= 1),
  primary key (etapa_id, mes),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  foreign key (etapa_id, obra_id) references public.etapas (id, obra_id) on delete cascade
);

-- Boletim de medição (BM01, BM02...): o período mensal em que os lançamentos são fechados.
create table public.medicoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  numero int not null check (numero > 0),
  periodo date,
  data date,
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  unique (obra_id, numero),
  unique (id, obra_id)
);

create table public.lancamentos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  data date not null,
  valor numeric(14, 2) not null check (valor <> 0),
  fornecedor_id uuid,
  descricao text not null,
  apropriacao_id uuid not null,
  grupo_id uuid,
  medicao_id uuid,
  obs text,
  status text not null default 'pago' check (status in ('pago', 'a_pagar')),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  foreign key (apropriacao_id, obra_id) references public.apropriacoes (id, obra_id),
  foreign key (medicao_id, obra_id) references public.medicoes (id, obra_id),
  foreign key (grupo_id, empresa_id) references public.grupos (id, empresa_id),
  foreign key (fornecedor_id, empresa_id) references public.fornecedores (id, empresa_id)
);

create index lancamentos_obra_data_idx on public.lancamentos (obra_id, data);

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.empresas enable row level security;
alter table public.membros enable row level security;
alter table public.obras enable row level security;
alter table public.etapas enable row level security;
alter table public.grupos enable row level security;
alter table public.fornecedores enable row level security;
alter table public.apropriacoes enable row level security;
alter table public.cronograma enable row level security;
alter table public.medicoes enable row level security;
alter table public.lancamentos enable row level security;

create policy empresas_select on public.empresas
  for select to authenticated using (id in (select public.minhas_empresas()));
create policy empresas_update on public.empresas
  for update to authenticated using (id in (select public.minhas_empresas()));

create policy membros_select on public.membros
  for select to authenticated using (empresa_id in (select public.minhas_empresas()));

create policy obras_all on public.obras
  for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
create policy etapas_all on public.etapas
  for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
create policy grupos_all on public.grupos
  for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
create policy fornecedores_all on public.fornecedores
  for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
create policy apropriacoes_all on public.apropriacoes
  for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
create policy cronograma_all on public.cronograma
  for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
create policy medicoes_all on public.medicoes
  for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));
create policy lancamentos_all on public.lancamentos
  for all to authenticated
  using (empresa_id in (select public.minhas_empresas()))
  with check (empresa_id in (select public.minhas_empresas()));

-- ---------------------------------------------------------------------------
-- Primeiro acesso: cria a empresa, torna o usuário admin e cadastra os grupos padrão.
-- ---------------------------------------------------------------------------

create function public.criar_empresa(p_nome text, p_cnpj text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'não autenticado';
  end if;

  insert into public.empresas (nome, cnpj) values (p_nome, p_cnpj) returning id into v_id;
  insert into public.membros (empresa_id, user_id, papel) values (v_id, auth.uid(), 'admin');

  insert into public.grupos (empresa_id, nome, ordem)
  select v_id, g.nome, g.ordem
  from (values
    ('MATERIAIS', 1),
    ('SERVIÇOS EMPREITEIRO', 2),
    ('SERVIÇOS TERCEIROS', 3),
    ('SERVIÇOS + MATERIAIS TERCEIROS', 4),
    ('EQUIPAMENTOS', 5),
    ('PROJETOS', 6),
    ('SERVIÇOS ADM', 7),
    ('TAXAS', 8),
    ('IMPOSTOS DE CONSTRUÇÃO', 9),
    ('SERVIÇOS FINAIS', 10)
  ) as g (nome, ordem);

  return v_id;
end;
$$;

revoke execute on function public.criar_empresa(text, text) from public, anon;
grant execute on function public.criar_empresa(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Visões do dashboard (security_invoker: respeitam o RLS de quem consulta)
-- ---------------------------------------------------------------------------

create view public.v_apropriacao_resumo with (security_invoker = true) as
select
  a.obra_id,
  a.id as apropriacao_id,
  a.nome,
  a.etapa_id,
  coalesce(sum(l.valor) filter (where l.status = 'pago'), 0)::numeric(14, 2) as pago,
  coalesce(sum(l.valor) filter (where l.status = 'a_pagar'), 0)::numeric(14, 2) as a_pagar
from public.apropriacoes a
left join public.lancamentos l on l.apropriacao_id = a.id
group by a.id;

-- Lançamentos de apropriações ainda sem etapa aparecem numa linha "SEM ETAPA" (etapa_id nulo).
create view public.v_etapa_resumo with (security_invoker = true) as
select
  e.obra_id,
  e.id as etapa_id,
  e.nome,
  e.ordem,
  e.valor_orcado as orcado,
  coalesce(sum(r.pago), 0)::numeric(14, 2) as pago,
  coalesce(sum(r.a_pagar), 0)::numeric(14, 2) as a_pagar
from public.etapas e
left join public.v_apropriacao_resumo r on r.etapa_id = e.id
group by e.id
union all
select
  r.obra_id,
  null,
  'SEM ETAPA',
  2147483647,
  0,
  sum(r.pago)::numeric(14, 2),
  sum(r.a_pagar)::numeric(14, 2)
from public.v_apropriacao_resumo r
where r.etapa_id is null
group by r.obra_id
having sum(r.pago) <> 0 or sum(r.a_pagar) <> 0;

create view public.v_grupo_resumo with (security_invoker = true) as
select
  l.obra_id,
  coalesce(g.nome, 'SEM GRUPO') as grupo,
  sum(l.valor)::numeric(14, 2) as pago
from public.lancamentos l
left join public.grupos g on g.id = l.grupo_id
where l.status = 'pago'
group by l.obra_id, coalesce(g.nome, 'SEM GRUPO');

create view public.v_medicao_resumo with (security_invoker = true) as
select
  m.obra_id,
  m.id as medicao_id,
  m.numero,
  m.periodo,
  coalesce(sum(l.valor) filter (where l.status = 'pago'), 0)::numeric(14, 2) as pago
from public.medicoes m
left join public.lancamentos l on l.medicao_id = m.id
group by m.id;

-- Desembolso previsto por mês (cronograma x orçado).
create view public.v_cronograma_mensal with (security_invoker = true) as
select
  c.obra_id,
  c.mes,
  sum(c.percentual * e.valor_orcado)::numeric(14, 2) as previsto
from public.cronograma c
join public.etapas e on e.id = c.etapa_id
group by c.obra_id, c.mes;

-- ===== supabase/migrations/20261126000002_importar_obra.sql =====
-- Importa uma obra inteira de uma vez (gerada pelo importador da planilha "Centro de Custos").
-- Roda numa transação só: ou entra tudo, ou nada. security invoker: vale o RLS de quem chama.
--
-- payload:
-- {
--   "obra": {"nome", "endereco", "area_m2"},
--   "etapas": [{"nome", "ordem", "valor_orcado", "cronograma": [{"mes": "2026-01-01", "percentual": 0.25}]}],
--   "apropriacoes": [{"nome", "etapa": "<nome da etapa> | null"}],
--   "grupos": ["MATERIAIS", ...],
--   "fornecedores": [{"nome", "categoria"}],
--   "lancamentos": [{"data", "valor", "fornecedor", "descricao", "apropriacao", "grupo", "obs", "medicao": 9}]
-- }

create function public.importar_obra(p_empresa_id uuid, p_payload jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_obra uuid;
begin
  if p_empresa_id not in (select public.minhas_empresas()) then
    raise exception 'empresa não encontrada';
  end if;

  insert into public.obras (empresa_id, nome, endereco, area_m2)
  values (
    p_empresa_id,
    p_payload -> 'obra' ->> 'nome',
    p_payload -> 'obra' ->> 'endereco',
    (p_payload -> 'obra' ->> 'area_m2')::numeric
  )
  returning id into v_obra;

  insert into public.etapas (empresa_id, obra_id, nome, ordem, valor_orcado)
  select p_empresa_id, v_obra, e ->> 'nome', (e ->> 'ordem')::int, coalesce((e ->> 'valor_orcado')::numeric, 0)
  from jsonb_array_elements(coalesce(p_payload -> 'etapas', '[]')) e;

  insert into public.cronograma (empresa_id, obra_id, etapa_id, mes, percentual)
  select p_empresa_id, v_obra, et.id, (c ->> 'mes')::date, (c ->> 'percentual')::numeric
  from jsonb_array_elements(coalesce(p_payload -> 'etapas', '[]')) e
  cross join jsonb_array_elements(coalesce(e -> 'cronograma', '[]')) c
  join public.etapas et on et.obra_id = v_obra and et.nome = e ->> 'nome'
  where (c ->> 'percentual')::numeric > 0;

  insert into public.apropriacoes (empresa_id, obra_id, nome, etapa_id, ordem)
  select p_empresa_id, v_obra, a.value ->> 'nome', et.id, a.ordinality::int
  from jsonb_array_elements(coalesce(p_payload -> 'apropriacoes', '[]')) with ordinality a
  left join public.etapas et on et.obra_id = v_obra and et.nome = a.value ->> 'etapa';

  insert into public.grupos (empresa_id, nome)
  select p_empresa_id, g
  from jsonb_array_elements_text(coalesce(p_payload -> 'grupos', '[]')) g
  on conflict (empresa_id, nome) do nothing;

  insert into public.fornecedores (empresa_id, nome, categoria)
  select p_empresa_id, f ->> 'nome', f ->> 'categoria'
  from jsonb_array_elements(coalesce(p_payload -> 'fornecedores', '[]')) f
  on conflict (empresa_id, nome) do nothing;

  insert into public.medicoes (empresa_id, obra_id, numero)
  select distinct p_empresa_id, v_obra, (l ->> 'medicao')::int
  from jsonb_array_elements(coalesce(p_payload -> 'lancamentos', '[]')) l
  where l ->> 'medicao' is not null;

  insert into public.lancamentos (
    empresa_id, obra_id, data, valor, fornecedor_id, descricao, apropriacao_id, grupo_id, medicao_id, obs, status
  )
  select
    p_empresa_id,
    v_obra,
    (l ->> 'data')::date,
    (l ->> 'valor')::numeric,
    f.id,
    coalesce(l ->> 'descricao', ''),
    a.id,
    g.id,
    m.id,
    l ->> 'obs',
    'pago'
  from jsonb_array_elements(coalesce(p_payload -> 'lancamentos', '[]')) l
  join public.apropriacoes a on a.obra_id = v_obra and a.nome = l ->> 'apropriacao'
  left join public.fornecedores f on f.empresa_id = p_empresa_id and f.nome = l ->> 'fornecedor'
  left join public.grupos g on g.empresa_id = p_empresa_id and g.nome = l ->> 'grupo'
  left join public.medicoes m on m.obra_id = v_obra and m.numero = (l ->> 'medicao')::int;

  -- Nenhum lançamento pode ficar para trás por falta de apropriação.
  if (select count(*) from public.lancamentos where obra_id = v_obra)
     <> jsonb_array_length(coalesce(p_payload -> 'lancamentos', '[]')) then
    raise exception 'há lançamentos com apropriação que não está na lista de apropriações';
  end if;

  return v_obra;
end;
$$;

revoke execute on function public.importar_obra(uuid, jsonb) from public, anon;
grant execute on function public.importar_obra(uuid, jsonb) to authenticated;

-- ===== supabase/migrations/20261126000003_permissoes.sql =====
-- Permissões do usuário logado nas tabelas e visões. O RLS continua decidindo quais linhas ele vê;
-- sem este grant o Postgres nega o acesso antes do RLS e o app fica preso no "Bem-vindo".
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;

-- ===== supabase/migrations/20261126000004_realizado_mensal.sql =====
-- Realizado (pago) por mês, para a curva previsto x realizado do dashboard.
create view public.v_realizado_mensal with (security_invoker = true) as
select
  l.obra_id,
  date_trunc('month', l.data)::date as mes,
  sum(l.valor)::numeric(14, 2) as pago
from public.lancamentos l
where l.status = 'pago'
group by l.obra_id, date_trunc('month', l.data);

grant select on public.v_realizado_mensal to authenticated;

-- ===== supabase/migrations/20261126000005_compras.sql =====
-- Compras: cotação (COT86) com até N fornecedores -> pedido de compra (PED86) -> parcelas a pagar no financeiro.
-- O número é por empresa e é o mesmo na cotação e no pedido.

create table public.cotacoes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  numero int not null check (numero > 0),
  titulo text not null,
  data date not null default current_date,
  apropriacao_id uuid,
  grupo_id uuid,
  status text not null default 'aberta' check (status in ('aberta', 'pedido', 'cancelada')),
  obs text,
  created_at timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  foreign key (apropriacao_id, obra_id) references public.apropriacoes (id, obra_id),
  foreign key (grupo_id, empresa_id) references public.grupos (id, empresa_id),
  unique (empresa_id, numero),
  unique (id, empresa_id)
);

create index cotacoes_obra_idx on public.cotacoes (obra_id);

create table public.cotacao_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  cotacao_id uuid not null,
  ordem int not null default 0,
  descricao text not null,
  quantidade numeric(14, 4) not null check (quantidade > 0),
  unidade text,
  foreign key (cotacao_id, empresa_id) references public.cotacoes (id, empresa_id) on delete cascade,
  unique (id, cotacao_id)
);

-- Proposta de cada fornecedor na cotação (uma coluna do mapa de cotações).
create table public.cotacao_propostas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  cotacao_id uuid not null,
  fornecedor_id uuid not null,
  ordem int not null default 0,
  frete numeric(14, 2) not null default 0,
  desconto numeric(14, 2) not null default 0,
  condicao_pagamento text,
  prazo_entrega text,
  obs text,
  foreign key (cotacao_id, empresa_id) references public.cotacoes (id, empresa_id) on delete cascade,
  foreign key (fornecedor_id, empresa_id) references public.fornecedores (id, empresa_id),
  unique (cotacao_id, fornecedor_id),
  unique (id, cotacao_id)
);

create table public.cotacao_precos (
  empresa_id uuid not null,
  cotacao_id uuid not null,
  proposta_id uuid not null,
  item_id uuid not null,
  valor_unitario numeric(14, 4) not null check (valor_unitario >= 0),
  primary key (proposta_id, item_id),
  foreign key (proposta_id, cotacao_id) references public.cotacao_propostas (id, cotacao_id) on delete cascade,
  foreign key (item_id, cotacao_id) references public.cotacao_itens (id, cotacao_id) on delete cascade
);

create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  cotacao_id uuid not null unique,
  proposta_id uuid not null,
  numero int not null,
  data date not null default current_date,
  fornecedor_id uuid not null,
  total numeric(14, 2) not null,
  condicao_pagamento text,
  status text not null default 'emitido' check (status in ('emitido', 'recebido', 'cancelado')),
  recebido_em date,
  nota_fiscal text,
  created_at timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  foreign key (cotacao_id, empresa_id) references public.cotacoes (id, empresa_id) on delete cascade,
  foreign key (proposta_id, cotacao_id) references public.cotacao_propostas (id, cotacao_id),
  foreign key (fornecedor_id, empresa_id) references public.fornecedores (id, empresa_id),
  unique (empresa_id, numero),
  unique (id, obra_id)
);

-- Parcelas do pedido entram no financeiro como lançamentos "a pagar" com vencimento.
alter table public.lancamentos add column pedido_id uuid;
alter table public.lancamentos add column vencimento date;
alter table public.lancamentos
  add constraint lancamentos_pedido_fk foreign key (pedido_id, obra_id) references public.pedidos (id, obra_id) on delete cascade;
create index lancamentos_pedido_idx on public.lancamentos (pedido_id);

alter table public.cotacoes enable row level security;
alter table public.cotacao_itens enable row level security;
alter table public.cotacao_propostas enable row level security;
alter table public.cotacao_precos enable row level security;
alter table public.pedidos enable row level security;

create policy cotacoes_all on public.cotacoes for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));
create policy cotacao_itens_all on public.cotacao_itens for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));
create policy cotacao_propostas_all on public.cotacao_propostas for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));
create policy cotacao_precos_all on public.cotacao_precos for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));
create policy pedidos_all on public.pedidos for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));

grant select, insert, update, delete on public.cotacoes, public.cotacao_itens, public.cotacao_propostas,
  public.cotacao_precos, public.pedidos to authenticated;

-- Total de cada proposta: soma dos itens + frete - desconto.
create view public.v_proposta_total with (security_invoker = true) as
select
  p.id as proposta_id,
  p.cotacao_id,
  p.fornecedor_id,
  coalesce(sum(round(i.quantidade * pr.valor_unitario, 2)), 0)::numeric(14, 2) as soma,
  count(pr.item_id)::int as itens_cotados,
  (coalesce(sum(round(i.quantidade * pr.valor_unitario, 2)), 0) + p.frete - p.desconto)::numeric(14, 2) as total
from public.cotacao_propostas p
left join public.cotacao_precos pr on pr.proposta_id = p.id
left join public.cotacao_itens i on i.id = pr.item_id
group by p.id;

grant select on public.v_proposta_total to authenticated;

-- Gera o pedido a partir da proposta escolhida e lança as parcelas a pagar.
-- p_parcelas: [{"vencimento": "2026-12-20", "valor": 1234.56}, ...] — a soma tem de bater com o total.
create function public.gerar_pedido(p_proposta_id uuid, p_parcelas jsonb, p_condicao text default null)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cot public.cotacoes;
  v_prop public.cotacao_propostas;
  v_total numeric(14, 2);
  v_pedido uuid;
  v_n int := jsonb_array_length(coalesce(p_parcelas, '[]'));
begin
  select * into v_prop from public.cotacao_propostas where id = p_proposta_id;
  if not found then raise exception 'proposta não encontrada'; end if;
  select * into v_cot from public.cotacoes where id = v_prop.cotacao_id for update;
  if v_cot.status <> 'aberta' then raise exception 'esta cotação já virou pedido ou foi cancelada'; end if;
  if v_cot.apropriacao_id is null then raise exception 'escolha a apropriação da cotação antes de gerar o pedido'; end if;

  select total into v_total from public.v_proposta_total where proposta_id = p_proposta_id;
  if v_total <= 0 then raise exception 'a proposta escolhida não tem preços'; end if;
  if v_n = 0 then raise exception 'informe ao menos uma parcela'; end if;
  if (select sum((x ->> 'valor')::numeric) from jsonb_array_elements(p_parcelas) x) <> v_total then
    raise exception 'a soma das parcelas (%) não bate com o total do pedido (%)',
      (select sum((x ->> 'valor')::numeric) from jsonb_array_elements(p_parcelas) x), v_total;
  end if;

  insert into public.pedidos (empresa_id, obra_id, cotacao_id, proposta_id, numero, fornecedor_id, total, condicao_pagamento)
  values (v_cot.empresa_id, v_cot.obra_id, v_cot.id, v_prop.id, v_cot.numero, v_prop.fornecedor_id, v_total,
          coalesce(p_condicao, v_prop.condicao_pagamento))
  returning id into v_pedido;

  insert into public.lancamentos (
    empresa_id, obra_id, data, vencimento, valor, fornecedor_id, descricao, apropriacao_id, grupo_id, status, pedido_id
  )
  select
    v_cot.empresa_id, v_cot.obra_id, (x.value ->> 'vencimento')::date, (x.value ->> 'vencimento')::date,
    (x.value ->> 'valor')::numeric, v_prop.fornecedor_id,
    'PED' || v_cot.numero || ' - ' || v_cot.titulo || case when v_n > 1 then ' (' || x.ordinality || '/' || v_n || ')' else '' end,
    v_cot.apropriacao_id, v_cot.grupo_id, 'a_pagar', v_pedido
  from jsonb_array_elements(p_parcelas) with ordinality x;

  update public.cotacoes set status = 'pedido' where id = v_cot.id;
  return v_pedido;
end;
$$;

revoke execute on function public.gerar_pedido(uuid, jsonb, text) from public, anon;
grant execute on function public.gerar_pedido(uuid, jsonb, text) to authenticated;

-- Pedido x pago por etapa, para o relatório orçado x pedido x pago.
create view public.v_etapa_pedido with (security_invoker = true) as
select
  ped.obra_id,
  a.etapa_id,
  sum(ped.total)::numeric(14, 2) as pedido
from public.pedidos ped
join public.cotacoes c on c.id = ped.cotacao_id
join public.apropriacoes a on a.id = c.apropriacao_id
where ped.status <> 'cancelado'
group by ped.obra_id, a.etapa_id;

grant select on public.v_etapa_pedido to authenticated;

-- ===== supabase/migrations/20261126000006_orcamento.sql =====
-- Orçamento (EAP) por item: cada etapa tem materiais, serviços e equipamentos.
-- O valor orçado da etapa passa a ser a soma dos itens (quando a etapa tem itens).

create table public.orcamento_itens (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  etapa_id uuid not null,
  ordem int not null default 0,
  descricao text not null,
  tipo text not null default 'material' check (tipo in ('material', 'servico', 'equipamento')),
  quantidade numeric(14, 4) not null default 1,
  unidade text,
  custo_unitario numeric(14, 4) not null default 0,
  total numeric(14, 2) generated always as (round(quantidade * custo_unitario, 2)) stored,
  created_at timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade,
  foreign key (etapa_id, obra_id) references public.etapas (id, obra_id) on delete cascade
);

create index orcamento_itens_etapa_idx on public.orcamento_itens (etapa_id, ordem);

alter table public.orcamento_itens enable row level security;
create policy orcamento_itens_all on public.orcamento_itens for all to authenticated
  using (empresa_id in (select public.minhas_empresas())) with check (empresa_id in (select public.minhas_empresas()));
grant select, insert, update, delete on public.orcamento_itens to authenticated;

-- De qual item do orçamento veio cada item da cotação (opcional).
alter table public.cotacao_itens add column orcamento_item_id uuid references public.orcamento_itens (id) on delete set null;

-- Mantém etapas.valor_orcado = soma dos itens.
create function public.recalcular_orcado_etapa()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_etapa uuid;
begin
  for v_etapa in
    select distinct x from unnest(array[
      case when tg_op in ('INSERT', 'UPDATE') then new.etapa_id end,
      case when tg_op in ('UPDATE', 'DELETE') then old.etapa_id end
    ]) x where x is not null
  loop
    update public.etapas e
    set valor_orcado = coalesce((select sum(total) from public.orcamento_itens i where i.etapa_id = v_etapa), 0)
    where e.id = v_etapa;
  end loop;
  return null;
end;
$$;

create trigger orcamento_itens_recalcular
after insert or update or delete on public.orcamento_itens
for each row execute function public.recalcular_orcado_etapa();

-- Importa o orçamento de uma obra (planilha própria): substitui os itens das etapas enviadas.
-- p_etapas: [{"nome": "ESTRUTURA", "itens": [{"descricao", "tipo", "quantidade", "unidade", "custo_unitario"}]}]
create function public.importar_orcamento(p_obra_id uuid, p_etapas jsonb)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_empresa uuid;
  v_etapa jsonb;
  v_etapa_id uuid;
  v_ordem int := 0;
  v_qtd int := 0;
begin
  select empresa_id into v_empresa from public.obras where id = p_obra_id;
  if v_empresa is null then raise exception 'obra não encontrada'; end if;

  for v_etapa in select value from jsonb_array_elements(coalesce(p_etapas, '[]'))
  loop
    v_ordem := v_ordem + 1;
    select id into v_etapa_id from public.etapas
    where obra_id = p_obra_id and upper(nome) = upper(v_etapa ->> 'nome');
    if v_etapa_id is null then
      insert into public.etapas (empresa_id, obra_id, nome, ordem)
      values (v_empresa, p_obra_id, upper(v_etapa ->> 'nome'), v_ordem)
      returning id into v_etapa_id;
    end if;

    delete from public.orcamento_itens where etapa_id = v_etapa_id;
    insert into public.orcamento_itens (empresa_id, obra_id, etapa_id, ordem, descricao, tipo, quantidade, unidade, custo_unitario)
    select v_empresa, p_obra_id, v_etapa_id, i.ordinality::int, i.value ->> 'descricao',
           coalesce(i.value ->> 'tipo', 'material'), coalesce((i.value ->> 'quantidade')::numeric, 1),
           i.value ->> 'unidade', coalesce((i.value ->> 'custo_unitario')::numeric, 0)
    from jsonb_array_elements(coalesce(v_etapa -> 'itens', '[]')) with ordinality i;
    v_qtd := v_qtd + jsonb_array_length(coalesce(v_etapa -> 'itens', '[]'));
    v_etapa_id := null;
  end loop;
  return v_qtd;
end;
$$;

revoke execute on function public.importar_orcamento(uuid, jsonb) from public, anon;
grant execute on function public.importar_orcamento(uuid, jsonb) to authenticated;

-- Substitui o cronograma da obra de uma vez (grade etapas x meses).
-- p_linhas: [{"etapa_id": "...", "mes": "2026-01-01", "percentual": 0.25}]
create function public.salvar_cronograma(p_obra_id uuid, p_linhas jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_empresa uuid;
begin
  select empresa_id into v_empresa from public.obras where id = p_obra_id;
  if v_empresa is null then raise exception 'obra não encontrada'; end if;
  delete from public.cronograma where obra_id = p_obra_id;
  insert into public.cronograma (empresa_id, obra_id, etapa_id, mes, percentual)
  select v_empresa, p_obra_id, (l ->> 'etapa_id')::uuid, (l ->> 'mes')::date, (l ->> 'percentual')::numeric
  from jsonb_array_elements(coalesce(p_linhas, '[]')) l
  where (l ->> 'percentual')::numeric > 0;
end;
$$;

revoke execute on function public.salvar_cronograma(uuid, jsonb) from public, anon;
grant execute on function public.salvar_cronograma(uuid, jsonb) to authenticated;

-- Comprovantes de pagamento: arquivo guardado no Storage e ligado ao lançamento.

alter table public.lancamentos add column if not exists comprovante_path text;

-- Bucket privado; cada arquivo fica em <empresa_id>/<obra_id>/<arquivo>.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprovantes', 'comprovantes', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
on conflict (id) do nothing;

-- Só quem é membro da empresa (primeira pasta do caminho) lê ou grava.
drop policy if exists "comprovantes_ler" on storage.objects;
create policy "comprovantes_ler" on storage.objects for select to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1]::uuid in (select public.minhas_empresas()));

drop policy if exists "comprovantes_gravar" on storage.objects;
create policy "comprovantes_gravar" on storage.objects for insert to authenticated
  with check (bucket_id = 'comprovantes' and (storage.foldername(name))[1]::uuid in (select public.minhas_empresas()));

drop policy if exists "comprovantes_apagar" on storage.objects;
create policy "comprovantes_apagar" on storage.objects for delete to authenticated
  using (bucket_id = 'comprovantes' and (storage.foldername(name))[1]::uuid in (select public.minhas_empresas()));

-- Medições de contrato (empreiteiros).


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

-- Medição de contrato: retenção de impostos, descontos e previsto mensal.

alter table public.contratos add column if not exists imposto_pct numeric(5, 2) not null default 0 check (imposto_pct >= 0 and imposto_pct <= 100);
alter table public.contratos add column if not exists inicio date;
alter table public.contrato_medicoes add column if not exists desconto numeric(14, 2) not null default 0;
alter table public.contrato_itens add column if not exists previsto numeric(8, 6)[];

-- Item do contrato ligado ao item do orçamento.

alter table public.contrato_itens add column if not exists orcamento_item_id uuid references public.orcamento_itens (id) on delete set null;

-- Medições importadas em R$ viram fração do item (ex.: 0,08653470): 8 casas para não perder centavos.

alter table public.contrato_medicao_itens alter column quantidade type numeric(18, 8);

-- Parte da medição que sai em nota fiscal (ex.: 50%): a retenção de impostos incide só sobre ela.
alter table public.contratos add column if not exists nf_pct numeric(5, 2) not null default 100 check (nf_pct >= 0 and nf_pct <= 100);

-- ===== supabase/migrations/20261201000012_logos.sql =====
-- Logos que saem no topo dos impressos/PDF: a da empresa (ex.: Alencar Martins Engenheiro Civil) e a do cliente de cada obra.
-- Guardadas como imagem reduzida (data URL) para não depender de bucket de arquivos.

alter table public.empresas add column if not exists logo text;
alter table public.obras add column if not exists logo_cliente text;

-- ===== supabase/migrations/20261201000013_cotacao_desconto_inicial.sql =====
-- Mapa de cotações no formato da planilha:
--   Soma + Adicional de frete - Desconto inicial = Subtotal (preço normal, na condição de pagamento do fornecedor)
--   Subtotal - Desconto à vista ou PIX = Total à vista ou PIX
-- A coluna "desconto" que já existia continua sendo o desconto à vista ou PIX.

alter table public.cotacao_propostas add column if not exists desconto_inicial numeric(14, 2) not null default 0;

create or replace view public.v_proposta_total with (security_invoker = true) as
select
  p.id as proposta_id,
  p.cotacao_id,
  p.fornecedor_id,
  coalesce(sum(round(i.quantidade * pr.valor_unitario, 2)), 0)::numeric(14, 2) as soma,
  count(pr.item_id)::int as itens_cotados,
  (coalesce(sum(round(i.quantidade * pr.valor_unitario, 2)), 0) + p.frete - p.desconto_inicial - p.desconto)::numeric(14, 2) as total,
  (coalesce(sum(round(i.quantidade * pr.valor_unitario, 2)), 0) + p.frete - p.desconto_inicial)::numeric(14, 2) as subtotal
from public.cotacao_propostas p
left join public.cotacao_precos pr on pr.proposta_id = p.id
left join public.cotacao_itens i on i.id = pr.item_id
group by p.id;

grant select on public.v_proposta_total to authenticated;

-- O pedido pode sair pelo total à vista/PIX (padrão) ou pelo subtotal (condição normal de pagamento).
drop function if exists public.gerar_pedido(uuid, jsonb, text);

create function public.gerar_pedido(p_proposta_id uuid, p_parcelas jsonb, p_condicao text default null, p_avista boolean default true)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cot public.cotacoes;
  v_prop public.cotacao_propostas;
  v_total numeric(14, 2);
  v_pedido uuid;
  v_n int := jsonb_array_length(coalesce(p_parcelas, '[]'));
begin
  select * into v_prop from public.cotacao_propostas where id = p_proposta_id;
  if not found then raise exception 'proposta não encontrada'; end if;
  select * into v_cot from public.cotacoes where id = v_prop.cotacao_id for update;
  if v_cot.status <> 'aberta' then raise exception 'esta cotação já virou pedido ou foi cancelada'; end if;
  if v_cot.apropriacao_id is null then raise exception 'escolha a apropriação da cotação antes de gerar o pedido'; end if;

  select case when coalesce(p_avista, true) then total else subtotal end into v_total
  from public.v_proposta_total where proposta_id = p_proposta_id;
  if v_total <= 0 then raise exception 'a proposta escolhida não tem preços'; end if;
  if v_n = 0 then raise exception 'informe ao menos uma parcela'; end if;
  if (select sum((x ->> 'valor')::numeric) from jsonb_array_elements(p_parcelas) x) <> v_total then
    raise exception 'a soma das parcelas (%) não bate com o total do pedido (%)',
      (select sum((x ->> 'valor')::numeric) from jsonb_array_elements(p_parcelas) x), v_total;
  end if;

  insert into public.pedidos (empresa_id, obra_id, cotacao_id, proposta_id, numero, fornecedor_id, total, condicao_pagamento)
  values (v_cot.empresa_id, v_cot.obra_id, v_cot.id, v_prop.id, v_cot.numero, v_prop.fornecedor_id, v_total,
          coalesce(p_condicao, case when coalesce(p_avista, true) then 'À VISTA / PIX' else v_prop.condicao_pagamento end))
  returning id into v_pedido;

  insert into public.lancamentos (
    empresa_id, obra_id, data, vencimento, valor, fornecedor_id, descricao, apropriacao_id, grupo_id, status, pedido_id
  )
  select
    v_cot.empresa_id, v_cot.obra_id, (x.value ->> 'vencimento')::date, (x.value ->> 'vencimento')::date,
    (x.value ->> 'valor')::numeric, v_prop.fornecedor_id,
    'PED' || v_cot.numero || ' - ' || v_cot.titulo || case when v_n > 1 then ' (' || x.ordinality || '/' || v_n || ')' else '' end,
    v_cot.apropriacao_id, v_cot.grupo_id, 'a_pagar', v_pedido
  from jsonb_array_elements(p_parcelas) with ordinality x;

  update public.cotacoes set status = 'pedido' where id = v_cot.id;
  return v_pedido;
end;
$$;

revoke execute on function public.gerar_pedido(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.gerar_pedido(uuid, jsonb, text, boolean) to authenticated;

-- ===== supabase/migrations/20261202000014_usuarios_aprovacao.sql =====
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

-- ===== supabase/migrations/20261203000015_assinatura.sql =====
-- Assinatura que sai nos pedidos e mapas de cotação aprovados (e nos boletins): imagem + nome de quem assina.
-- Imagem guardada reduzida (data URL), como as logos. Só o administrador altera (regra empresas_update).

alter table public.empresas add column if not exists assinatura text;
alter table public.empresas add column if not exists assinatura_nome text;

-- Importar itens de arquivo/print na cotação: categoria por item (como no orçamento)
-- e como o fornecedor cotou cada item (descrição/marca e quantidade), para as observações do mapa.

alter table public.cotacao_itens add column if not exists tipo text not null default 'material';
do $$ begin
  alter table public.cotacao_itens add constraint cotacao_itens_tipo_check check (tipo in ('material', 'servico', 'equipamento'));
exception when duplicate_object then null; end $$;

alter table public.cotacao_precos add column if not exists descricao_fornecedor text;
alter table public.cotacao_precos add column if not exists quantidade_fornecedor numeric(14, 4);

-- ===== supabase/migrations/20261203000017_prova_real_caixa.sql =====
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

-- Itens que vieram da EAP base com o preço de referência: ficam destacados até serem editados na obra.
alter table public.orcamento_itens add column if not exists preco_base boolean not null default false;

-- ===== supabase/migrations/20261215000023_boleto_linha_digitavel.sql =====
-- Boleto a pagar: guarda a linha digitável (só os dígitos) para copiar no app do banco.
alter table public.lancamentos add column if not exists linha_digitavel text
  check (linha_digitavel is null or linha_digitavel ~ '^\d{47,48}$');

-- ===== supabase/migrations/20261215000024_bm_inicio.sql =====
-- Mês do BM01 da obra: o BM de cada lançamento é contado a partir dele (BM01, BM02...), sem ligar ao número do mês.
alter table public.obras add column if not exists bm_inicio date;

-- Obras que já têm lançamentos: o mês do BM01 sai do BM mais recente (mês do último lançamento dele, menos BMs anteriores).
update public.obras o
set bm_inicio = (date_trunc('month', u.ultimo) - make_interval(months => u.numero - 1))::date
from (
  select distinct on (l.obra_id) l.obra_id, m.numero, max(l.data) over (partition by l.obra_id, m.numero) as ultimo
  from public.lancamentos l join public.medicoes m on m.id = l.medicao_id
  order by l.obra_id, m.numero desc
) u
where u.obra_id = o.id and o.bm_inicio is null;

-- ===== supabase/migrations/20261216000025_medicao_aprovacao.sql =====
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

-- ===== supabase/migrations/20261216000026_medicao_ja_no_financeiro.sql =====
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

-- ===== supabase/migrations/20261216000027_medicao_por_apropriacao.sql =====
-- Medição de contrato lançada no financeiro dividida por apropriação, conforme o item do contrato.
--  * contrato_itens.apropriacao_id: apropriação de cada item (se vazia, usa a única apropriação da etapa do item
--    no orçamento; se ainda assim não tiver, a da tela de confirmação / a do contrato).
--  * lancamentos.contrato_medicao_id: todos os lançamentos gerados por uma medição (para estornar todos juntos).
-- Idempotente.

alter table public.contrato_itens add column if not exists apropriacao_id uuid references public.apropriacoes (id) on delete set null;
alter table public.lancamentos add column if not exists contrato_medicao_id uuid references public.contrato_medicoes (id) on delete set null;
create index if not exists lancamentos_contrato_medicao_idx on public.lancamentos (contrato_medicao_id);

-- Lançamentos que já estavam ligados a uma medição (pela coluna antiga) ganham o vínculo novo.
update public.lancamentos l set contrato_medicao_id = m.id
from public.contrato_medicoes m
where m.lancamento_id = l.id and l.contrato_medicao_id is null;
