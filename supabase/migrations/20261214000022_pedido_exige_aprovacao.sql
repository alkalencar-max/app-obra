-- Pedido de compra só com a cotação aprovada (colaborador) e do fornecedor aprovado.
-- O administrador continua podendo gerar direto. Se o colaborador mexer em preços, fornecedores
-- ou itens de uma cotação já aprovada, ela volta a aguardar aprovação (como já acontece com a cotação em si).

create or replace function public.gerar_pedido(p_proposta_id uuid, p_parcelas jsonb, p_condicao text default null, p_avista boolean default true)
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

  if auth.uid() is not null and not public.sou_admin(v_cot.empresa_id) then
    if v_cot.aprovado_em is null then
      raise exception 'A cotação ainda não foi aprovada pelo administrador: o pedido só pode ser gerado depois da aprovação.';
    end if;
    if v_cot.proposta_escolhida_id is not null and v_cot.proposta_escolhida_id <> p_proposta_id then
      raise exception 'O pedido precisa ser do fornecedor aprovado na cotação.';
    end if;
  end if;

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

-- Colaborador mudou preço, fornecedor ou item de cotação aprovada (e ainda aberta): volta a aguardar aprovação.
-- Correção: "salvar" sem mudar nada (o mapa regrava todas as linhas) não tira mais a aprovação.
create or replace function public.cotacao_alterada()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cot uuid;
  v_empresa uuid;
begin
  if auth.uid() is null then
    return null;
  end if;
  if tg_op = 'UPDATE' and to_jsonb(new) = to_jsonb(old) then
    return null;
  end if;
  if tg_op = 'DELETE' then
    v_cot := old.cotacao_id;
    v_empresa := old.empresa_id;
  else
    v_cot := new.cotacao_id;
    v_empresa := new.empresa_id;
  end if;
  if public.sou_admin(v_empresa) then
    return null;
  end if;
  update public.cotacoes set aprovado_em = null, aprovado_por = null
  where id = v_cot and status = 'aberta' and aprovado_em is not null;
  return null;
end;
$$;
