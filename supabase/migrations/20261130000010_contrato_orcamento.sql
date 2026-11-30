-- Item do contrato pode vir do orçamento da obra (cadastro único: orçamento -> contrato do empreiteiro).

alter table public.contrato_itens add column if not exists orcamento_item_id uuid references public.orcamento_itens (id) on delete set null;
