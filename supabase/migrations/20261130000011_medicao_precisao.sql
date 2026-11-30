-- Medições importadas em R$ viram fração do item (ex.: 0,08653470): 8 casas para não perder centavos.

alter table public.contrato_medicao_itens alter column quantidade type numeric(18, 8);
