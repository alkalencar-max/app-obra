-- Abertura do preço do m² do empreiteiro em subitens (como o cronograma físico-financeiro do empreiteiro):
--   cotacoes.abertura: [{"id", "descricao", "peso", "etapa", "previsto": [frações por mês]}]
--     o valor de cada subitem = total dos itens marcados "na abertura" x peso / soma dos pesos;
--   cotacao_itens.na_abertura: o item (ex.: área construída térreo e superior) é aberto nesses subitens;
--   contrato_itens.cotacao_sub: item do contrato que veio de um subitem da abertura.
alter table public.cotacoes add column if not exists abertura jsonb not null default '[]';
alter table public.cotacao_itens add column if not exists na_abertura boolean not null default false;
alter table public.contrato_itens add column if not exists cotacao_sub text;
