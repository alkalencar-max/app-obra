-- Cotação do empreiteiro: coeficiente de equivalência por item (área equivalente = quantidade x coeficiente).
-- Itens "Casa - Geral" (construido = true) formam o pacote de preço fechado; o R$/m² usa a área equivalente.
alter table public.cotacao_itens add column if not exists coeficiente numeric(8, 4) not null default 1;
