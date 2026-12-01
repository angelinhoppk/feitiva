-- FEI-002-R3 · Pacote 1 (A-01, A-05, A-09): abuso na entrada pública, cliente recorrente, search_path.
-- Limites por cliente aplicados DENTRO das RPCs públicas (chamada direta à RPC não escapa).
-- O cliente é identificado pelo cabeçalho do gateway configurado em abuse_private.settings (guardado só como hash).
-- Isto NÃO substitui rate-limit/captcha de borda: chamadas inválidas não deixam contador (rollback).

create schema if not exists abuse_private;
revoke all on schema abuse_private from public;

create table abuse_private.settings (
  id boolean primary key default true check (id),
  ip_header text not null default 'x-forwarded-for' check (ip_header ~ '^[a-z0-9-]{1,64}$'),
  ip_position text not null default 'first' check (ip_position in ('first', 'last')),
  order_per_hour integer not null default 5 check (order_per_hour between 1 and 10000),
  order_per_day integer not null default 15 check (order_per_day between 1 and 100000),
  status_per_10min integer not null default 30 check (status_per_10min between 1 and 100000),
  dates_per_10min integer not null default 120 check (dates_per_10min between 1 and 100000),
  catalog_per_10min integer not null default 120 check (catalog_per_10min between 1 and 100000),
  phone_hard_per_day integer not null default 10 check (phone_hard_per_day between 1 and 1000)
);
insert into abuse_private.settings default values;

create table abuse_private.rate_buckets (
  scope text not null,
  client bytea not null,
  window_start timestamptz not null,
  hits integer not null,
  primary key (scope, client, window_start)
);
alter table abuse_private.settings enable row level security;
alter table abuse_private.rate_buckets enable row level security;

-- Identificador do cliente: hash do IP informado pelo gateway; sem cabeçalho = um único balde compartilhado (fail-closed).
create function abuse_private.client_key() returns bytea language plpgsql stable set search_path = '' as $$
declare s abuse_private.settings; raw text; parts text[];
begin
  select * into strict s from abuse_private.settings;
  begin raw := (nullif(current_setting('request.headers', true), '')::json) ->> s.ip_header; exception when others then raw := null; end;
  parts := string_to_array(coalesce(raw, ''), ',');
  raw := btrim(case when s.ip_position = 'last' then parts[cardinality(parts)] else parts[1] end);
  return extensions.digest('mr-client:' || coalesce(nullif(raw, ''), 'sem-cabecalho'), 'sha256');
end $$;

-- Contador atômico por janela fixa. Recusa quando passa do limite.
create function abuse_private.hit(bucket text, max_hits integer, span interval) returns void language plpgsql volatile set search_path = '' as $$
#variable_conflict use_column
declare k bytea := abuse_private.client_key(); w timestamptz := date_bin(span, now(), timestamptz '2000-01-01'); n integer;
begin
  insert into abuse_private.rate_buckets as b (scope, client, window_start, hits) values (bucket, k, w, 1)
  on conflict on constraint rate_buckets_pkey do update set hits = b.hits + 1
  returning b.hits into n;
  if n > max_hits then
    raise exception 'muitas solicitações deste dispositivo; aguarde alguns minutos ou fale com a loja' using errcode = 'P0001', hint = 'rate_limited';
  end if;
  if n = 1 then delete from abuse_private.rate_buckets b where b.client = k and b.window_start < now() - interval '2 days'; end if;
end $$;
revoke all on all functions in schema abuse_private from public, anon, authenticated;

alter table public.orders add column review_reason text check (char_length(review_reason) <= 200);
alter table public.customers add column merged_into uuid references public.customers on delete restrict,
  add column anonymized_at timestamptz;
create index customers_phone_name_idx on public.customers (phone, lower(btrim(name))) where merged_into is null;

-- A-09: ninguém além do dono cria objetos em public (search_path de funções antigas inclui public)
revoke create on schema public from public, anon, authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admin_users a where a.user_id = auth.uid())
$$;
create or replace function public.assert_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'acesso restrito ao painel' using errcode = '42501'; end if;
end $$;
create or replace function public.make_public_code()
returns text language sql volatile set search_path = '' as $$
  select 'MR-' || upper(substr(translate(encode(extensions.gen_random_bytes(6), 'base64'), '+/=0O1Il', 'XYZ'), 1, 6))
$$;

create or replace function public.public_catalog()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare ab abuse_private.settings;
begin
  select * into strict ab from abuse_private.settings;
  perform abuse_private.hit('catalog', ab.catalog_per_10min, interval '10 minutes');
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'slug', p.slug, 'name', p.name, 'description', p.description, 'image', p.image_path, 'serves', p.serves,
    'priceCents', p.published_price_cents,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'label', o.label, 'extraCents', o.extra_cents) order by o.sort), '[]'::jsonb)
                from public.product_options o where o.product_id = p.id and o.active))
    order by p.sort, p.name), '[]'::jsonb)
  from public.products p where p.published);
end $$;

