-- Medição de contrato lançada no financeiro dividida por apropriação, conforme o item do contrato.
--  * contrato_itens.apropriacao_id: apropriação de cada item (se vazia, usa a única apropriação da etapa do item
--    no orçamento; se ainda assim não tiver, a da tela de confirmação / a do contrato).
--  * lancamentos.contrato_medicao_id: todos os lançamentos gerados por uma medição (para estornar todos juntos).
-- Idempotente.

alter table public.contrato_itens add column if not exists apropriacao_id uuid references public.apropriacoes (id) on delete set null;
alter table public.lancamentos add column if not exists contrato_medicao_id uuid references public.contrato_medicoes (id) on delete set null;
create index if not exists lancamentos_contrato_medicao_idx on public.lancamentos (contrato_medicao_id);

-- Lançamentos que já estavam ligados a uma medição (pela coluna antiga) ganham o vínculo novo.
update public.lancamentos l set contrato_medicao_id = m.id
from public.contrato_medicoes m
where m.lancamento_id = l.id and l.contrato_medicao_id is null;
