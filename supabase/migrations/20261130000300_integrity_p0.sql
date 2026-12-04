-- Maison Rosé — FEI-002-B (P0): invariantes de dados após auditoria da FEI-002-A.
-- P0-1 admin não contorna RPCs (publicação, estados, capacidade, histórico); fichas imutáveis.
-- P0-2 unidade da ficha compatível com a unidade de compra; NaN/Infinity/limites; paridade JS/SQL.
-- P0-3 pedido público não reserva capacidade; limite por telefone atômico; idempotência; snapshots;
--      orçamento explícito; token de acompanhamento só em hash.

-- =====================================================================
-- P0-1  Privilégios mínimos. Mutação sensível só por RPC security definer.
-- =====================================================================
revoke insert, update, delete on public.products, public.recipes, public.recipe_items, public.price_simulations,
  public.capacity_days, public.customers, public.orders, public.order_items, public.order_events,
  public.cost_settings, public.order_settings, public.units, public.admin_users from authenticated;

-- catálogo: editar texto/foto/ordem/capacidade; preço publicado e visibilidade só por RPC; sem DELETE (arquivar = despublicar)
grant insert (slug, name, description, image_path, serves, capacity_units, sort, is_demo) on public.products to authenticated;
grant update (name, description, image_path, serves, capacity_units, sort, is_demo) on public.products to authenticated;
-- opções e ingredientes: CRUD direto (com triggers de integridade); pedidos guardam snapshot das opções
grant insert, update, delete on public.product_options to authenticated;
grant insert, update, delete on public.ingredients to authenticated;
-- capacidade: criar dia e mudar o total; used_units só pelas RPCs; constraint impede total < usado
grant insert (day, capacity_units) on public.capacity_days to authenticated;
grant update (capacity_units) on public.capacity_days to authenticated;
-- CRM básico
grant insert (name, phone, email, is_demo) on public.customers to authenticated;
grant update (name, phone, email) on public.customers to authenticated;
-- encomendas: só anotações; status, orçamento e capacidade por RPC
grant update (notes) on public.orders to authenticated;
-- parâmetros
grant update (labor_hour_cents, overhead_monthly_cents, units_monthly, fixed_fee_cents, pct_fees, default_margin) on public.cost_settings to authenticated;
grant update (min_notice_days, horizon_days, max_requests_per_phone_day) on public.order_settings to authenticated;

-- Auditoria append-only: nem funções security definer conseguem alterar/apagar.
create or replace function public.forbid_change() returns trigger language plpgsql as $$
begin raise exception '% é somente inclusão (histórico/auditoria)', tg_table_name using errcode = '42501'; end $$;
create trigger price_simulations_append_only before update or delete on public.price_simulations for each row execute function public.forbid_change();
create trigger order_events_append_only before update or delete on public.order_events for each row execute function public.forbid_change();
-- Fichas técnicas são imutáveis: mudar = nova versão (create_recipe_version).
create trigger recipes_immutable before update or delete on public.recipes for each row execute function public.forbid_change();
create trigger recipe_items_immutable before update or delete on public.recipe_items for each row execute function public.forbid_change();
-- Sem DELETE em cascata a partir de produto/encomenda (FKs viram restrict).
alter table public.product_options drop constraint product_options_product_id_fkey,
  add constraint product_options_product_id_fkey foreign key (product_id) references public.products (id) on delete restrict;
alter table public.recipes drop constraint recipes_product_id_fkey,
  add constraint recipes_product_id_fkey foreign key (product_id) references public.products (id) on delete restrict;
alter table public.recipe_items drop constraint recipe_items_recipe_id_fkey,
  add constraint recipe_items_recipe_id_fkey foreign key (recipe_id) references public.recipes (id) on delete restrict;
alter table public.price_simulations drop constraint price_simulations_product_id_fkey,
  add constraint price_simulations_product_id_fkey foreign key (product_id) references public.products (id) on delete restrict;
alter table public.order_items drop constraint order_items_order_id_fkey,
  add constraint order_items_order_id_fkey foreign key (order_id) references public.orders (id) on delete restrict;
