-- Medições importadas em R$ viram fração do item (ex.: 0,08653470): 8 casas para não perder centavos.

alter table public.contrato_medicao_itens alter column quantidade type numeric(18, 8);

-- Parte da medição que sai em nota fiscal (ex.: 50%): a retenção de impostos incide só sobre ela.
alter table public.contratos add column if not exists nf_pct numeric(5, 2) not null default 100 check (nf_pct >= 0 and nf_pct <= 100);
