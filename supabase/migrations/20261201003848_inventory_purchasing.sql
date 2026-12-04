create schema if not exists inventory_private;
revoke all on schema inventory_private from public;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  contact text check (length(contact) <= 120),
  phone text check (length(phone) <= 40),
  whatsapp text check (length(whatsapp) <= 40),
  email text check (length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  tax_id text check (tax_id ~ '^([0-9]{11}|[0-9]{14})$'),
  address text check (length(address) <= 300),
  terms text check (length(terms) <= 240),
  lead_days integer not null default 0 check (lead_days between 0 and 365),
  notes text check (length(notes) <= 1000),
  active boolean not null default true
);
create table public.inventory_profiles (
  ingredient_id uuid primary key references public.ingredients on delete restrict,
  sku text unique check (length(sku) between 1 and 60),
  category text check (length(category) <= 80),
  base_unit text not null references public.units,
  minimum numeric(22,6) not null check (minimum >= 0),
  target numeric(22,6) not null check (target >= minimum),
  supplier_id uuid references public.suppliers on delete restrict,
  location text check (length(location) <= 120),
  notes text check (length(notes) <= 1000),
  active boolean not null
);
create table public.supplier_ingredients (
  supplier_id uuid not null references public.suppliers on delete restrict,
  ingredient_id uuid not null references public.ingredients on delete restrict,
  primary key (supplier_id, ingredient_id)
);
create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers on delete restrict,
  status text not null default 'draft' check (status in ('draft','ordered','partial','received','cancelled')),
  purchase_date date not null,
  expected_date date check (expected_date >= purchase_date),
  terms text check (length(terms) <= 240),
  freight_cents bigint not null check (freight_cents between 0 and 100000000),
  expenses_cents bigint not null check (expenses_cents between 0 and 100000000),
  discount_cents bigint not null check (discount_cents between 0 and 100000000),
  total_cents bigint not null check (total_cents >= 0),
  actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases on delete restrict,
  ingredient_id uuid not null references public.ingredients on delete restrict,
  unit text not null references public.units,
  quantity numeric(22,6) not null check (quantity > 0),
  base_quantity numeric(22,6) not null check (base_quantity > 0),
  unit_cents bigint not null check (unit_cents between 1 and 100000000),
  allocated_cents bigint not null check (allocated_cents >= 0),
  received_quantity numeric(22,6) not null default 0 check (received_quantity between 0 and base_quantity),
  received_cents bigint not null default 0 check (received_cents between 0 and allocated_cents)
);
create index purchase_items_purchase_idx on public.purchase_items (purchase_id);
create index purchases_supplier_idx on public.purchases (supplier_id, purchase_date);

create table public.inventory_batches (
  id uuid primary key default gen_random_uuid(),
  ingredient_id uuid not null references public.ingredients on delete restrict,
  purchase_item_id uuid references public.purchase_items on delete restrict,
  supplier_id uuid references public.suppliers on delete restrict,
  batch_code text not null check (length(btrim(batch_code)) between 1 and 80),
  acquired date not null,
  expires date,
  initial_qty numeric(22,6) not null check (initial_qty > 0),
  initial_cents bigint not null check (initial_cents >= 0),
  remaining_qty numeric(22,6) not null check (remaining_qty between 0 and initial_qty),
  reserved_qty numeric(22,6) not null default 0 check (reserved_qty between 0 and remaining_qty),
  remaining_cents bigint not null check (remaining_cents between 0 and initial_cents)
);
create index inventory_batches_fefo_idx on public.inventory_batches (ingredient_id, expires, acquired, id) where remaining_qty > 0;
create unique index inventory_purchase_lot_once_idx on public.inventory_batches (purchase_item_id, lower(batch_code), acquired)
  where purchase_item_id is not null;

create table public.inventory_movements (
  id bigint generated always as identity primary key,
  ingredient_id uuid not null references public.ingredients on delete restrict,
  batch_id uuid not null references public.inventory_batches on delete restrict,
  kind text not null check (kind in ('receipt','consume','adjustment','reserve','release','waste','expiry','return','reversal')),
  physical_delta numeric(22,6) not null default 0,
  reserved_delta numeric(22,6) not null default 0,
  cost_delta_cents bigint not null default 0,
  reason text not null check (length(btrim(reason)) between 1 and 300),
  reference_type text not null check (reference_type in ('purchase','order','adjustment','movement')),
  reference_id uuid not null,
  reverses_id bigint unique references public.inventory_movements on delete restrict,
  actor uuid not null references auth.users,
  created_at timestamptz not null default now(),
  check (physical_delta <> 0 or reserved_delta <> 0)
);
create index inventory_movements_ingredient_idx on public.inventory_movements (ingredient_id, id desc);
create index inventory_movements_reference_idx on public.inventory_movements (reference_type, reference_id);
create trigger inventory_movements_append_only before update or delete on public.inventory_movements
  for each row execute function public.forbid_change();