alter table public.order_events drop constraint order_events_order_id_fkey,
  add constraint order_events_order_id_fkey foreign key (order_id) references public.orders (id) on delete restrict;

-- Histórico de publicações de preço
create table public.price_publications (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products (id) on delete restrict,
  simulation_id uuid not null references public.price_simulations (id) on delete restrict,
  old_price_cents integer,
  new_price_cents integer not null,
  actor uuid not null,
  created_at timestamptz not null default now()
);
alter table public.price_publications enable row level security;
revoke all on public.price_publications from anon, authenticated;
grant select on public.price_publications to authenticated;
create policy admin_read on public.price_publications for select to authenticated using (public.is_admin());
create trigger price_publications_append_only before update or delete on public.price_publications for each row execute function public.forbid_change();

-- =====================================================================
-- P0-2  Compatibilidade de unidades e validação numérica
-- =====================================================================
create or replace function public.unit_dim(code text) returns text language sql stable set search_path = public as $$
  select dimension from public.units where units.code = unit_dim.code
$$;

create or replace function public.check_recipe_item_unit() returns trigger language plpgsql set search_path = public as $$
declare pu text;
begin
  select purchase_unit into pu from public.ingredients where id = new.ingredient_id;
  if public.unit_dim(new.unit) is distinct from public.unit_dim(pu) then
    raise exception 'ficha em % para ingrediente comprado em % (dimensões diferentes)', new.unit, pu using errcode = '22023';
  end if;
  return new;
end $$;
create trigger recipe_items_unit_compat before insert on public.recipe_items for each row execute function public.check_recipe_item_unit();

create or replace function public.check_ingredient_unit_change() returns trigger language plpgsql set search_path = public as $$
begin
  if public.unit_dim(new.purchase_unit) is distinct from public.unit_dim(old.purchase_unit)
     and exists (select 1 from public.recipe_items where ingredient_id = new.id) then
    raise exception 'ingrediente usado em fichas em %: a unidade de compra precisa continuar na mesma dimensão', public.unit_dim(old.purchase_unit) using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger ingredients_unit_compat before update on public.ingredients for each row execute function public.check_ingredient_unit_change();

alter table public.ingredients add constraint ingredients_limits check (purchase_qty <= 1000000 and purchase_cost_cents <= 100000000);
alter table public.recipe_items add constraint recipe_items_limits check (qty <= 1000000);
alter table public.recipes add constraint recipes_limits check (yield_units <= 10000 and labor_minutes <= 100000 and packaging_cents <= 10000000);

-- Lê um número do JSON: ausente/null = 0; precisa ser number JSON (texto, vazio, NaN, Infinity → erro); 0..1e9.
create or replace function public.json_num(p jsonb, key text) returns numeric language plpgsql immutable as $$
declare v jsonb := p -> key; n numeric;
begin
  if v is null or jsonb_typeof(v) = 'null' then return 0; end if;
  if jsonb_typeof(v) <> 'number' then raise exception '%: valor inválido', key using errcode = '22023'; end if;
  n := v::numeric;
  if n < 0 then raise exception '%: não pode ser negativo', key using errcode = '22023'; end if;
  if n > 1e9 then raise exception '%: valor acima do limite', key using errcode = '22023'; end if;
  return n;
end $$;

