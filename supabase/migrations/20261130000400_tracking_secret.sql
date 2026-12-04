-- Maison Rosé — FEI-002-C: acompanhamento resistente a resposta perdida.
-- O navegador gera idempotencyKey + trackingSecret (crypto) antes do 1º envio e reenvia os mesmos em caso de falha.
-- O banco guarda sha256(segredo) e sha256(payload); mesma chave com conteúdo/segredo diferente é recusada.
-- Nenhum segredo volta na resposta, em URL ou em order_events.

alter table public.orders add column request_hash bytea;

create or replace function public.request_order(payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  st public.order_settings; today date;
  v_key uuid; v_name text; v_phone text; v_email text; v_date date; v_ful text; v_addr text; v_notes text;
  it jsonb; prod public.products; opts jsonb; opt_ids uuid[]; n_opts int; opt_cap int; opt_extra int; qty int;
  units_needed int := 0; lines jsonb := '[]'::jsonb; cap public.capacity_days; open_sum int; v_secret text; v_req bytea;
  existing public.orders; cust_id uuid; ord_id uuid; code text; recent int; open_today int;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'pedido inválido' using errcode = '22023'; end if;
  if octet_length(payload::text) > 8000 then raise exception 'pedido grande demais' using errcode = '22023'; end if;
  begin v_key := (payload->>'idempotencyKey')::uuid; exception when others then v_key := null; end;
  if v_key is null then raise exception 'chave do pedido ausente (idempotencyKey)' using errcode = '22023'; end if;
  -- segredo de acompanhamento gerado pelo navegador (crypto) ANTES do 1º envio; o banco guarda só o hash
  v_secret := case when jsonb_typeof(payload->'trackingSecret') = 'string' then payload->>'trackingSecret' end;
  if v_secret is null or v_secret !~ '^[A-Za-z0-9_-]{22,128}$' then raise exception 'segredo de acompanhamento ausente ou fraco (trackingSecret)' using errcode = '22023'; end if;
  v_req := digest(payload::text, 'sha256');  -- jsonb é canônico: mesma chave + mesmo conteúdo + mesmo segredo = mesmo hash

  -- reenvio do mesmo pedido (duplo clique, rede): não cria outro
  perform pg_advisory_xact_lock(hashtext('order-key:' || v_key::text));
  select * into existing from public.orders where idempotency_key = v_key;
  if existing.id is not null then
    if existing.request_hash is distinct from v_req then
      raise exception 'esta chave de pedido já foi usada com outros dados; gere uma nova' using errcode = '22023';
    end if;
    return jsonb_build_object('code', existing.public_code, 'status', existing.status, 'date', existing.event_date, 'duplicate', true);
  end if;

  select * into st from public.order_settings;
  today := (now() at time zone st.timezone)::date;

  if jsonb_typeof(payload->'name') is distinct from 'string' then raise exception 'informe seu nome' using errcode = '22023'; end if;
  v_name := btrim(payload->>'name');
  if char_length(v_name) not between 2 and 120 then raise exception 'informe seu nome' using errcode = '22023'; end if;
  v_phone := public.normalize_phone(case when jsonb_typeof(payload->'phone') = 'string' then payload->>'phone' end);
  if v_phone is null then raise exception 'informe um telefone com DDD' using errcode = '22023'; end if;
  v_email := nullif(btrim(coalesce(case when jsonb_typeof(payload->'email') = 'string' then payload->>'email' end, '')), '');
  if v_email is not null and (char_length(v_email) > 254 or v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$') then raise exception 'e-mail inválido' using errcode = '22023'; end if;
  begin v_date := (payload->>'date')::date; exception when others then v_date := null; end;
  if v_date is null or v_date < today + st.min_notice_days or v_date > today + st.horizon_days then
    raise exception 'escolha uma data entre % e % dias a partir de hoje', st.min_notice_days, st.horizon_days using errcode = '22023';
  end if;
  v_ful := payload->>'fulfillment';
  if v_ful is null or v_ful not in ('retirada', 'entrega') then raise exception 'escolha retirada ou entrega' using errcode = '22023'; end if;
  v_addr := nullif(btrim(coalesce(payload->>'address', '')), '');
  if v_ful = 'entrega' and (v_addr is null or char_length(v_addr) > 300) then raise exception 'informe o endereço de entrega' using errcode = '22023'; end if;
  if v_ful = 'retirada' then v_addr := null; end if;
  v_notes := nullif(btrim(coalesce(payload->>'notes', '')), '');
  if v_notes is not null and char_length(v_notes) > 1000 then raise exception 'detalhes muito longos' using errcode = '22023'; end if;
  if jsonb_typeof(payload->'items') is distinct from 'array' or jsonb_array_length(payload->'items') not between 1 and 10 then
    raise exception 'escolha de 1 a 10 itens' using errcode = '22023';
  end if;

  for it in select * from jsonb_array_elements(payload->'items') loop
    if jsonb_typeof(it) <> 'object' then raise exception 'item inválido' using errcode = '22023'; end if;
    select * into prod from public.products where slug = it->>'slug' and published;
    if prod.id is null then raise exception 'produto indisponível' using errcode = '22023'; end if;
    if jsonb_typeof(it->'qty') is distinct from 'number' or (it->>'qty') !~ '^[1-5]$' then raise exception 'quantidade entre 1 e 5' using errcode = '22023'; end if;
    qty := (it->>'qty')::int;
    opts := coalesce(it->'options', '[]'::jsonb);
    if jsonb_typeof(opts) <> 'array' or jsonb_array_length(opts) > 6 then raise exception 'opção inválida' using errcode = '22023'; end if;
    begin
      select coalesce(array_agg(distinct x::uuid), '{}') into opt_ids from jsonb_array_elements_text(opts) x;
    exception when others then raise exception 'opção inválida' using errcode = '22023';
    end;
    if cardinality(opt_ids) <> jsonb_array_length(opts) then raise exception 'opção repetida' using errcode = '22023'; end if;
    select count(*), coalesce(sum(capacity_extra), 0), coalesce(sum(extra_cents), 0) into n_opts, opt_cap, opt_extra
      from public.product_options where product_id = prod.id and active and id = any (opt_ids);
    if n_opts <> cardinality(opt_ids) then raise exception 'opção inválida para este produto' using errcode = '22023'; end if;
    if exists (select 1 from public.product_options where id = any (opt_ids) and kind in ('tamanho', 'recheio', 'cobertura')
               group by kind having count(*) > 1) then
      raise exception 'escolha só uma opção de cada tipo (tamanho, recheio, cobertura)' using errcode = '22023';
    end if;
    units_needed := units_needed + (prod.capacity_units + opt_cap) * qty;
    lines := lines || jsonb_build_object('product_id', prod.id, 'name', prod.name, 'options', to_jsonb(opt_ids), 'qty', qty,
      'price', prod.published_price_cents, 'extra', opt_extra, 'cap', (prod.capacity_units + opt_cap) * qty,
      'snap', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'label', label, 'extraCents', extra_cents) order by sort), '[]'::jsonb)
               from public.product_options where id = any (opt_ids)));
  end loop;

  -- disponibilidade indicativa (não reserva): dia aberto e com sobra frente aos confirmados
  select * into cap from public.capacity_days where day = v_date;
  if cap.day is null or cap.capacity_units - cap.used_units < units_needed then
    raise exception 'sem disponibilidade para esta data' using errcode = 'P0001';
  end if;

  -- limite por telefone e global, serializados (atômicos sob concorrência)
  perform pg_advisory_xact_lock(hashtext('order-phone:' || v_phone));
  select count(*) into recent from public.orders o join public.customers c on c.id = o.customer_id
   where c.phone = v_phone and o.created_at > now() - interval '1 day';
  if recent >= st.max_requests_per_phone_day then raise exception 'muitos pedidos hoje para este telefone; fale com a loja' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtext('order-global'));
  select count(*) into open_today from public.orders where source = 'site' and status = 'solicitado' and created_at > now() - interval '1 day';
  if open_today >= st.max_open_requests_per_day then raise exception 'recebemos muitos pedidos agora; tente mais tarde ou fale com a loja' using errcode = 'P0001'; end if;

  insert into public.customers (name, phone, email, is_demo) values (v_name, v_phone, v_email, st.demo_mode) returning id into cust_id;
  loop
    code := public.make_public_code();
    exit when not exists (select 1 from public.orders where public_code = code);
  end loop;
  insert into public.orders (public_code, tracking_token_hash, request_hash, idempotency_key, customer_id, event_date, fulfillment, address, notes, capacity_units, is_demo)
  values (code, digest(v_secret, 'sha256'), v_req, v_key, cust_id, v_date, v_ful, v_addr, v_notes, units_needed, st.demo_mode)
  returning id into ord_id;
  insert into public.order_items (order_id, product_id, product_name, option_ids, options_snapshot, qty, unit_price_cents, extra_cents, capacity_units)
  select ord_id, (l->>'product_id')::uuid, l->>'name', array(select jsonb_array_elements_text(l->'options'))::uuid[], l->'snap',
         (l->>'qty')::int, (l->>'price')::int, (l->>'extra')::int, (l->>'cap')::int
  from jsonb_array_elements(lines) l;
  insert into public.order_events (order_id, to_status, note, actor) values (ord_id, 'solicitado', 'pedido feito pelo site', null);

  -- nada secreto na resposta: o cliente já tem o segredo; resposta perdida = reenviar igual
  return jsonb_build_object('code', code, 'status', 'solicitado', 'date', v_date);
end $$;

drop function public.order_status_public(text, uuid);
create or replace function public.order_status_public(code text, token text)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('code', o.public_code, 'status', o.status, 'date', o.event_date, 'fulfillment', o.fulfillment,
    'quotedTotalCents', o.quoted_total_cents,
    'items', (select jsonb_agg(jsonb_build_object('name', i.product_name, 'qty', i.qty, 'options', (select jsonb_agg(e->>'label') from jsonb_array_elements(i.options_snapshot) e)))
              from public.order_items i where i.order_id = o.id))
  from public.orders o
  where o.public_code = code and token is not null and o.tracking_token_hash = digest(token, 'sha256')
$$;

revoke execute on function public.request_order(jsonb), public.order_status_public(text, text) from public;
grant execute on function public.request_order(jsonb), public.order_status_public(text, text) to anon, authenticated;
