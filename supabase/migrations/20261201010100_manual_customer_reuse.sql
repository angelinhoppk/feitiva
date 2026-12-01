create index customers_normalized_phone_idx on public.customers (public.normalize_phone(phone), is_demo, id);

create function public.admin_find_customers_by_phone(raw_phone text)
returns table (id uuid, name text, phone text, email text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  normalized text;
begin
  perform public.assert_admin();
  if char_length(raw_phone) <= 40 then
    normalized := public.normalize_phone(raw_phone);
  end if;
  if normalized is null then
    raise exception 'Informe um telefone com DDD.' using errcode = '22023';
  end if;
  return query select c.id, c.name, c.phone, c.email
    from public.customers c
    where public.normalize_phone(c.phone) = normalized
      and c.is_demo = (select s.demo_mode from public.order_settings s)
    order by c.id limit 25;
end;
$$;

revoke all on function public.admin_find_customers_by_phone(text) from public, anon, authenticated;
grant execute on function public.admin_find_customers_by_phone(text) to authenticated;

create or replace function public.admin_create_order(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  st public.order_settings; today date; idem uuid; request_digest bytea; existing public.orders;
  customer_name text; normalized_phone text; customer_email text; event_day date; fulfillment text; address text; notes text;
  field text; quoted integer; customer_id uuid; new_order_id uuid; code text;
  item jsonb; product public.products; options jsonb; option_ids uuid[]; snapshot jsonb; option_count integer;
  option_capacity integer; extra_cents integer; quantity integer; item_capacity integer; customization text;
  units_needed integer := 0; lines jsonb := '[]'::jsonb;
begin
  perform public.assert_admin();
  if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text) > 16000 then
    raise exception 'pedido inválido' using errcode = '22023';
  end if;
  if coalesce(payload->>'idempotencyKey', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise exception 'chave do pedido inválida' using errcode = '22023';
  end if;
  idem := (payload->>'idempotencyKey')::uuid;
  request_digest := extensions.digest(payload::text, 'sha256');
  perform pg_advisory_xact_lock(hashtext('order-key:' || idem::text));
  select * into existing from public.orders where idempotency_key = idem;
  if found then
    if existing.source <> 'painel' or existing.request_hash is distinct from request_digest then
      raise exception 'esta chave de pedido já foi usada com outros dados' using errcode = '22023';
    end if;
    return jsonb_build_object('code', existing.public_code, 'status', existing.status, 'date', existing.event_date, 'duplicate', true);
  end if;

  foreach field in array array['name', 'phone', 'email', 'address', 'notes'] loop
    if coalesce(jsonb_typeof(payload->field), 'null') not in ('string', 'null') then
      raise exception 'campo de texto inválido' using errcode = '22023';
    end if;
  end loop;
  customer_name := btrim(payload->>'name');
  if customer_name is null or char_length(customer_name) not between 2 and 120 then
    raise exception 'informe o nome do cliente' using errcode = '22023';
  end if;
  normalized_phone := public.normalize_phone(payload->>'phone');
  if normalized_phone is null or char_length(btrim(payload->>'phone')) > 40 then
    raise exception 'informe um telefone com DDD' using errcode = '22023';
  end if;
  customer_email := nullif(btrim(payload->>'email'), '');
  if customer_email is not null and (char_length(customer_email) > 254 or customer_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'e-mail inválido' using errcode = '22023';
  end if;
  select * into strict st from public.order_settings;
  today := (now() at time zone st.timezone)::date;
  if coalesce(payload->>'date', '') ~ '^\d{4}-\d{2}-\d{2}$' then
    begin
      event_day := (payload->>'date')::date;
    exception when invalid_datetime_format or datetime_field_overflow then
      event_day := null;
    end;
  end if;
  if event_day is null or event_day not between today + st.min_notice_days and today + st.horizon_days then
    raise exception 'escolha uma data entre % e % dias a partir de hoje', st.min_notice_days, st.horizon_days using errcode = '22023';
  end if;
  fulfillment := payload->>'fulfillment';
  address := nullif(btrim(payload->>'address'), '');
  notes := nullif(btrim(payload->>'notes'), '');
  if fulfillment is null or fulfillment not in ('retirada', 'entrega') then
    raise exception 'escolha retirada ou entrega' using errcode = '22023';
  end if;
  if (fulfillment = 'entrega' and address is null) or char_length(address) > 300 then
    raise exception 'informe o endereço de entrega' using errcode = '22023';
  end if;
  if char_length(notes) > 1000 then raise exception 'observações muito longas' using errcode = '22023'; end if;
  if jsonb_typeof(payload->'quotedTotalCents') is distinct from 'number' or (payload->>'quotedTotalCents') !~ '^\d{1,8}$' then
    raise exception 'valor do orçamento inválido' using errcode = '22023';
  end if;
  quoted := (payload->>'quotedTotalCents')::integer;
  if quoted > 10000000 then raise exception 'valor do orçamento inválido' using errcode = '22023'; end if;

  if jsonb_typeof(payload->'items') is distinct from 'array' then
    raise exception 'escolha de 1 a 10 itens' using errcode = '22023';
  end if;
  if jsonb_array_length(payload->'items') not between 1 and 10 then
    raise exception 'escolha de 1 a 10 itens' using errcode = '22023';
  end if;
  for item in select value from jsonb_array_elements(payload->'items') loop
    if jsonb_typeof(item) <> 'object' or coalesce(item->>'productId', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      raise exception 'item inválido' using errcode = '22023';
    end if;
    select * into product from public.products where id = (item->>'productId')::uuid;
    if not found then raise exception 'produto não encontrado' using errcode = '22023'; end if;
    if jsonb_typeof(item->'qty') is distinct from 'number' or (item->>'qty') !~ '^[1-5]$' then
      raise exception 'quantidade entre 1 e 5' using errcode = '22023';
    end if;
    quantity := (item->>'qty')::integer;
    if coalesce(jsonb_typeof(item->'customization'), 'null') not in ('string', 'null') then
      raise exception 'personalização inválida' using errcode = '22023';
    end if;
    customization := nullif(btrim(item->>'customization'), '');
    if char_length(customization) > 300 then raise exception 'personalização muito longa' using errcode = '22023'; end if;
    options := coalesce(item->'options', '[]'::jsonb);
    if jsonb_typeof(options) <> 'array' then raise exception 'opção inválida' using errcode = '22023'; end if;
    if jsonb_array_length(options) > 6 then raise exception 'opção inválida' using errcode = '22023'; end if;
    begin
      select coalesce(array_agg(distinct value::uuid), '{}') into option_ids from jsonb_array_elements_text(options);
    exception when invalid_text_representation then
      raise exception 'opção inválida' using errcode = '22023';
    end;
    select count(*), coalesce(sum(o.capacity_extra), 0), coalesce(sum(o.extra_cents), 0),
      coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'label', o.label, 'extraCents', o.extra_cents) order by o.sort, o.id), '[]')
    into option_count, option_capacity, extra_cents, snapshot
    from public.product_options o where o.product_id = product.id and o.active and o.id = any(option_ids);
    if option_count <> jsonb_array_length(options) then
      raise exception 'opção inválida ou repetida para este produto' using errcode = '22023';
    end if;
    if exists (select 1 from jsonb_array_elements(snapshot) s
      where s->>'kind' in ('tamanho', 'recheio', 'cobertura') group by s->>'kind' having count(*) > 1) then
      raise exception 'escolha só uma opção de cada tipo (tamanho, recheio, cobertura)' using errcode = '22023';
    end if;
    item_capacity := (product.capacity_units + option_capacity) * quantity;
    units_needed := units_needed + item_capacity;
    lines := lines || jsonb_build_object('product_id', product.id, 'product_name', product.name, 'qty', quantity,
      'option_ids', option_ids, 'options_snapshot', snapshot, 'unit_price_cents', product.published_price_cents,
      'extra_cents', extra_cents, 'capacity_units', item_capacity, 'customization', customization);
  end loop;

  if not exists (select 1 from public.capacity_days where day = event_day and capacity_units - used_units >= units_needed) then
    raise exception 'sem disponibilidade para esta data' using errcode = 'P0001';
  end if;
  if payload->>'customerId' is null then
    insert into public.customers (name, phone, email, is_demo)
    values (customer_name, normalized_phone, customer_email, st.demo_mode) returning id into customer_id;
  else
    if (payload->>'customerId') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
      raise exception 'cliente selecionado inválido' using errcode = '22023';
    end if;
    select c.id into customer_id from public.customers c
      where c.id = (payload->>'customerId')::uuid and c.is_demo = st.demo_mode
        and public.normalize_phone(c.phone) = normalized_phone
        and lower(btrim(c.name)) = lower(customer_name)
        and lower(nullif(btrim(c.email), '')) is not distinct from lower(customer_email)
      for share;
    if customer_id is null then
      raise exception 'cliente selecionado não corresponde aos contatos informados' using errcode = '22023';
    end if;
  end if;
  loop
    code := public.make_public_code();
    insert into public.orders (public_code, tracking_token_hash, request_hash, idempotency_key, customer_id,
      event_date, fulfillment, address, notes, capacity_units, source, is_demo)
    values (code, extensions.gen_random_bytes(32), request_digest, idem, customer_id,
      event_day, fulfillment, case when fulfillment = 'entrega' then address end, notes, units_needed, 'painel', st.demo_mode)
    on conflict (public_code) do nothing returning id into new_order_id;
    exit when found;
  end loop;
  insert into public.order_items (order_id, product_id, product_name, qty, option_ids, options_snapshot,
    unit_price_cents, extra_cents, capacity_units, customization)
  select new_order_id, line.product_id, line.product_name, line.qty, line.option_ids, line.options_snapshot,
    line.unit_price_cents, line.extra_cents, line.capacity_units, line.customization
  from jsonb_populate_recordset(null::public.order_items, lines) line;
  insert into public.order_events (order_id, to_status, note) values (new_order_id, 'solicitado', 'pedido feito pelo painel');
  perform public.admin_quote_order(new_order_id, quoted);
  return jsonb_build_object('code', code, 'status', 'orcado', 'date', event_day, 'duplicate', false);
end $$;