create or replace function public.calc_price(p jsonb)
returns jsonb language plpgsql immutable as $$
declare
  ing numeric; pack numeric; lh numeric; lr numeric; om numeric; um numeric; ff numeric; pf numeric; mg numeric;
  labor numeric; overhead numeric; variable numeric; total numeric; denom numeric; price numeric; fees numeric; profit numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then raise exception 'parâmetros inválidos' using errcode = '22023'; end if;
  ing := public.json_num(p, 'ingredientCost'); pack := public.json_num(p, 'packagingCost');
  lh := public.json_num(p, 'laborHours'); lr := public.json_num(p, 'laborHourCost');
  om := public.json_num(p, 'overheadMonthly'); um := public.json_num(p, 'unitsMonthly');
  ff := public.json_num(p, 'fixedFees'); pf := public.json_num(p, 'pctFees'); mg := public.json_num(p, 'margin');
  if om > 0 and um = 0 then raise exception 'produção do mês precisa ser maior que zero para ratear despesas' using errcode = '22023'; end if;
  denom := 1 - pf - mg;
  if denom <= 0 then raise exception 'taxas + margem precisam somar menos de 100%%' using errcode = '22023'; end if;
  labor := lh * lr;
  overhead := case when um > 0 then om / um else 0 end;
  variable := ing + pack + labor + ff;
  total := variable + overhead;
  price := round(total / denom, 2);
  fees := price * pf;
  profit := price - total - fees;
  return jsonb_build_object(
    'breakdown', jsonb_build_object('ingredients', round(ing, 2), 'packaging', round(pack, 2), 'labor', round(labor, 2), 'overhead', round(overhead, 2), 'fixedFees', round(ff, 2)),
    'totalCost', round(total, 2), 'variableCost', round(variable, 2), 'price', price,
    'pctFeesValue', round(fees, 2), 'profit', round(profit, 2),
    'marginOnRevenue', case when price > 0 then round(profit / price, 6) else 0 end,
    'markupOnCost', case when total > 0 then round(price / total - 1, 6) else 0 end);
end $$;

-- Mesmas regras de simulateDiscount/breakEven do JS (entradas já arredondadas ao centavo).
create or replace function public.discount_result(price numeric, discount numeric, total_cost numeric, pct_fees numeric)
returns jsonb language plpgsql immutable as $$
declare fp numeric; pr numeric;
begin
  if least(price, discount, total_cost, pct_fees) < 0 then raise exception 'valores não podem ser negativos' using errcode = '22023'; end if;
  if discount >= 1 then raise exception 'desconto precisa ser menor que 100%%' using errcode = '22023'; end if;
  if pct_fees >= 1 then raise exception 'taxas precisam ser menores que 100%%' using errcode = '22023'; end if;
  fp := round(price * (1 - discount), 2);
  pr := fp - total_cost - fp * pct_fees;
  return jsonb_build_object('price', fp, 'profit', round(pr, 2), 'marginOnRevenue', case when fp > 0 then round(pr / fp, 6) else 0 end);
end $$;

create or replace function public.break_even_units(price numeric, variable_cost numeric, pct_fees numeric, overhead_monthly numeric)
returns integer language plpgsql immutable as $$
declare c numeric;
begin
  if pct_fees >= 1 then raise exception 'taxas precisam ser menores que 100%%' using errcode = '22023'; end if;
  c := price * (1 - pct_fees) - variable_cost;
  if c <= 0 then return null; end if;
  return ceil(overhead_monthly / c)::int;
end $$;

