-- Medição de contrato: retenção de impostos, outros descontos por medição e previsto mensal por item
-- (cronograma físico-financeiro do empreiteiro: fração do item prevista em cada mês).

alter table public.contratos add column if not exists imposto_pct numeric(5, 2) not null default 0 check (imposto_pct >= 0 and imposto_pct <= 100);
alter table public.contratos add column if not exists inicio date;
alter table public.contrato_medicoes add column if not exists desconto numeric(14, 2) not null default 0;
alter table public.contrato_itens add column if not exists previsto numeric(8, 6)[];
