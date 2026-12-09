-- EAP do orçamento como fonte única dos itens do empreiteiro.
--   * Cada subitem da abertura do m² (cotacoes.abertura[].item) e cada item da cotação (cotacao_itens.orcamento_item_id,
--     coluna que já existia para compras) pode apontar para um item do orçamento. Ao escolher o empreiteiro, o preço
--     dele vai para esse mesmo item (em vez de criar linhas "MO ..." novas), e o contrato de medição usa o mesmo item.
--   * orcamento_itens.preco_cotacao_id: o item da EAP está com o preço que veio desta cotação. Trocar o empreiteiro só
--     atualiza o preço; tirar o empreiteiro zera a quantidade. O item nunca é apagado.
--   * modelos_abertura: abertura em % salva com nome (ex.: "Fase cinza padrão") para reaproveitar em outras obras.
-- Tudo é idempotente e não muda as obras que já existem (sem vínculo, tudo funciona como antes).

alter table public.orcamento_itens add column if not exists preco_cotacao_id uuid references public.cotacoes (id) on delete set null;
create index if not exists orcamento_itens_preco_cotacao_idx on public.orcamento_itens (preco_cotacao_id);

create table if not exists public.modelos_abertura (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas (id) on delete cascade,
  nome text not null,
  -- [{"descricao", "peso", "etapa", "item" (descrição do item da EAP), "previsto": [frações por mês]}]
  subitens jsonb not null default '[]',
  created_at timestamptz not null default now(),
  unique (empresa_id, nome)
);

alter table public.modelos_abertura enable row level security;
drop policy if exists modelos_abertura_ler on public.modelos_abertura;
drop policy if exists modelos_abertura_incluir on public.modelos_abertura;
drop policy if exists modelos_abertura_alterar on public.modelos_abertura;
drop policy if exists modelos_abertura_excluir on public.modelos_abertura;
create policy modelos_abertura_ler on public.modelos_abertura for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy modelos_abertura_incluir on public.modelos_abertura for insert to authenticated
  with check (public.posso(empresa_id, array['compras', 'orcamento']));
create policy modelos_abertura_alterar on public.modelos_abertura for update to authenticated
  using (public.posso(empresa_id, array['compras', 'orcamento'])) with check (public.posso(empresa_id, array['compras', 'orcamento']));
create policy modelos_abertura_excluir on public.modelos_abertura for delete to authenticated
  using (public.posso(empresa_id, array['compras', 'orcamento']));
grant select, insert, update, delete on public.modelos_abertura to authenticated;

-- ---------------------------------------------------------------------------
-- Cabeçalho da obra (como a aba "Cabeçalho" da planilha)
-- ---------------------------------------------------------------------------
alter table public.obras add column if not exists responsavel_tecnico text;
alter table public.obras add column if not exists uso text;
alter table public.obras add column if not exists area_equivalente numeric(12, 2);

-- ---------------------------------------------------------------------------
-- Quantitativo: medições da obra (ambientes, paredes, concreto...). Cada linha pode ficar ligada a um item da EAP
-- (orçamento) e/ou a um item da cotação do empreiteiro: a quantidade desses itens passa a ser a soma das linhas ligadas.
-- Quantidade = vezes x comprimento x largura x altura (o que estiver preenchido) - desconto (vãos).
-- ---------------------------------------------------------------------------
create table if not exists public.quantitativo_linhas (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  obra_id uuid not null,
  ordem int not null default 0,
  grupo text not null default 'GERAL',
  descricao text not null,
  unidade text,
  vezes numeric(14, 4) not null default 1,
  comprimento numeric(14, 4),
  largura numeric(14, 4),
  altura numeric(14, 4),
  desconto numeric(14, 4) not null default 0,
  quantidade numeric(14, 4) generated always as (
    round(vezes * coalesce(comprimento, 1) * coalesce(largura, 1) * coalesce(altura, 1) - desconto, 4)
  ) stored,
  orcamento_item_id uuid references public.orcamento_itens (id) on delete set null,
  cotacao_item_id uuid references public.cotacao_itens (id) on delete set null,
  obs text,
  created_at timestamptz not null default now(),
  foreign key (obra_id, empresa_id) references public.obras (id, empresa_id) on delete cascade
);
create index if not exists quantitativo_linhas_obra_idx on public.quantitativo_linhas (obra_id, grupo, ordem);
create index if not exists quantitativo_linhas_orc_idx on public.quantitativo_linhas (orcamento_item_id);
create index if not exists quantitativo_linhas_cot_idx on public.quantitativo_linhas (cotacao_item_id);

alter table public.quantitativo_linhas enable row level security;
drop policy if exists quantitativo_linhas_ler on public.quantitativo_linhas;
drop policy if exists quantitativo_linhas_incluir on public.quantitativo_linhas;
drop policy if exists quantitativo_linhas_alterar on public.quantitativo_linhas;
drop policy if exists quantitativo_linhas_excluir on public.quantitativo_linhas;
create policy quantitativo_linhas_ler on public.quantitativo_linhas for select to authenticated
  using (empresa_id in (select public.minhas_empresas()));
create policy quantitativo_linhas_incluir on public.quantitativo_linhas for insert to authenticated
  with check (public.posso(empresa_id, array['orcamento']));
create policy quantitativo_linhas_alterar on public.quantitativo_linhas for update to authenticated
  using (public.posso(empresa_id, array['orcamento'])) with check (public.posso(empresa_id, array['orcamento']));
create policy quantitativo_linhas_excluir on public.quantitativo_linhas for delete to authenticated
  using (public.posso(empresa_id, array['orcamento']));
grant select, insert, update, delete on public.quantitativo_linhas to authenticated;

-- O item ligado recebe a soma das linhas (só da mesma obra). Item que ficou sem linhas mantém a última quantidade.
create or replace function public.quantitativo_aplicar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_obra uuid := coalesce(new.obra_id, old.obra_id);
  v_orc uuid;
  v_cot uuid;
begin
  foreach v_orc in array array_remove(array[old.orcamento_item_id, new.orcamento_item_id], null) loop
    update public.orcamento_itens i
      set quantidade = s.q
      from (select sum(quantidade) q from public.quantitativo_linhas where orcamento_item_id = v_orc) s
      where i.id = v_orc and i.obra_id = v_obra and s.q is not null and i.quantidade is distinct from s.q;
  end loop;
  foreach v_cot in array array_remove(array[old.cotacao_item_id, new.cotacao_item_id], null) loop
    update public.cotacao_itens ci
      set quantidade = s.q
      from (select sum(quantidade) q from public.quantitativo_linhas where cotacao_item_id = v_cot) s,
           public.cotacoes c
      where ci.id = v_cot and c.id = ci.cotacao_id and c.obra_id = v_obra and s.q is not null and s.q > 0 and ci.quantidade is distinct from s.q;
  end loop;
  return null;
end;
$$;
revoke execute on function public.quantitativo_aplicar() from public, anon;

drop trigger if exists quantitativo_aplicar on public.quantitativo_linhas;
create trigger quantitativo_aplicar after insert or update or delete on public.quantitativo_linhas
  for each row execute function public.quantitativo_aplicar();
