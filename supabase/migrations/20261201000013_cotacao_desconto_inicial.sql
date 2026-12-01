-- Mapa de cotações no formato da planilha:
--   Soma + Adicional de frete - Desconto inicial = Subtotal (preço normal, na condição de pagamento do fornecedor)
--   Subtotal - Desconto à vista ou PIX = Total à vista ou PIX
-- A coluna "desconto" que já existia continua sendo o desconto à vista ou PIX.

alter table public.cotacao_propostas add column if not exists desconto_inicial numeric(14, 2) not null default 0;

create or replace view public.v_proposta_total with (security_invoker = true) as
select
  p.id as proposta_id,
  p.cotacao_id,
  p.fornecedor_id,
  coalesce(sum(round(i.quantidade * pr.valor_unitario, 2)), 0)::numeric(14, 2) as soma,
  count(pr.item_id)::int as itens_cotados,
  (coalesce(sum(round(i.quantidade * pr.valor_unitario, 2)), 0) + p.frete - p.desconto_inicial - p.desconto)::numeric(14, 2) as total,
  (coalesce(sum(round(i.quantidade * pr.valor_unitario, 2)), 0) + p.frete - p.desconto_inicial)::numeric(14, 2) as subtotal
from public.cotacao_propostas p
left join public.cotacao_precos pr on pr.proposta_id = p.id
left join public.cotacao_itens i on i.id = pr.item_id
group by p.id;

grant select on public.v_proposta_total to authenticated;

-- O pedido pode sair pelo total à vista/PIX (padrão) ou pelo subtotal (condição normal de pagamento).
drop function if exists public.gerar_pedido(uuid, jsonb, text);

create function public.gerar_pedido(p_proposta_id uuid, p_parcelas jsonb, p_condicao text default null, p_avista boolean default true)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_cot public.cotacoes;
  v_prop public.cotacao_propostas;
  v_total numeric(14, 2);
  v_pedido uuid;
  v_n int := jsonb_array_length(coalesce(p_parcelas, '[]'));
begin
  select * into v_prop from public.cotacao_propostas where id = p_proposta_id;
  if not found then raise exception 'proposta não encontrada'; end if;
  select * into v_cot from public.cotacoes where id = v_prop.cotacao_id for update;
  if v_cot.status <> 'aberta' then raise exception 'esta cotação já virou pedido ou foi cancelada'; end if;
  if v_cot.apropriacao_id is null then raise exception 'escolha a apropriação da cotação antes de gerar o pedido'; end if;

  select case when coalesce(p_avista, true) then total else subtotal end into v_total
  from public.v_proposta_total where proposta_id = p_proposta_id;
  if v_total <= 0 then raise exception 'a proposta escolhida não tem preços'; end if;
  if v_n = 0 then raise exception 'informe ao menos uma parcela'; end if;
  if (select sum((x ->> 'valor')::numeric) from jsonb_array_elements(p_parcelas) x) <> v_total then
    raise exception 'a soma das parcelas (%) não bate com o total do pedido (%)',
      (select sum((x ->> 'valor')::numeric) from jsonb_array_elements(p_parcelas) x), v_total;
  end if;

  insert into public.pedidos (empresa_id, obra_id, cotacao_id, proposta_id, numero, fornecedor_id, total, condicao_pagamento)
  values (v_cot.empresa_id, v_cot.obra_id, v_cot.id, v_prop.id, v_cot.numero, v_prop.fornecedor_id, v_total,
          coalesce(p_condicao, case when coalesce(p_avista, true) then 'À VISTA / PIX' else v_prop.condicao_pagamento end))
  returning id into v_pedido;

  insert into public.lancamentos (
    empresa_id, obra_id, data, vencimento, valor, fornecedor_id, descricao, apropriacao_id, grupo_id, status, pedido_id
  )
  select
    v_cot.empresa_id, v_cot.obra_id, (x.value ->> 'vencimento')::date, (x.value ->> 'vencimento')::date,
    (x.value ->> 'valor')::numeric, v_prop.fornecedor_id,
    'PED' || v_cot.numero || ' - ' || v_cot.titulo || case when v_n > 1 then ' (' || x.ordinality || '/' || v_n || ')' else '' end,
    v_cot.apropriacao_id, v_cot.grupo_id, 'a_pagar', v_pedido
  from jsonb_array_elements(p_parcelas) with ordinality x;

  update public.cotacoes set status = 'pedido' where id = v_cot.id;
  return v_pedido;
end;
$$;

revoke execute on function public.gerar_pedido(uuid, jsonb, text, boolean) from public, anon;
grant execute on function public.gerar_pedido(uuid, jsonb, text, boolean) to authenticated;