create or replace function public.order_status_public(code text, token text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare ab abuse_private.settings;
begin
  select * into strict ab from abuse_private.settings;
  perform abuse_private.hit('status', ab.status_per_10min, interval '10 minutes');
  if code is null or octet_length(code) not between 1 and 64
      or token is null or octet_length(token) not between 22 and 128 or token !~ '^[A-Za-z0-9_-]+$' then
    return null;
  end if;
  return (select jsonb_build_object('code', o.public_code, 'status', o.status, 'date', o.event_date, 'fulfillment', o.fulfillment,
      'quotedTotalCents', o.quoted_total_cents,
      'items', (select jsonb_agg(jsonb_build_object('name', i.product_name, 'qty', i.qty,
        'options', (select jsonb_agg(e->>'label') from jsonb_array_elements(i.options_snapshot) e)) order by i.id)
        from public.order_items i where i.order_id = o.id))
    from public.orders o
    where o.public_code = code and o.tracking_token_hash = extensions.digest(token, 'sha256'));
end $$;

create or replace function public.public_available_dates(product_slug text, option_ids uuid[] default '{}')
returns date[] language plpgsql volatile security definer set search_path = '' as $$
declare ab abuse_private.settings; result date[];
begin
  select * into strict ab from abuse_private.settings;
  perform abuse_private.hit('dates', ab.dates_per_10min, interval '10 minutes');
  with product as (
    select p.id, p.capacity_units from public.products p
    where p.published and p.slug = case when octet_length(product_slug) <= 60 then product_slug end
      and cardinality(option_ids) <= 6
  ), options as (
    select o.id, o.kind, o.capacity_extra from public.product_options o join product p on o.product_id = p.id
    where o.active and o.id = any(option_ids)
  ), need as (
    select capacity_units + (select coalesce(sum(capacity_extra), 0) from options) as units from product
    where (select count(*) from options) = cardinality(option_ids)
      and not exists (select 1 from options where kind in ('tamanho','recheio','cobertura') group by kind having count(*) > 1)
  )
  select coalesce(array_agg(c.day order by c.day), '{}'::date[]) into result
  from public.capacity_days c cross join public.order_settings s cross join need
  where c.day between (now() at time zone s.timezone)::date + s.min_notice_days and (now() at time zone s.timezone)::date + s.horizon_days
    and c.capacity_units - c.used_units >= need.units;
  return result;
end $$;

create or replace function public.request_order(payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  st public.order_settings; today date;
  v_key uuid; v_name text; v_phone text; v_email text; v_date date; v_ful text; v_addr text; v_notes text;
  it jsonb; prod public.products; opts jsonb; opt_ids uuid[]; n_opts int; opt_cap int; opt_extra int; qty int;
  units_needed int := 0; lines jsonb := '[]'::jsonb; cap public.capacity_days; open_sum int; v_secret text; v_req bytea;
  existing public.orders; cust_id uuid; ord_id uuid; code text; recent int; open_today int; ab abuse_private.settings; review text;
begin
  select * into strict ab from abuse_private.settings;
  -- limite por cliente (IP do gateway) ANTES de qualquer validação: vale também para chamadas diretas à RPC
  perform abuse_private.hit('order_hour', ab.order_per_hour, interval '1 hour');
  perform abuse_private.hit('order_day', ab.order_per_day, interval '1 day');
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'pedido inválido' using errcode = '22023'; end if;
  if octet_length(payload::text) > 8000 then raise exception 'pedido grande demais' using errcode = '22023'; end if;
  begin v_key := (payload->>'idempotencyKey')::uuid; exception when others then v_key := null; end;
  if v_key is null then raise exception 'chave do pedido ausente (idempotencyKey)' using errcode = '22023'; end if;
  -- segredo de acompanhamento gerado pelo navegador (crypto) ANTES do 1º envio; o banco guarda só o hash
  v_secret := case when jsonb_typeof(payload->'trackingSecret') = 'string' then payload->>'trackingSecret' end;
  if v_secret is null or v_secret !~ '^[A-Za-z0-9_-]{22,128}$' then raise exception 'segredo de acompanhamento ausente ou fraco (trackingSecret)' using errcode = '22023'; end if;
  v_req := extensions.digest(payload::text, 'sha256');  -- jsonb é canônico: mesma chave + mesmo conteúdo + mesmo segredo = mesmo hash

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
  -- telefone (não verificado): acima do limite suave o pedido entra para revisão; só o teto duro recusa.
  -- Volume global alto também vira revisão, nunca recusa (evita que pedidos falsos fechem a loja).
  perform pg_advisory_xact_lock(hashtext('order-phone:' || v_phone));
  select count(*) into recent from public.orders o join public.customers c on c.id = o.customer_id
   where c.phone = v_phone and o.created_at > now() - interval '1 day';
  if recent >= ab.phone_hard_per_day then raise exception 'muitos pedidos hoje para este telefone; fale com a loja' using errcode = '22023'; end if;
  if recent >= st.max_requests_per_phone_day then review := 'telefone com muitos pedidos no dia'; end if;
  select count(*) into open_today from public.orders where source = 'site' and status = 'solicitado' and created_at > now() - interval '1 day';
  if open_today >= st.max_open_requests_per_day then review := coalesce(review || '; ', '') || 'volume de pedidos acima do normal'; end if;

  -- cliente existente: mesmo telefone normalizado + mesmo nome (sem diferenciar maiúsculas), mesmo ambiente
  select c.id into cust_id from public.customers c
   where c.phone = v_phone and lower(btrim(c.name)) = lower(v_name) and c.is_demo = st.demo_mode and c.merged_into is null and c.anonymized_at is null
   order by c.id limit 1;
  if cust_id is null then
    insert into public.customers (name, phone, email, is_demo) values (v_name, v_phone, v_email, st.demo_mode) returning id into cust_id;
  elsif v_email is not null then
    update public.customers set email = coalesce(email, v_email) where id = cust_id;
  end if;
  loop
    code := public.make_public_code();
    exit when not exists (select 1 from public.orders where public_code = code);
  end loop;
  insert into public.orders (public_code, tracking_token_hash, request_hash, idempotency_key, customer_id, event_date, fulfillment, address, notes, capacity_units, is_demo, review_reason)
  values (code, extensions.digest(v_secret, 'sha256'), v_req, v_key, cust_id, v_date, v_ful, v_addr, v_notes, units_needed, st.demo_mode, review)
  returning id into ord_id;
  insert into public.order_items (order_id, product_id, product_name, option_ids, options_snapshot, qty, unit_price_cents, extra_cents, capacity_units)
  select ord_id, (l->>'product_id')::uuid, l->>'name', array(select jsonb_array_elements_text(l->'options'))::uuid[], l->'snap',
         (l->>'qty')::int, (l->>'price')::int, (l->>'extra')::int, (l->>'cap')::int
  from jsonb_array_elements(lines) l;
  insert into public.order_events (order_id, to_status, note, actor) values (ord_id, 'solicitado', 'pedido feito pelo site', null);

  -- nada secreto na resposta: o cliente já tem o segredo; resposta perdida = reenviar igual
  return jsonb_build_object('code', code, 'status', 'solicitado', 'date', v_date);
end $$;

-- A-05: unificação de cadastros duplicados sem reescrever histórico financeiro (append-only):
-- o cadastro absorvido aponta para o principal; relatórios usam o principal.
create table public.customer_merges (
  id bigint generated always as identity primary key,
  kept_id uuid not null references public.customers on delete restrict,
  merged_id uuid not null references public.customers on delete restrict,
  reason text not null check (char_length(reason) between 3 and 300),
  actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
alter table public.customer_merges enable row level security;
revoke all on public.customer_merges from public, anon, authenticated;
grant select on public.customer_merges to authenticated;
create policy admin_read on public.customer_merges for select to authenticated using ((select public.is_admin()));
create trigger customer_merges_append_only before update or delete on public.customer_merges for each row execute function public.forbid_change();

create function public.admin_merge_customers(keep_id uuid, merge_id uuid, reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k public.customers; m public.customers; moved integer;
begin
  perform public.assert_admin();
  if keep_id is null or merge_id is null or keep_id = merge_id then raise exception 'Escolha dois cadastros diferentes.' using errcode = '22023'; end if;
  if reason is null or char_length(btrim(reason)) not between 3 and 300 then raise exception 'Informe o motivo da unificação.' using errcode = '22023'; end if;
  -- ordem fixa de travas evita deadlock entre unificações simultâneas
  perform 1 from public.customers c where c.id in (keep_id, merge_id) order by c.id for update;
  select * into strict k from public.customers c where c.id = keep_id;
  select * into strict m from public.customers c where c.id = merge_id;
  if k.merged_into is not null or m.merged_into is not null then raise exception 'Cadastro já unificado.' using errcode = '22023'; end if;
  if k.is_demo <> m.is_demo then raise exception 'Não unifique cadastros de demonstração com reais.' using errcode = '22023'; end if;
  if k.anonymized_at is not null or m.anonymized_at is not null then raise exception 'Cadastro anonimizado não pode ser unificado.' using errcode = '22023'; end if;
  update public.customers c set merged_into = keep_id where c.id = merge_id;
  insert into public.customer_merges (kept_id, merged_id, reason, actor) values (keep_id, merge_id, btrim(reason), auth.uid());
  select count(*) into moved from public.orders o where o.customer_id = merge_id;
  return jsonb_build_object('kept', keep_id, 'merged', merge_id, 'orders', moved);
end $$;

revoke all on function public.admin_merge_customers(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_merge_customers(uuid, uuid, text) to authenticated;
revoke all on function public.public_catalog(), public.request_order(jsonb), public.order_status_public(text, text),
  public.public_available_dates(text, uuid[]), public.make_public_code() from public, anon, authenticated;
grant execute on function public.public_catalog(), public.request_order(jsonb), public.order_status_public(text, text),
  public.public_available_dates(text, uuid[]) to anon, authenticated;
