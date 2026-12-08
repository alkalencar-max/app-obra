-- Itens que vieram da EAP base com o preço de referência: ficam destacados até serem editados na obra.
alter table public.orcamento_itens add column if not exists preco_base boolean not null default false;
