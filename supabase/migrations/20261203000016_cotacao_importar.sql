-- Importar itens de arquivo/print na cotação: categoria por item (como no orçamento)
-- e como o fornecedor cotou cada item (descrição/marca e quantidade), para as observações do mapa.

alter table public.cotacao_itens add column if not exists tipo text not null default 'material';
do $$ begin
  alter table public.cotacao_itens add constraint cotacao_itens_tipo_check check (tipo in ('material', 'servico', 'equipamento'));
exception when duplicate_object then null; end $$;

alter table public.cotacao_precos add column if not exists descricao_fornecedor text;
alter table public.cotacao_precos add column if not exists quantidade_fornecedor numeric(14, 4);
