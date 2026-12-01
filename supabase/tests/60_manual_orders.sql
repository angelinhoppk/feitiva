\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'admin-f@example.test');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-0000000000f1');

set local role anon;
do $$ begin
  begin
    perform public.admin_create_order('{}');
    raise exception 'anon conseguiu executar a RPC';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  begin
    perform public.admin_create_order('{}');
    raise exception 'não administrador conseguiu executar a RPC';
  exception when insufficient_privilege then null;
  end;
end $$;

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f1', true);
do $$
declare
  event_day date := (now() at time zone 'America/Sao_Paulo')::date + 30;
  product uuid; large uuid; other_option uuid; payload jsonb; result jsonb; retry jsonb; created public.orders;
begin
  select id into strict product from public.products where slug = 'framboesa-real';
  select id into strict large from public.product_options where product_id = product and capacity_extra = 1;
  select id into other_option from public.product_options where product_id <> product limit 1;
  insert into public.capacity_days (day, capacity_units) values (event_day, 4)
  on conflict on constraint capacity_days_pkey do update set capacity_units = 4;
  payload := jsonb_build_object('idempotencyKey', gen_random_uuid(), 'name', 'Cliente de teste',
    'phone', '+55 (11) 95555-0101', 'date', event_day, 'fulfillment', 'entrega', 'address', 'Endereço fictício',
    'notes', 'Teste', 'quotedTotalCents', 25000, 'items', jsonb_build_array(jsonb_build_object(
      'productId', product, 'qty', 2, 'options', jsonb_build_array(large), 'customization', 'Texto no topo')));
  begin
    perform public.admin_create_order(payload - 'address');
    raise exception 'entrega sem endereço foi aceita';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_create_order(jsonb_set(payload, '{items,0,options}', jsonb_build_array(other_option)));
    raise exception 'opção de outro produto foi aceita';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_create_order(jsonb_set(payload, '{items,0,qty}', '3'));
    raise exception 'quantidade acima da capacidade foi aceita' using errcode = 'XX000';
  exception when raise_exception then
    if sqlerrm <> 'sem disponibilidade para esta data' then raise; end if;
  end;
  result := public.admin_create_order(payload);
  retry := public.admin_create_order(payload);
  select * into strict created from public.orders where public_code = result->>'code';
  if result->>'status' <> 'orcado' or retry->>'code' <> result->>'code' or retry->>'duplicate' <> 'true'
    or created.source <> 'painel' or created.capacity_reserved or created.capacity_units <> 4
    or created.quoted_total_cents <> 25000 or created.quoted_at is null
    or (select used_units from public.capacity_days c where c.day = event_day) <> 0
    or not exists (select 1 from public.order_items where order_id = created.id and customization = 'Texto no topo' and extra_cents = 4500)
    or (select array_agg(to_status order by id) from public.order_events where order_id = created.id and actor = auth.uid())
      is distinct from array['solicitado', 'orcado'] then
    raise exception 'encomenda, capacidade, orçamento, histórico ou reenvio incorretos';
  end if;
  begin
    perform public.admin_create_order(payload || '{"quotedTotalCents":1}');
    raise exception 'chave reutilizada com dados diferentes foi aceita';
  exception when invalid_parameter_value then null;
  end;
  perform public.admin_set_order_status(created.id, 'confirmado');
  if (select used_units from public.capacity_days c where c.day = event_day) <> 4 then raise exception 'confirmação não reservou'; end if;
  perform public.admin_set_order_status(created.id, 'cancelado');
  if (select used_units from public.capacity_days c where c.day = event_day) <> 0 then raise exception 'cancelamento não liberou'; end if;
  begin
    update public.cost_settings set pct_fees = 0.6, default_margin = 0.4;
    raise exception 'taxas mais margem de 100%% foram aceitas';
  exception when check_violation then null;
  end;
  raise notice 'ok - RPC administrativa, validação, idempotência, histórico, capacidade e limite de taxas';
end $$;
rollback;
