\set ON_ERROR_STOP on
begin;
insert into auth.users (id,email) values ('00000000-0000-0000-0000-0000000000a7','estoque@example.test');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-0000000000a7');

set local role anon;
do $$ begin
  begin perform public.admin_inventory_overview(); raise exception 'anon acessou estoque';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if exists (select 1 from public.suppliers) then raise exception 'RLS expôs fornecedores'; end if;
  begin perform public.admin_inventory('enable_orders','{}',gen_random_uuid()); raise exception 'usuário comum alterou estoque';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a7',true);

do $$
declare
  ingredient uuid; supplier uuid; product uuid; purchase uuid; line uuid; first_order uuid; second_order uuid; chosen uuid;
  d date := (now() at time zone 'America/Sao_Paulo')::date; order_day date := d + 20;
  payload jsonb; retry_key uuid := gen_random_uuid(); reply jsonb; status text; amount bigint; available numeric;
begin
  select id into strict ingredient from public.ingredients where name = 'Farinha de trigo';
  select id into strict product from public.products where slug = 'framboesa-real';
  begin
    insert into public.suppliers(name) values ('Gravação direta');
    raise exception 'gravação direta permitida';
  exception when insufficient_privilege then null; end;
  supplier := (public.admin_inventory('supplier',jsonb_build_object('name','Fornecedor fictício','active',true,'leadDays',2,
    'ingredients',jsonb_build_array(ingredient)),gen_random_uuid())->>'id')::uuid;
  perform public.admin_inventory('profile',jsonb_build_object('ingredientId',ingredient,'sku','far','minimum',100,'target',3500,
    'supplierId',supplier,'active',true),gen_random_uuid());
  payload := jsonb_build_object('supplierId',supplier,'date',d,'freightCents',101,'expensesCents',0,'discountCents',0,
    'items',jsonb_build_array(jsonb_build_object('ingredientId',ingredient,'quantity',2,'unit','kg','unitCents',1000)));
  begin
    perform public.admin_inventory('purchase',jsonb_set(payload,'{items,0,unit}','"l"'),gen_random_uuid());
    raise exception 'conversão incompatível aceita';
  exception when invalid_parameter_value then null; end;
  purchase := (public.admin_inventory('purchase',payload,gen_random_uuid())->>'id')::uuid;
  select id into strict line from public.purchase_items where purchase_id = purchase;
  if exists(select 1 from public.inventory_batches) then raise exception 'compra em rascunho gerou estoque'; end if;
  perform public.admin_inventory('order_purchase',jsonb_build_object('id',purchase),gen_random_uuid());
  payload := jsonb_build_object('id',purchase,'date',d,'items',jsonb_build_array(
    jsonb_build_object('itemId',line,'quantity',500,'unit','g','batchCode','A','expires',d+30)));
  reply := public.admin_inventory('receive',payload,retry_key);
  if public.admin_inventory('receive',payload,retry_key) <> reply then raise exception 'reenvio não idempotente'; end if;
  select p.status into status from public.purchases p where p.id = purchase;
  if status <> 'partial' then raise exception 'recebimento parcial não registrado'; end if;
  if (select received_cents from public.purchase_items where id = line) <> 525 then raise exception 'rateio parcial incorreto'; end if;
  begin
    perform public.admin_inventory('receive',jsonb_set(payload,'{items,0,quantity}','5000'),gen_random_uuid());
    raise exception 'excesso aceito' using errcode = 'XX000';
  exception when raise_exception then
    if sqlerrm <> 'Recebimento excede a quantidade pendente.' then raise; end if;
  end;
  perform public.admin_inventory('receive',jsonb_set(jsonb_set(payload,'{items,0,quantity}','1500'),'{items,0,batchCode}','"B"'),gen_random_uuid());
  select p.status into status from public.purchases p where p.id = purchase;
  select sum(remaining_cents) into amount from public.inventory_batches where ingredient_id = ingredient;
  if status <> 'received' or amount <> 2101 then raise exception 'recebimento completo ou custo incorreto'; end if;
  select (stock->>'available')::numeric into available from jsonb_array_elements(public.admin_inventory_overview()->'stock') stock
    where stock->>'id'=ingredient::text;
  if available is distinct from 2000 then raise exception 'conversão ou visão de estoque incorreta'; end if;

  perform public.admin_inventory('enable_orders','{}',gen_random_uuid());
  while extract(isodow from order_day) = 1 loop order_day := order_day+1; end loop;
  payload := jsonb_build_object('idempotencyKey',gen_random_uuid(),'name','Cliente fictício','phone','11955550101',
    'date',order_day,'fulfillment','retirada','quotedTotalCents',20000,
    'items',jsonb_build_array(jsonb_build_object('productId',product,'qty',1)));
  reply := public.admin_create_order(payload);
  select id into strict first_order from public.orders where public_code = reply->>'code';
  begin
    perform public.admin_set_order_status(first_order,'confirmado');
    raise exception 'confirmação sem estoque foi aceita' using errcode = 'XX000';
  exception when raise_exception then
    if sqlerrm not like 'Estoque elegível insuficiente%' then raise; end if;
  end;
  if (select o.status from public.orders o where id=first_order) <> 'orcado' or exists(select 1 from public.order_inventory_requirements r where r.order_id=first_order) then
    raise exception 'falha de reserva deixou mutações';
  end if;
  for chosen in select ingredient_id from public.recipe_items where recipe_id = (
    select id from public.recipes where product_id=product order by version desc limit 1
  ) and ingredient_id <> ingredient loop
    perform public.admin_inventory('intake',jsonb_build_object('ingredientId',chosen,'quantity',100000,
      'unit',(select purchase_unit from public.ingredients where id=chosen),'totalCents',100000,'date',d,'batchCode','Base','reason','Saldo inicial fictício'),gen_random_uuid());
  end loop;
  perform public.admin_inventory('intake',jsonb_build_object('ingredientId',ingredient,'quantity',500,'unit','g','totalCents',100,
    'date',d-2,'expires',d-1,'batchCode','Vencido','reason','Saldo inicial fictício'),gen_random_uuid());
  perform public.admin_inventory('intake',jsonb_build_object('ingredientId',ingredient,'quantity',500,'unit','g','totalCents',100,
    'date',d,'expires',d+25,'batchCode','FEFO','reason','Saldo inicial fictício'),gen_random_uuid());
  perform public.admin_set_order_status(first_order,'confirmado');
  if not exists(select 1 from public.inventory_batches where batch_code='FEFO' and reserved_qty > 0)
    or exists(select 1 from public.inventory_batches where batch_code='Vencido' and reserved_qty > 0) then raise exception 'falha FEFO'; end if;
  perform public.admin_set_order_status(first_order,'cancelado');
  if exists(select 1 from public.inventory_batches where reserved_qty > 0) then raise exception 'reserva não liberada'; end if;
  reply := public.admin_create_order(jsonb_set(payload,'{idempotencyKey}',to_jsonb(gen_random_uuid())));
  select id into strict second_order from public.orders where public_code=reply->>'code';
  perform public.admin_set_order_status(second_order,'confirmado');
  perform public.admin_set_order_status(second_order,'em_producao');
  select sum(remaining_cents) into amount from public.inventory_batches;
  perform public.admin_set_order_status(second_order,'cancelado');
  if not exists(select 1 from public.inventory_movements where kind='consume' and reference_id=second_order)
    or amount is distinct from (select sum(remaining_cents) from public.inventory_batches) then raise exception 'consumo restaurado indevidamente'; end if;
  raise notice 'ok - compras, recebimento, custos, reservas, FEFO, cancelamento e autorização';
end $$;
rollback;