create table inventory_private.inventory_requests (
  key uuid primary key,
  command text not null,
  digest bytea not null,
  result jsonb not null
);
alter table inventory_private.inventory_requests enable row level security;

create table public.inventory_control (
  id boolean primary key default true check (id),
  enabled_at timestamptz,
  enabled_by uuid references auth.users
);
insert into public.inventory_control default values;
create table public.order_inventory_recipes (
  order_item_id uuid primary key references public.order_items on delete restrict,
  recipe_id uuid not null references public.recipes on delete restrict,
  units_per_item numeric(12,6) not null check (units_per_item > 0 and units_per_item <= 100),
  approved_by uuid not null references auth.users
);
create table public.order_inventory_requirements (
  order_id uuid not null references public.orders on delete restrict,
  ingredient_id uuid not null references public.ingredients on delete restrict,
  quantity numeric(22,6) not null check (quantity > 0),
  primary key (order_id, ingredient_id)
);
create table inventory_private.inventory_allocations (
  order_id uuid not null references public.orders on delete restrict,
  batch_id uuid not null references public.inventory_batches on delete restrict,
  quantity numeric(22,6) not null check (quantity > 0),
  primary key (order_id,batch_id)
);
alter table inventory_private.inventory_allocations enable row level security;

do $$
declare relation text;
begin
  foreach relation in array array['suppliers','supplier_ingredients','inventory_profiles','purchases','purchase_items','inventory_batches','inventory_movements',
    'inventory_control','order_inventory_recipes','order_inventory_requirements'] loop
    execute format('alter table public.%I enable row level security', relation);
    execute format('revoke all on public.%I from public, anon, authenticated', relation);
    execute format('grant select on public.%I to authenticated', relation);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))', relation);
  end loop;
end $$;

create function inventory_private.allocate_order(oid uuid, use_day date) returns void language plpgsql set search_path = '' as $$
declare required record; lot public.inventory_batches; needed numeric; take_qty numeric;
begin
  for required in
    select r.*, i.name from public.order_inventory_requirements r join public.ingredients i on i.id = r.ingredient_id
    where r.order_id = oid order by r.ingredient_id
  loop
    needed := required.quantity;
    for lot in
      select * from public.inventory_batches where ingredient_id = required.ingredient_id
      and (expires is null or expires >= use_day) and remaining_qty > reserved_qty
      and (purchase_item_id is not null or initial_cents > 0)
      order by expires nulls last, acquired, id for update
    loop
      take_qty := least(needed,lot.remaining_qty-lot.reserved_qty);
      update public.inventory_batches set reserved_qty = reserved_qty + take_qty where id = lot.id;
      insert into inventory_private.inventory_allocations values (oid,lot.id,take_qty);
      insert into public.inventory_movements (ingredient_id,batch_id,kind,reserved_delta,reason,reference_type,reference_id,actor)
      values (lot.ingredient_id,lot.id,'reserve',take_qty,'Reserva de encomenda','order',oid,auth.uid());
      needed := needed - take_qty;
      exit when needed = 0;
    end loop;
    if needed > 0 then
      raise exception 'Estoque elegível insuficiente para % (faltam % na unidade-base). Confira validade, custo e reservas.', required.name, needed;
    end if;
  end loop;
end $$;

create function inventory_private.release_order(oid uuid, consume boolean) returns void language plpgsql set search_path = '' as $$
declare lot record; cents bigint;
begin
  for lot in
    select a.quantity,b.* from inventory_private.inventory_allocations a join public.inventory_batches b on b.id = a.batch_id
    where a.order_id = oid order by b.ingredient_id,b.id for update of b
  loop
    cents := case when consume then round(lot.remaining_cents * lot.quantity / lot.remaining_qty) else 0 end;
    update public.inventory_batches set reserved_qty = reserved_qty - lot.quantity,
      remaining_qty = remaining_qty - case when consume then lot.quantity else 0 end,
      remaining_cents = remaining_cents - cents where id = lot.id;
    insert into public.inventory_movements (ingredient_id,batch_id,kind,physical_delta,reserved_delta,cost_delta_cents,reason,reference_type,reference_id,actor)
    values (lot.ingredient_id,lot.id,case when consume then 'consume' else 'release' end,
      case when consume then -lot.quantity else 0 end,-lot.quantity,-cents,
      case when consume then 'Início da produção' else 'Liberação de reserva' end,'order',oid,auth.uid());
  end loop;
  delete from inventory_private.inventory_allocations where order_id = oid;
