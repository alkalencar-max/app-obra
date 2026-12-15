-- Mês do BM01 da obra: o BM de cada lançamento é contado a partir dele (BM01, BM02...), sem ligar ao número do mês.
alter table public.obras add column if not exists bm_inicio date;

-- Obras que já têm lançamentos: o mês do BM01 sai do BM mais recente (mês do último lançamento dele, menos BMs anteriores).
update public.obras o
set bm_inicio = (date_trunc('month', u.ultimo) - make_interval(months => u.numero - 1))::date
from (
  select distinct on (l.obra_id) l.obra_id, m.numero, max(l.data) over (partition by l.obra_id, m.numero) as ultimo
  from public.lancamentos l join public.medicoes m on m.id = l.medicao_id
  order by l.obra_id, m.numero desc
) u
where u.obra_id = o.id and o.bm_inicio is null;