-- Snapshot: compara dimensão da ficha com a da compra; custo sem arredondamento intermediário.
create or replace function public.recipe_cost_snapshot(rid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.recipes; items jsonb; net numeric; bad text;
begin
  perform public.assert_admin();
  select * into r from public.recipes where id = rid;
  if r.id is null then raise exception 'ficha técnica não encontrada' using errcode = 'P0002'; end if;
  select string_agg(i.name, ', ') into bad
    from public.recipe_items ri join public.ingredients i on i.id = ri.ingredient_id
   where ri.recipe_id = rid and public.unit_dim(ri.unit) is distinct from public.unit_dim(i.purchase_unit);
  if bad is not null then raise exception 'unidades incompatíveis na ficha: %', bad using errcode = '22023'; end if;
  with x as (
    select i.name, ri.qty, ri.unit, i.purchase_qty, i.purchase_unit, i.purchase_cost_cents,
           public.ingredient_cost_per_base(i) as cpb, ri.qty * u.to_base as base_qty
    from public.recipe_items ri join public.ingredients i on i.id = ri.ingredient_id join public.units u on u.code = ri.unit
    where ri.recipe_id = rid)
  select coalesce(jsonb_agg(jsonb_build_object('ingredient', name, 'qty', qty, 'unit', unit,
           'purchaseQty', purchase_qty, 'purchaseUnit', purchase_unit, 'purchaseCostCents', purchase_cost_cents,
           'costPerBase', cpb, 'cost', base_qty * cpb) order by name), '[]'::jsonb),
         coalesce(sum(base_qty * cpb), 0)
    into items, net from x;
  return jsonb_build_object('recipeId', r.id, 'version', r.version, 'yieldUnits', r.yield_units, 'lossPct', r.loss_pct,
    'items', items, 'netCost', net, 'grossCost', net / (1 - r.loss_pct),
    'ingredientCostPerUnit', net / (1 - r.loss_pct) / r.yield_units,
    'packagingCents', r.packaging_cents, 'laborMinutes', r.labor_minutes);
end $$;

drop function public.save_price_simulation(uuid, numeric, numeric, numeric);
drop function public.simulate_price(uuid, numeric, numeric, numeric);

create or replace function public.simulate_price(pid uuid, margin numeric default null, pct_fees numeric default null, discount numeric default 0, recipe_version integer default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.recipes; s public.cost_settings; snap jsonb; inputs jsonb; res jsonb; m numeric; f numeric;
begin
  perform public.assert_admin();
  select * into r from public.recipes
   where product_id = pid and (simulate_price.recipe_version is null or version = simulate_price.recipe_version)
   order by version desc limit 1;
  if r.id is null then raise exception 'produto sem ficha técnica' using errcode = 'P0002'; end if;
  select * into s from public.cost_settings;
  m := coalesce(margin, s.default_margin); f := coalesce(pct_fees, s.pct_fees);
  if m < 0 or m >= 1 or f < 0 or f >= 1 then raise exception 'margem e taxas precisam ficar entre 0 e 100%%' using errcode = '22023'; end if;
  if discount is null or discount < 0 or discount >= 1 then raise exception 'desconto precisa ficar entre 0 e 100%%' using errcode = '22023'; end if;
  snap := public.recipe_cost_snapshot(r.id);
  inputs := jsonb_build_object(
    'ingredientCost', (snap->>'ingredientCostPerUnit')::numeric,
    'packagingCost', r.packaging_cents / 100.0,
    'laborHours', r.labor_minutes / 60.0,
    'laborHourCost', s.labor_hour_cents / 100.0,
    'overheadMonthly', s.overhead_monthly_cents / 100.0,
    'unitsMonthly', s.units_monthly,
    'fixedFees', s.fixed_fee_cents / 100.0,
    'pctFees', f, 'margin', m, 'discount', discount);
  res := public.calc_price(inputs);
  res := res || jsonb_build_object(
    'discounted', public.discount_result((res->>'price')::numeric, discount, (res->>'totalCost')::numeric, f),
    'breakEvenUnits', public.break_even_units((res->>'price')::numeric, (res->>'variableCost')::numeric, f, s.overhead_monthly_cents / 100.0));
  return jsonb_build_object('productId', pid, 'recipeId', r.id, 'recipeVersion', r.version, 'inputs', inputs, 'costSnapshot', snap, 'result', res);
end $$;

create or replace function public.save_price_simulation(pid uuid, margin numeric default null, pct_fees numeric default null, discount numeric default 0, recipe_version integer default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare sim jsonb; new_id uuid;
begin
  sim := public.simulate_price(pid, margin, pct_fees, discount, recipe_version);
  insert into public.price_simulations (product_id, recipe_id, recipe_version, inputs, cost_snapshot, result, price_cents, created_by)
  values (pid, (sim->>'recipeId')::uuid, (sim->>'recipeVersion')::int, sim->'inputs', sim->'costSnapshot', sim->'result',
          round(((sim->'result'->>'price')::numeric) * 100)::int, auth.uid())
  returning id into new_id;
  return new_id;
end $$;

-- Publicar exige confirmar o valor exibido na tela (expected_price_cents) e registra histórico.
drop function public.publish_price(uuid);
create or replace function public.publish_price(simulation_id uuid, expected_price_cents integer)
returns void language plpgsql security definer set search_path = public as $$
declare s public.price_simulations; old int;
begin
  perform public.assert_admin();
  select * into s from public.price_simulations where id = simulation_id;
  if s.id is null then raise exception 'simulação não encontrada' using errcode = 'P0002'; end if;
  if expected_price_cents is distinct from s.price_cents then
    raise exception 'confirmação não confere com o preço da simulação' using errcode = '22023';
  end if;
  select published_price_cents into old from public.products where id = s.product_id for update;
  update public.products set published_price_cents = s.price_cents, published_at = now(), updated_at = now() where id = s.product_id;
  insert into public.price_publications (product_id, simulation_id, old_price_cents, new_price_cents, actor)
  values (s.product_id, s.id, old, s.price_cents, auth.uid());
end $$;

create or replace function public.set_product_published(pid uuid, visible boolean)
returns void language plpgsql security definer set search_path = public as $$
declare p public.products;
begin
  perform public.assert_admin();
  select * into p from public.products where id = pid for update;
  if p.id is null then raise exception 'produto não encontrado' using errcode = 'P0002'; end if;
  if visible and p.published_price_cents is null then raise exception 'publique um preço antes de mostrar o produto' using errcode = '22023'; end if;
  update public.products set published = visible, updated_at = now() where id = pid;
end $$;

-- Nova versão imutável da ficha técnica (itens validados pelo trigger de unidades).
create or replace function public.create_recipe_version(pid uuid, payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v int; rid uuid; it jsonb; n int := 0;
begin
  perform public.assert_admin();
  if payload is null or jsonb_typeof(payload) <> 'object' or jsonb_typeof(payload->'items') <> 'array'
     or jsonb_array_length(payload->'items') not between 1 and 60 then
    raise exception 'ficha precisa de 1 a 60 ingredientes' using errcode = '22023';
  end if;
  if not exists (select 1 from public.products where id = pid) then raise exception 'produto não encontrado' using errcode = 'P0002'; end if;
  perform pg_advisory_xact_lock(hashtext('recipe:' || pid::text));
  select coalesce(max(version), 0) + 1 into v from public.recipes where product_id = pid;
  insert into public.recipes (product_id, version, yield_units, loss_pct, packaging_cents, labor_minutes, notes)
  values (pid, v, public.json_num(payload, 'yieldUnits'), public.json_num(payload, 'lossPct'),
          public.json_num(payload, 'packagingCents')::int, public.json_num(payload, 'laborMinutes'),
          nullif(btrim(coalesce(payload->>'notes', '')), ''))
  returning id into rid;
  for it in select * from jsonb_array_elements(payload->'items') loop
    if jsonb_typeof(it) <> 'object' then raise exception 'item inválido' using errcode = '22023'; end if;
    insert into public.recipe_items (recipe_id, ingredient_id, qty, unit)
    values (rid, (it->>'ingredientId')::uuid, public.json_num(it, 'qty'), it->>'unit');
    n := n + 1;
  end loop;
  return jsonb_build_object('recipeId', rid, 'version', v, 'items', n);
exception
  when unique_violation then raise exception 'ingrediente repetido na ficha' using errcode = '22023';
  when invalid_text_representation then raise exception 'identificador de ingrediente inválido' using errcode = '22023';
  when check_violation then raise exception 'valores fora dos limites da ficha (rendimento > 0, perda < 100%%, quantidades > 0)' using errcode = '22023';
  when foreign_key_violation then raise exception 'ingrediente ou unidade inexistente' using errcode = '22023';
  when not_null_violation then raise exception 'ingrediente ou unidade ausente' using errcode = '22023';
end $$;

-- =====================================================================
-- P0-3  Pedidos públicos
-- =====================================================================
alter table public.order_settings
  add column demo_mode boolean not null default true,             -- ambiente de teste: tudo nasce is_demo
  add column max_open_requests_per_day integer not null default 200 check (max_open_requests_per_day between 1 and 5000);
grant update (demo_mode, max_open_requests_per_day) on public.order_settings to authenticated;

alter table public.orders
  add column idempotency_key uuid unique,
  add column tracking_token_hash bytea,
  add column capacity_reserved boolean not null default false,
  add column quoted_at timestamptz;
update public.orders set tracking_token_hash = digest(tracking_token::text, 'sha256');
alter table public.orders alter column tracking_token_hash set not null, drop column tracking_token;
create index orders_customer_created_idx on public.orders (customer_id, created_at);
create index customers_phone_idx on public.customers (phone);

alter table public.order_items
  add column product_name text,
  add column options_snapshot jsonb not null default '[]'::jsonb,
  add column extra_cents integer not null default 0 check (extra_cents >= 0);

-- capacidade: só confirmados ocupam
update public.capacity_days c set used_units = coalesce((select sum(capacity_units) from public.orders o
  where o.event_date = c.day and o.status in ('confirmado', 'em_producao', 'pronto', 'entregue')), 0);
update public.orders set capacity_reserved = status in ('confirmado', 'em_producao', 'pronto', 'entregue');

create or replace function public.normalize_phone(raw text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(raw, ''), '\D', '', 'g');
begin
  if length(d) in (12, 13) and left(d, 2) = '55' then d := substr(d, 3); end if;
  if d !~ '^[1-9][0-9][0-9]{8,9}$' then return null; end if;  -- DDD + 8 ou 9 dígitos
  return d;
end $$;

alter function public.make_public_code() set search_path = public, extensions;
drop function public.request_order(jsonb);
create or replace function public.request_order(payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  st public.order_settings; today date;
  v_key uuid; v_name text; v_phone text; v_email text; v_date date; v_ful text; v_addr text; v_notes text;
  it jsonb; prod public.products; opts jsonb; opt_ids uuid[]; n_opts int; opt_cap int; opt_extra int; qty int;
  units_needed int := 0; lines jsonb := '[]'::jsonb; cap public.capacity_days; open_sum int;
  existing public.orders; cust_id uuid; ord_id uuid; code text; token uuid := gen_random_uuid(); recent int; open_today int;
begin
  if payload is null or jsonb_typeof(payload) <> 'object' then raise exception 'pedido inválido' using errcode = '22023'; end if;
  if octet_length(payload::text) > 8000 then raise exception 'pedido grande demais' using errcode = '22023'; end if;
  begin v_key := (payload->>'idempotencyKey')::uuid; exception when others then v_key := null; end;
  if v_key is null then raise exception 'chave do pedido ausente (idempotencyKey)' using errcode = '22023'; end if;

  -- reenvio do mesmo pedido (duplo clique, rede): não cria outro
  perform pg_advisory_xact_lock(hashtext('order-key:' || v_key::text));
  select * into existing from public.orders where idempotency_key = v_key;
  if existing.id is not null then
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
  insert into public.orders (public_code, tracking_token_hash, idempotency_key, customer_id, event_date, fulfillment, address, notes, capacity_units, is_demo)
  values (code, digest(token::text, 'sha256'), v_key, cust_id, v_date, v_ful, v_addr, v_notes, units_needed, st.demo_mode)
  returning id into ord_id;
  insert into public.order_items (order_id, product_id, product_name, option_ids, options_snapshot, qty, unit_price_cents, extra_cents, capacity_units)
  select ord_id, (l->>'product_id')::uuid, l->>'name', array(select jsonb_array_elements_text(l->'options'))::uuid[], l->'snap',
         (l->>'qty')::int, (l->>'price')::int, (l->>'extra')::int, (l->>'cap')::int
  from jsonb_array_elements(lines) l;
  insert into public.order_events (order_id, to_status, note, actor) values (ord_id, 'solicitado', 'pedido feito pelo site', null);

  -- token devolvido uma única vez; o banco guarda só o hash
  return jsonb_build_object('code', code, 'token', token, 'status', 'solicitado', 'date', v_date);
end $$;

drop function public.order_status_public(text, uuid);
create or replace function public.order_status_public(code text, token uuid)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('code', o.public_code, 'status', o.status, 'date', o.event_date, 'fulfillment', o.fulfillment,
    'quotedTotalCents', o.quoted_total_cents,
    'items', (select jsonb_agg(jsonb_build_object('name', i.product_name, 'qty', i.qty, 'options', (select jsonb_agg(e->>'label') from jsonb_array_elements(i.options_snapshot) e)))
              from public.order_items i where i.order_id = o.id))
  from public.orders o where o.public_code = code and o.tracking_token_hash = digest(token::text, 'sha256')
$$;

-- Orçamento explícito: valor informado pelo admin; leva a encomenda a "orcado".
create or replace function public.admin_quote_order(oid uuid, total_cents integer, note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders;
begin
  perform public.assert_admin();
  if total_cents is null or total_cents < 0 or total_cents > 10000000 then raise exception 'valor do orçamento inválido' using errcode = '22023'; end if;
  select * into o from public.orders where id = oid for update;
  if o.id is null then raise exception 'encomenda não encontrada' using errcode = 'P0002'; end if;
  if o.status not in ('solicitado', 'orcado') then raise exception 'só dá para orçar encomendas solicitadas ou já orçadas' using errcode = '22023'; end if;
  update public.orders set quoted_total_cents = total_cents, quoted_at = now(), status = 'orcado', updated_at = now() where id = oid;
  insert into public.order_events (order_id, from_status, to_status, note)
  values (oid, o.status, 'orcado', coalesce(note, 'orçamento: R$ ' || to_char(total_cents / 100.0, 'FM999999990.00')));
end $$;

-- Estados: capacidade é reservada na confirmação (atômica) e devolvida uma única vez no cancelamento.
create or replace function public.admin_set_order_status(oid uuid, new_status text, note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders; allowed text[]; got int;
begin
  perform public.assert_admin();
  select * into o from public.orders where id = oid for update;
  if o.id is null then raise exception 'encomenda não encontrada' using errcode = 'P0002'; end if;
  allowed := case o.status
    when 'solicitado' then array['cancelado']          -- orçar é admin_quote_order
    when 'orcado' then array['confirmado', 'cancelado']
    when 'confirmado' then array['em_producao', 'cancelado']
    when 'em_producao' then array['pronto', 'cancelado']
    when 'pronto' then array['entregue', 'cancelado']
    else array[]::text[] end;
  if new_status is null or not (new_status = any (allowed)) then
    raise exception 'mudança de % para % não é permitida', o.status, coalesce(new_status, '?') using errcode = '22023';
  end if;
  if new_status = 'confirmado' then
    if o.quoted_total_cents is null then raise exception 'envie o orçamento antes de confirmar' using errcode = '22023'; end if;
    update public.capacity_days set used_units = used_units + o.capacity_units
     where day = o.event_date and used_units + o.capacity_units <= capacity_units
    returning used_units into got;
    if got is null then raise exception 'sem capacidade em % para confirmar', o.event_date using errcode = 'P0001'; end if;
    update public.orders set capacity_reserved = true where id = oid;
  elsif new_status = 'cancelado' and o.capacity_reserved then
    update public.capacity_days set used_units = used_units - o.capacity_units where day = o.event_date;
    update public.orders set capacity_reserved = false where id = oid;
  end if;
  update public.orders set status = new_status, updated_at = now() where id = oid;
  insert into public.order_events (order_id, from_status, to_status, note) values (oid, o.status, new_status, note);
end $$;

-- =====================================================================
-- Grants de funções (recria após drops; default nega)
-- =====================================================================
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.public_catalog(), public.request_order(jsonb), public.order_status_public(text, uuid) to anon, authenticated;
grant execute on function public.is_admin(), public.convert_qty(numeric, text, text), public.calc_price(jsonb),
  public.discount_result(numeric, numeric, numeric, numeric), public.break_even_units(numeric, numeric, numeric, numeric),
  public.recipe_cost_snapshot(uuid), public.simulate_price(uuid, numeric, numeric, numeric, integer),
  public.save_price_simulation(uuid, numeric, numeric, numeric, integer), public.publish_price(uuid, integer),
  public.set_product_published(uuid, boolean), public.create_recipe_version(uuid, jsonb),
  public.admin_quote_order(uuid, integer, text), public.admin_set_order_status(uuid, text, text),
  public.ingredient_cost_per_base(public.ingredients) to authenticated;
grant execute on function public.json_num(jsonb, text), public.unit_dim(text) to authenticated; -- usadas por calc_price e trigger de ingredientes
-- funções de trigger e demais auxiliares: sem execute direto (os triggers rodam assim mesmo)