end $$;

create function inventory_private.snapshot_order(oid uuid) returns void language plpgsql set search_path = '' as $$
declare item record; recipe uuid;
begin
  if not exists (select 1 from public.order_items where order_id = oid) then raise exception 'Encomenda sem itens para reservar.'; end if;
  for item in select * from public.order_items where order_id = oid order by id loop
    if not exists (select 1 from public.order_inventory_recipes where order_item_id = item.id) then
      if item.customization is not null or cardinality(item.option_ids) > 0 then
        raise exception 'Revise ficha e quantidade de produção de % devido à personalização.', item.product_name;
      end if;
      select id into recipe from public.recipes where product_id = item.product_id order by version desc limit 1;
      if recipe is null then raise exception 'Falta ficha técnica para %.', item.product_name; end if;
      insert into public.order_inventory_recipes values (item.id,recipe,1,auth.uid());
    end if;
  end loop;
  if exists (
    select 1 from public.order_items oi join public.order_inventory_recipes s on s.order_item_id = oi.id
    where oi.order_id = oid and not exists (select 1 from public.recipe_items where recipe_id = s.recipe_id)
  ) then raise exception 'Uma ficha da encomenda não contém ingredientes.'; end if;
  if exists (
    select 1 from public.order_items oi join public.order_inventory_recipes s on s.order_item_id = oi.id
    join public.recipe_items ri on ri.recipe_id = s.recipe_id join public.ingredients i on i.id = ri.ingredient_id
    left join public.inventory_profiles p on p.ingredient_id = i.id
    where oi.order_id = oid and (p.active = false or public.unit_dim(ri.unit) is distinct from public.unit_dim(i.purchase_unit))
  ) then raise exception 'A ficha contém ingrediente inativo ou unidade incompatível.'; end if;
  insert into public.order_inventory_requirements (order_id,ingredient_id,quantity)
  select oid,ri.ingredient_id,ceil(sum(ri.qty * u.to_base * oi.qty * s.units_per_item / (r.yield_units * (1-r.loss_pct))) * 1000000) / 1000000
  from public.order_items oi join public.order_inventory_recipes s on s.order_item_id = oi.id
  join public.recipes r on r.id = s.recipe_id join public.recipe_items ri on ri.recipe_id = r.id
  join public.units u on u.code = ri.unit where oi.order_id = oid group by ri.ingredient_id;
end $$;

create function inventory_private.order_inventory_transition() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cutover timestamptz;
begin
  if old.status is not distinct from new.status or new.status not in ('confirmado','em_producao','cancelado') then return new; end if;
  perform pg_advisory_xact_lock(17460247);
  select enabled_at into cutover from public.inventory_control;
  if cutover is null or old.created_at < cutover then return new; end if;
  if new.status = 'confirmado' then
    perform inventory_private.snapshot_order(old.id);
    perform inventory_private.allocate_order(old.id,greatest(old.event_date,inventory_private.inventory_today()));
  elsif new.status = 'em_producao' then
    -- Reallocate against the actual start date before consuming. Failure rolls back the entire transition.
    perform inventory_private.release_order(old.id,false);
    perform inventory_private.allocate_order(old.id,inventory_private.inventory_today());
    perform inventory_private.release_order(old.id,true);
  else
    perform inventory_private.release_order(old.id,false);
  end if;
  return new;
end $$;
create trigger inventory_order_transition before update of status on public.orders
  for each row execute function inventory_private.order_inventory_transition();

create function inventory_private.inventory_today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone timezone)::date from public.order_settings
$$;

