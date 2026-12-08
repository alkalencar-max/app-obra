-- Aba Empreiteiro: orçamento de mão de obra do empreiteiro (estrutura até reboco e contrapiso).
-- É uma cotação como as de compras (aparece em Cotações e usa o mesmo mapa), com tipo = 'empreiteiro' e:
--   * rateio de cada item pelas etapas do orçamento (para entrar no Orçamento já apropriado);
--   * itens "construídos" (entram no subtotal e no R$/m² construído);
--   * empreiteiro escolhido para o orçamento, contrato de medição gerado a partir dela;
--   * cronograma físico-financeiro por item (fração prevista em cada mês, igual ao contrato).

alter table public.cotacoes add column if not exists tipo text not null default 'compra';
do $$ begin
  alter table public.cotacoes add constraint cotacoes_tipo_check check (tipo in ('compra', 'empreiteiro'));
exception when duplicate_object then null; end $$;
-- Sem chave estrangeira de propósito: uma segunda ligação cotacoes <-> cotacao_propostas deixa ambíguo o
-- "cotacao_propostas(...)" das consultas (a API devolve erro e as listas de cotações ficam vazias).
alter table public.cotacoes add column if not exists proposta_escolhida_id uuid;
alter table public.cotacoes drop constraint if exists cotacoes_proposta_escolhida_id_fkey;
alter table public.cotacoes add column if not exists contrato_id uuid references public.contratos (id) on delete set null;
alter table public.cotacoes add column if not exists escopo_incluso text;
alter table public.cotacoes add column if not exists escopo_nao_incluso text;
alter table public.cotacoes add column if not exists inicio date;

-- rateio: [{"etapa": "ESTRUTURA", "pct": 54}, ...] (pelo nome da etapa; soma 100)
alter table public.cotacao_itens add column if not exists rateio jsonb not null default '[]';
alter table public.cotacao_itens add column if not exists construido boolean not null default false;
-- Fração prevista do item em cada mês do cronograma (mês 1 = cotacoes.inicio), como contrato_itens.previsto.
alter table public.cotacao_itens add column if not exists previsto numeric[];

alter table public.cotacao_propostas add column if not exists validade text;

-- Linhas do orçamento que vieram da cotação do empreiteiro (trocar o empreiteiro substitui essas linhas).
alter table public.orcamento_itens add column if not exists cotacao_id uuid references public.cotacoes (id) on delete set null;
create index if not exists orcamento_itens_cotacao_idx on public.orcamento_itens (cotacao_id);

-- Item do contrato que veio de um item da cotação do empreiteiro (para atualizar o contrato pela cotação).
alter table public.contrato_itens add column if not exists cotacao_item_id uuid references public.cotacao_itens (id) on delete set null;