create function inventory_private.inventory_quantity(ingredient uuid, amount numeric, unit_code text)
returns numeric language plpgsql stable set search_path = '' as $$
declare units numeric;
begin
  select amount * input.to_base into units
  from public.ingredients i join public.units source on source.code = i.purchase_unit
  join public.units input on input.code = unit_code and input.dimension = source.dimension
  where i.id = ingredient;
  if units is null or units <= 0 or units > 1000000000 or units <> round(units, 6) then
    raise exception 'Quantidade ou unidade incompatível para o ingrediente.' using errcode = '22023';
  end if;
  return units;
end $$;

create function inventory_private.inventory_cents(amount jsonb, ceiling bigint)
returns bigint language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(amount) is distinct from 'number' or amount::text !~ '^\d{1,15}$' or (amount::text)::numeric > ceiling then
    raise exception 'Valor em centavos inválido.' using errcode = '22023';
  end if;
  return (amount::text)::bigint;
end $$;

create function inventory_private.inventory_number(amount jsonb)
returns numeric language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(amount) is distinct from 'number' or amount::text !~ '^\d{1,10}(\.\d{1,6})?$' then
    raise exception 'Quantidade inválida.' using errcode = '22023';
  end if;
  return (amount::text)::numeric;
end $$;

create function inventory_private.inventory_text(value jsonb, max_length integer)
returns text language plpgsql immutable set search_path = '' as $$
declare content text;
begin
  if coalesce(jsonb_typeof(value), 'null') not in ('null','string') then
    raise exception 'Campo de texto inválido.' using errcode = '22023';
  end if;
  content := nullif(btrim(value #>> '{}'), '');
  if length(content) > max_length then raise exception 'Campo de texto excede o limite.' using errcode = '22023'; end if;
  return content;
end $$;

create function inventory_private.inventory_day(value jsonb)
returns date language plpgsql immutable set search_path = '' as $$
declare content text := inventory_private.inventory_text(value, 10);
begin
  if content is null then return null; end if;
  if content !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Data inválida.' using errcode = '22023'; end if;
  return content::date;
end $$;

create function inventory_private.inventory_intake(ingredient uuid, item uuid, supplier uuid, lot text, acquired_on date, expires_on date,
  quantity numeric, cents bigint, movement_kind text, reference_type text, reference_id uuid, reason text)
returns uuid language plpgsql set search_path = '' as $$
declare batch uuid;
begin
  insert into public.inventory_batches (ingredient_id, purchase_item_id, supplier_id, batch_code, acquired, expires,
    initial_qty, initial_cents, remaining_qty, remaining_cents)
  values (ingredient, item, supplier, lot, acquired_on, expires_on, quantity, cents, quantity, cents)
  returning id into batch;
  insert into public.inventory_movements (ingredient_id,batch_id,kind,physical_delta,cost_delta_cents,reason,reference_type,reference_id,actor)
  values (ingredient,batch,movement_kind,quantity,cents,reason,reference_type,reference_id,auth.uid());
  return batch;
end $$;

create function inventory_private.inventory_guard_dimension() returns trigger language plpgsql set search_path = '' as $$
begin
  if (select dimension from public.units where code = old.purchase_unit)
    is distinct from (select dimension from public.units where code = new.purchase_unit)
    and (exists (select 1 from public.inventory_profiles where ingredient_id = old.id)
      or exists (select 1 from public.inventory_batches where ingredient_id = old.id)
      or exists (select 1 from public.purchase_items where ingredient_id = old.id)) then
    raise exception 'Ingrediente com registros de estoque não pode mudar de dimensão.' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger inventory_ingredient_dimension before update of purchase_unit on public.ingredients
  for each row execute function inventory_private.inventory_guard_dimension();

create function inventory_private.inventory_supplier(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare supplier uuid := coalesce((p->>'id')::uuid, gen_random_uuid()); links jsonb := coalesce(p->'ingredients', '[]');
begin
  if jsonb_typeof(links) <> 'array' or jsonb_array_length(links) > 200 then
    raise exception 'Lista de ingredientes inválida.' using errcode = '22023';
  end if;
  insert into public.suppliers (id,name,contact,phone,whatsapp,email,tax_id,address,terms,lead_days,notes,active)
  values (supplier,inventory_private.inventory_text(p->'name',120),inventory_private.inventory_text(p->'contact',120),inventory_private.inventory_text(p->'phone',40),
    inventory_private.inventory_text(p->'whatsapp',40),inventory_private.inventory_text(p->'email',254),inventory_private.inventory_text(p->'tax_id',14),
    inventory_private.inventory_text(p->'address',300),inventory_private.inventory_text(p->'terms',240),
    inventory_private.inventory_cents(p->'leadDays',365),inventory_private.inventory_text(p->'notes',1000),(p->'active')::boolean)
  on conflict (id) do update set name=excluded.name, contact=excluded.contact, phone=excluded.phone,
    whatsapp=excluded.whatsapp, email=excluded.email, tax_id=excluded.tax_id, address=excluded.address,
    terms=excluded.terms, lead_days=excluded.lead_days, notes=excluded.notes, active=excluded.active;
  delete from public.supplier_ingredients where supplier_id = supplier;
  insert into public.supplier_ingredients select supplier, value::uuid from jsonb_array_elements_text(links);
  return supplier;
end $$;

create function inventory_private.inventory_profile(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare ingredient uuid := (p->>'ingredientId')::uuid; base text;
begin
  select b.code into strict base from public.ingredients i
  join public.units u on u.code = i.purchase_unit
  join public.units b on b.dimension = u.dimension and b.to_base = 1
  where i.id = ingredient for update of i;
  insert into public.inventory_profiles (ingredient_id,sku,category,base_unit,minimum,target,supplier_id,location,notes,active)
  values (ingredient,upper(inventory_private.inventory_text(p->'sku',60)),inventory_private.inventory_text(p->'category',80),base,
    inventory_private.inventory_number(p->'minimum'),inventory_private.inventory_number(p->'target'),(p->>'supplierId')::uuid,
    inventory_private.inventory_text(p->'location',120),inventory_private.inventory_text(p->'notes',1000),(p->'active')::boolean)
  on conflict (ingredient_id) do update set sku=excluded.sku, category=excluded.category, minimum=excluded.minimum,
    target=excluded.target, supplier_id=excluded.supplier_id, location=excluded.location, notes=excluded.notes, active=excluded.active;
  return ingredient;
end $$;

create function inventory_private.inventory_purchase(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare
  purchase uuid := coalesce((p->>'id')::uuid, gen_random_uuid()); supplier uuid := (p->>'supplierId')::uuid;
  purchase_day date := inventory_private.inventory_day(p->'date'); expected date := inventory_private.inventory_day(p->'expected');
  freight bigint := inventory_private.inventory_cents(p->'freightCents',100000000);
  expenses bigint := inventory_private.inventory_cents(p->'expensesCents',100000000);
  discount bigint := inventory_private.inventory_cents(p->'discountCents',100000000);
  entry jsonb; ingredient uuid; qty numeric; base_qty numeric; cents bigint; sums bigint[];
  subtotal bigint := 0; total bigint; cumulative bigint := 0; allocated bigint := 0; next_allocation bigint;
  lines jsonb := '[]'; index integer := 0;
begin
  if not exists (select 1 from public.suppliers where id = supplier and active) then raise exception 'Escolha um fornecedor ativo.'; end if;
  if purchase_day is null or purchase_day > inventory_private.inventory_today() then raise exception 'Data da compra inválida.'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' then raise exception 'Informe os itens da compra.'; end if;
  if jsonb_array_length(p->'items') not between 1 and 50 then raise exception 'Informe de 1 a 50 itens da compra.'; end if;
  for entry in select value from jsonb_array_elements(p->'items') loop
    ingredient := (entry->>'ingredientId')::uuid;
    perform 1 from public.ingredients where id = ingredient for update;
    if exists (select 1 from public.inventory_profiles where ingredient_id = ingredient and not active) then
      raise exception 'Ingrediente inativo na compra.';
    end if;
    qty := inventory_private.inventory_number(entry->'quantity');
    if qty > 1000000 then raise exception 'Quantidade de compra acima do limite.'; end if;
    base_qty := inventory_private.inventory_quantity(ingredient, qty, entry->>'unit');
    cents := inventory_private.inventory_cents(entry->'unitCents',100000000);
    if cents <= 0 then raise exception 'Informe o custo unitário da compra.'; end if;
    sums := array_append(sums, round(qty * cents)::bigint);
    subtotal := subtotal + sums[cardinality(sums)];
    lines := lines || jsonb_build_object('ingredient_id',ingredient,'unit',entry->>'unit','quantity',qty,'base_quantity',base_qty,'unit_cents',cents);
  end loop;
  total := subtotal + freight + expenses - discount;
  if subtotal <= 0 or discount > subtotal or total <= 0 then raise exception 'Total ou desconto da compra inválido.'; end if;

  insert into public.purchases (id,supplier_id,purchase_date,expected_date,terms,freight_cents,expenses_cents,discount_cents,total_cents,actor)
  values (purchase,supplier,purchase_day,expected,inventory_private.inventory_text(p->'terms',240),freight,expenses,discount,total,auth.uid())
  on conflict (id) do update set supplier_id=excluded.supplier_id,purchase_date=excluded.purchase_date,
    expected_date=excluded.expected_date,terms=excluded.terms,freight_cents=excluded.freight_cents,
    expenses_cents=excluded.expenses_cents,discount_cents=excluded.discount_cents,total_cents=excluded.total_cents
  where purchases.status = 'draft';
  if not found then raise exception 'Somente rascunhos podem ser editados.'; end if;
  delete from public.purchase_items where purchase_id = purchase;
  for entry in select value from jsonb_array_elements(lines) loop
    index := index + 1;
    cumulative := cumulative + sums[index];
    next_allocation := round(total::numeric * cumulative / subtotal);
    insert into public.purchase_items (purchase_id,ingredient_id,unit,quantity,base_quantity,unit_cents,allocated_cents)
    values (purchase,(entry->>'ingredient_id')::uuid,entry->>'unit',(entry->>'quantity')::numeric,
      (entry->>'base_quantity')::numeric,(entry->>'unit_cents')::bigint,next_allocation-allocated);
    allocated := next_allocation;
  end loop;
  return purchase;
end $$;

create function inventory_private.inventory_receive(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare
  purchase public.purchases; line public.purchase_items; entry jsonb; qty numeric; cents bigint;
  arrived date := inventory_private.inventory_day(p->'date'); expiration date; lot text;
begin
  select * into strict purchase from public.purchases where id = (p->>'id')::uuid for update;
  if purchase.status not in ('ordered','partial') then raise exception 'Compra indisponível para recebimento.'; end if;
  if arrived is null or arrived < purchase.purchase_date or arrived > inventory_private.inventory_today() then raise exception 'Data de recebimento inválida.'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' then raise exception 'Informe os lotes recebidos.'; end if;
  if jsonb_array_length(p->'items') not between 1 and 50 then raise exception 'Informe de 1 a 50 lotes recebidos.'; end if;
  for entry in select value from jsonb_array_elements(p->'items') loop
    select * into strict line from public.purchase_items where id = (entry->>'itemId')::uuid and purchase_id = purchase.id for update;
    qty := inventory_private.inventory_quantity(line.ingredient_id, inventory_private.inventory_number(entry->'quantity'), entry->>'unit');
    if qty > line.base_quantity - line.received_quantity then raise exception 'Recebimento excede a quantidade pendente.'; end if;
    expiration := inventory_private.inventory_day(entry->'expires');
    lot := inventory_private.inventory_text(entry->'batchCode',80);
    if lot is null or expiration < arrived then raise exception 'Lote ou validade inválida.'; end if;
    cents := round(line.allocated_cents * (line.received_quantity + qty) / line.base_quantity) - line.received_cents;
    perform inventory_private.inventory_intake(line.ingredient_id,line.id,purchase.supplier_id,lot,arrived,expiration,
      qty,cents,'receipt','purchase',purchase.id,'Recebimento de compra');
    update public.purchase_items set received_quantity = received_quantity + qty, received_cents = received_cents + cents where id = line.id;
  end loop;
  update public.purchases set status = case when exists (
    select 1 from public.purchase_items where purchase_id = purchase.id and received_quantity < base_quantity
  ) then 'partial' else 'received' end where id = purchase.id;
  return purchase.id;
end $$;

create function inventory_private.inventory_remove(p jsonb, ref uuid) returns uuid language plpgsql set search_path = '' as $$
declare
  batch public.inventory_batches; qty numeric; cents bigint; kind text := p->>'kind';
  reason text := inventory_private.inventory_text(p->'reason',300);
begin
  select * into strict batch from public.inventory_batches where id = (p->>'batchId')::uuid for update;
  qty := inventory_private.inventory_quantity(batch.ingredient_id,inventory_private.inventory_number(p->'quantity'),p->>'unit');
  if kind is null or kind not in ('adjustment','waste','expiry','return') or reason is null then
    raise exception 'Tipo ou motivo da baixa inválido.';
  end if;
  if kind = 'expiry' and (batch.expires is null or batch.expires >= inventory_private.inventory_today()) then
    raise exception 'Somente lotes vencidos podem ter baixa por vencimento.';
  end if;
  if qty > batch.remaining_qty - batch.reserved_qty then raise exception 'Saldo não reservado insuficiente.'; end if;
  cents := round(batch.remaining_cents * qty / batch.remaining_qty);
  update public.inventory_batches set remaining_qty = remaining_qty - qty, remaining_cents = remaining_cents - cents where id = batch.id;
  insert into public.inventory_movements (ingredient_id,batch_id,kind,physical_delta,cost_delta_cents,reason,reference_type,reference_id,actor)
  values (batch.ingredient_id,batch.id,kind,-qty,-cents,reason,'adjustment',ref,auth.uid());
  return batch.id;
end $$;

create function inventory_private.inventory_reverse(p jsonb, ref uuid) returns uuid language plpgsql set search_path = '' as $$
declare m public.inventory_movements; batch public.inventory_batches; reason text := inventory_private.inventory_text(p->'reason',300);
begin
  select * into strict m from public.inventory_movements where id = inventory_private.inventory_cents(p->'movementId',999999999999999);
  if m.kind not in ('adjustment','waste','expiry','return') or reason is null then raise exception 'Movimento indisponível para estorno.'; end if;
  if exists (select 1 from public.inventory_movements where reverses_id = m.id) then raise exception 'Movimento já estornado.'; end if;
  select * into strict batch from public.inventory_batches where id = m.batch_id for update;
  if batch.remaining_qty - m.physical_delta not between batch.reserved_qty and batch.initial_qty
    or batch.remaining_cents - m.cost_delta_cents not between 0 and batch.initial_cents then
    raise exception 'O saldo do lote não permite este estorno.';
  end if;
  update public.inventory_batches set remaining_qty = remaining_qty - m.physical_delta,
    remaining_cents = remaining_cents - m.cost_delta_cents where id = batch.id;
  insert into public.inventory_movements (ingredient_id,batch_id,kind,physical_delta,cost_delta_cents,reason,reference_type,reference_id,reverses_id,actor)
  values (m.ingredient_id,m.batch_id,'reversal',-m.physical_delta,-m.cost_delta_cents,reason,'movement',ref,m.id,auth.uid());
  return batch.id;
end $$;

create function public.admin_inventory(command text, payload jsonb, request_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  previous inventory_private.inventory_requests; stamp bytea; result jsonb; affected uuid; next_status text;
  ingredient uuid; acquired date; expiration date; lot text; reason text; purchase public.purchases;
  order_line uuid; recipe uuid;
begin
  perform public.assert_admin();
  if request_id is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text) > 40000 then
    raise exception 'Operação de estoque inválida.' using errcode = '22023';
  end if;
  -- Single-business inventory operations share this lock. No inventory operation takes an order lock.
  perform pg_advisory_xact_lock(17460247);
  stamp := extensions.digest(payload::text,'sha256');
  select * into previous from inventory_private.inventory_requests where key = request_id;
  if found then
    if previous.command is distinct from command or previous.digest is distinct from stamp then
      raise exception 'Chave de operação já usada com outros dados.' using errcode = '22023';
    end if;
    return previous.result;
  end if;
  case command
    when 'supplier' then affected := inventory_private.inventory_supplier(payload);
    when 'profile' then affected := inventory_private.inventory_profile(payload);
    when 'purchase' then affected := inventory_private.inventory_purchase(payload);
    when 'receive' then affected := inventory_private.inventory_receive(payload);
    when 'order_purchase', 'cancel_purchase' then
      select * into strict purchase from public.purchases where id = (payload->>'id')::uuid for update;
      if command = 'order_purchase' and purchase.status = 'draft' then
        if not exists (select 1 from public.suppliers where id = purchase.supplier_id and active) then
          raise exception 'Fornecedor inativo.';
        end if;
        next_status := 'ordered';
      elsif command = 'cancel_purchase' and purchase.status in ('draft','ordered','partial') then next_status := 'cancelled';
      else raise exception 'Transição da compra não permitida.';
      end if;
      update public.purchases p set status = next_status where p.id = purchase.id;
      affected := purchase.id;
    when 'intake' then
      ingredient := (payload->>'ingredientId')::uuid;
      perform 1 from public.ingredients where id = ingredient for update;
      acquired := inventory_private.inventory_day(payload->'date');
      expiration := inventory_private.inventory_day(payload->'expires');
      lot := inventory_private.inventory_text(payload->'batchCode',80);
      reason := inventory_private.inventory_text(payload->'reason',300);
      if acquired is null or acquired > inventory_private.inventory_today() or expiration < acquired or lot is null or reason is null then
        raise exception 'Data, lote ou motivo inválido.';
      end if;
      affected := inventory_private.inventory_intake(ingredient,null,null,lot,acquired,expiration,
        inventory_private.inventory_quantity(ingredient,inventory_private.inventory_number(payload->'quantity'),payload->>'unit'),
        inventory_private.inventory_cents(payload->'totalCents',100000000),'adjustment','adjustment',request_id,reason);
    when 'remove' then affected := inventory_private.inventory_remove(payload,request_id);
    when 'reverse' then affected := inventory_private.inventory_reverse(payload,request_id);
    when 'enable_orders' then
      update public.inventory_control set enabled_at = transaction_timestamp(), enabled_by = auth.uid() where enabled_at is null;
      if not found then raise exception 'A integração com encomendas já está ativa.'; end if;
    when 'approve_recipe' then
      order_line := (payload->>'orderItemId')::uuid;
      recipe := (payload->>'recipeId')::uuid;
      if not exists (
        select 1 from public.order_items oi join public.orders o on o.id = oi.order_id
        join public.recipes r on r.product_id = oi.product_id and r.id = recipe
        cross join public.inventory_control c
        where oi.id = order_line and o.status in ('solicitado','orcado') and o.created_at >= c.enabled_at
      ) then raise exception 'Ficha ou item indisponível para revisão.'; end if;
      insert into public.order_inventory_recipes (order_item_id,recipe_id,units_per_item,approved_by)
      values (order_line,recipe,inventory_private.inventory_number(payload->'unitsPerItem'),auth.uid())
      on conflict (order_item_id) do update set recipe_id=excluded.recipe_id,
        units_per_item=excluded.units_per_item, approved_by=excluded.approved_by;
      affected := order_line;
    else raise exception 'Operação de estoque desconhecida.' using errcode = '22023';
  end case;
  result := jsonb_build_object('id',affected);
  insert into inventory_private.inventory_requests values (request_id,command,stamp,result);
  return result;
end $$;
revoke execute on function public.admin_inventory(text,jsonb,uuid) from public, anon;
grant execute on function public.admin_inventory(text,jsonb,uuid) to authenticated;
revoke execute on all functions in schema inventory_private from public, anon, authenticated;

create function public.admin_inventory_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date;
begin
  perform public.assert_admin();
  today := inventory_private.inventory_today();
  return jsonb_build_object('today',today, 'timezone',(select timezone from public.order_settings),
    'enabledAt',(select enabled_at from public.inventory_control),
    'stock',coalesce((select jsonb_agg(to_jsonb(stock) order by name) from (
      select i.id, i.name, i.purchase_unit, i.purchase_cost_cents, i.purchase_qty, u.code as base_unit,
        p.sku,p.category,p.minimum,p.target,p.location,p.notes,p.supplier_id,coalesce(p.active,true) as active,
        coalesce(sum(b.remaining_qty),0) as physical, coalesce(sum(b.reserved_qty),0) as reserved,
        coalesce(sum(b.remaining_qty-b.reserved_qty) filter (where b.expires is null or b.expires >= today),0) as available,
        coalesce(sum(b.remaining_cents),0) as valuation_cents,
        coalesce(bool_or(b.purchase_item_id is null and b.initial_cents = 0 and b.remaining_qty > 0),false) as missing_cost,
        max(b.acquired) filter (where b.purchase_item_id is not null) as last_purchase
      from public.ingredients i join public.units input on input.code = i.purchase_unit
      join public.units u on u.dimension = input.dimension and u.to_base = 1
      left join public.inventory_profiles p on p.ingredient_id = i.id
      left join public.inventory_batches b on b.ingredient_id = i.id
      group by i.id,u.code,p.ingredient_id
    ) stock),'[]'),
    'batches',coalesce((select jsonb_agg(to_jsonb(b) order by expires nulls last, acquired,id)
      from public.inventory_batches b where remaining_qty > 0),'[]'),
    'movements',coalesce((select jsonb_agg(to_jsonb(m) order by id desc) from (
      select * from public.inventory_movements order by id desc limit 100
    ) m),'[]'));
end $$;
revoke execute on function public.admin_inventory_overview() from public,anon;
grant execute on function public.admin_inventory_overview() to authenticated;
