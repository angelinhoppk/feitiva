-- FEI-002-R3 · Pacote 3 (A-03, A-10): fator de produção por opção, exceção de falta auditada sem saldo negativo,
-- integração de estoque reversível, prontidão (dry-run) e devolução de capacidade só antes da produção.

alter table public.product_options
  add column production_factor numeric(8,4) not null default 1 check (production_factor > 0 and production_factor <= 10),
  add column needs_review boolean not null default false;

create table public.order_inventory_shortages (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders on delete restrict,
  ingredient_id uuid not null references public.ingredients on delete restrict,
  quantity numeric(22,6) not null check (quantity > 0),
  phase text not null check (phase in ('confirmado','em_producao')),
  reason text not null check (char_length(reason) between 3 and 300),
  actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
create table public.inventory_control_events (
  id bigint generated always as identity primary key,
  action text not null check (action in ('enabled','disabled')),
  reason text not null check (char_length(reason) between 1 and 300),
  actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
do $$ declare r text; begin
  foreach r in array array['order_inventory_shortages','inventory_control_events'] loop
    execute format('alter table public.%I enable row level security', r);
    execute format('revoke all on public.%I from public, anon, authenticated', r);
    execute format('grant select on public.%I to authenticated', r);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))', r);
    execute format('create trigger append_only before update or delete on public.%I for each row execute function public.forbid_change()', r);
  end loop;
end $$;

-- produto dos fatores das opções; null se alguma opção exige revisão manual
create function inventory_private.option_factor(ids uuid[]) returns numeric language sql stable set search_path = '' as $$
  select case when bool_or(o.needs_review) then null else coalesce(exp(sum(ln(o.production_factor))), 1) end
  from public.product_options o where o.id = any(coalesce(ids, '{}'))
$$;

create or replace function inventory_private.allocate_order(oid uuid, use_day date) returns void language plpgsql set search_path = '' as $$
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
      -- A-03: exceção explícita do admin registra a falta; nada fica negativo nem é reservado além do saldo
      if coalesce(current_setting('mr.stock_override', true), '') = '' then
        raise exception 'Estoque elegível insuficiente para % (faltam % na unidade-base). Confira validade, custo e reservas.', required.name, needed;
      end if;
      insert into public.order_inventory_shortages (order_id, ingredient_id, quantity, phase, reason, actor)
      values (oid, required.ingredient_id, needed, coalesce(nullif(current_setting('mr.stock_phase', true), ''), 'confirmado'),
              current_setting('mr.stock_override', true), auth.uid());
    end if;
  end loop;
end $$;

create or replace function inventory_private.snapshot_order(oid uuid) returns void language plpgsql set search_path = '' as $$
declare item record; recipe uuid; factor numeric;
begin
  if not exists (select 1 from public.order_items where order_id = oid) then raise exception 'Encomenda sem itens para reservar.'; end if;
  for item in select * from public.order_items where order_id = oid order by id loop
    if not exists (select 1 from public.order_inventory_recipes where order_item_id = item.id) then
      -- A-03: opções com fator de produção cadastrado não exigem revisão; só texto livre ou opção marcada para revisão
      factor := inventory_private.option_factor(item.option_ids);
      if item.customization is not null or factor is null then
        raise exception 'Revise ficha e quantidade de produção de % devido à personalização.', item.product_name;
      end if;
      select id into recipe from public.recipes where product_id = item.product_id order by version desc limit 1;
      if recipe is null then raise exception 'Falta ficha técnica para %.', item.product_name; end if;
      insert into public.order_inventory_recipes values (item.id,recipe,factor,auth.uid());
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

create or replace function inventory_private.order_inventory_transition() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cutover timestamptz;
begin
  if old.status is not distinct from new.status or new.status not in ('confirmado','em_producao','cancelado') then return new; end if;
  perform pg_advisory_xact_lock(17460247);
  select enabled_at into cutover from public.inventory_control;
  if cutover is null or old.created_at < cutover then return new; end if;
  perform set_config('mr.stock_phase', new.status, true);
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

create or replace function public.admin_inventory(command text, payload jsonb, request_id uuid)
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
    when 'disable_orders' then
      -- A-03: desativação reversível; devolve reservas das encomendas ainda não produzidas
      reason := inventory_private.inventory_text(payload->'reason',300);
      if reason is null then raise exception 'Informe o motivo da desativação.'; end if;
      if (select enabled_at from public.inventory_control) is null then raise exception 'A integração com encomendas já está desativada.'; end if;
      for order_line in select distinct a.order_id from inventory_private.inventory_allocations a loop
        perform inventory_private.release_order(order_line,false);
      end loop;
      update public.inventory_control set enabled_at = null, enabled_by = null;
      insert into public.inventory_control_events (action, reason, actor) values ('disabled', reason, auth.uid());
    when 'enable_orders' then
      update public.inventory_control set enabled_at = transaction_timestamp(), enabled_by = auth.uid() where enabled_at is null;
      if not found then raise exception 'A integração com encomendas já está ativa.'; end if;
      insert into public.inventory_control_events (action, reason, actor)
      values ('enabled', coalesce(inventory_private.inventory_text(payload->'reason',300), 'ativação'), auth.uid());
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

create or replace function finance_private.snapshot_costs(oid uuid, quote bigint) returns void language plpgsql set search_path = '' as $$
declare
  item record; recipe public.recipes; defaults public.cost_settings; multiplier numeric; product_recipe uuid;
  ingredient_cost numeric; missing_cost boolean;
  ingredients numeric := 0; packaging numeric := 0; labor numeric := 0; overhead numeric := 0; total_units numeric := 0;
  snapshots jsonb := '[]'; missing text[] := '{}'; no_recipe boolean := false;
begin
  select * into strict defaults from public.cost_settings;
  for item in select * from public.order_items where order_id = oid order by id loop
    select s.recipe_id,s.units_per_item into product_recipe,multiplier from public.order_inventory_recipes s where s.order_item_id = item.id;
    if product_recipe is null and item.customization is null and inventory_private.option_factor(item.option_ids) is not null then
      select r.id into product_recipe from public.recipes r where r.product_id=item.product_id order by version desc limit 1;
      multiplier := inventory_private.option_factor(item.option_ids);
    end if;
    if product_recipe is null then
      missing := array_append(missing,coalesce(item.product_name,'Item sem ficha'));
      no_recipe := true;
      continue;
    end if;
    select * into strict recipe from public.recipes where id = product_recipe;
    multiplier := multiplier * item.qty;
    select sum(ri.qty * public.ingredient_cost_per_base(i) * u.to_base), count(*)=0 or bool_or(i.purchase_cost_cents <= 0
      or public.unit_dim(ri.unit) is distinct from public.unit_dim(i.purchase_unit))
    into ingredient_cost,missing_cost from public.recipe_items ri join public.ingredients i on i.id=ri.ingredient_id
    join public.units u on u.code=ri.unit where ri.recipe_id=recipe.id;
    if missing_cost then missing := array_append(missing,coalesce(item.product_name,'Item sem custo'));
    else ingredient_cost := ingredient_cost * 100 * multiplier / (recipe.yield_units * (1-recipe.loss_pct));
      ingredients := ingredients + ingredient_cost;
    end if;
    packaging := packaging + recipe.packaging_cents * multiplier;
    labor := labor + recipe.labor_minutes * defaults.labor_hour_cents * multiplier / 60;
    total_units := total_units + multiplier;
    snapshots := snapshots || jsonb_build_object('orderItemId',item.id,'productId',item.product_id,'name',item.product_name,
      'recipeId',recipe.id,'version',recipe.version,'units',multiplier,'ingredientCents',case when not missing_cost then round(ingredient_cost) end,
      'packagingCents',round(recipe.packaging_cents * multiplier),'laborCents',round(recipe.labor_minutes * defaults.labor_hour_cents * multiplier / 60),
      'overheadCents',round(defaults.overhead_monthly_cents::numeric / defaults.units_monthly * multiplier));
  end loop;
  if jsonb_array_length(snapshots) = 0 then
    no_recipe := true;
    if cardinality(missing)=0 then missing := array['Sem itens com ficha técnica']; end if;
  end if;
  overhead := defaults.overhead_monthly_cents::numeric / defaults.units_monthly * total_units;
  insert into public.finance_order_costs (order_id,quote_cents,recipe_snapshots,ingredients_cents,packaging_cents,labor_cents,overhead_cents,fees_cents,missing_items)
  values (oid,quote,snapshots,case when not no_recipe and cardinality(missing)=0 then round(ingredients) end,
    case when not no_recipe then round(packaging) end,case when not no_recipe then round(labor) end,case when not no_recipe then round(overhead) end,
    case when not no_recipe or defaults.fixed_fee_cents=0 then round(quote*defaults.pct_fees + defaults.fixed_fee_cents*total_units) end,missing)
  on conflict (order_id) do nothing;
end $$;

create or replace function public.admin_set_order_status(oid uuid, new_status text, note text default null)
returns void language plpgsql security definer set search_path = '' as $$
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
  elsif new_status = 'cancelado' and o.capacity_reserved and o.status = 'confirmado' then
    -- A-10: só devolve a agenda se a produção ainda não começou
    update public.capacity_days set used_units = used_units - o.capacity_units where day = o.event_date;
    update public.orders set capacity_reserved = false where id = oid;
  end if;
  update public.orders set status = new_status, updated_at = now() where id = oid;
  insert into public.order_events (order_id, from_status, to_status, note) values (oid, o.status, new_status, note);
end $$;

-- A-03: transição com exceção de falta explícita (motivo obrigatório). Nunca cria saldo negativo.
drop function public.admin_transition_order(uuid, text);
create function public.admin_transition_order(oid uuid, next_status text, shortage_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare detail text; stack text; reason text := nullif(btrim(shortage_reason), '');
begin
  perform public.assert_admin();
  if reason is not null and (char_length(reason) not between 3 and 300 or next_status not in ('confirmado','em_producao')) then
    raise exception 'Exceção de falta exige motivo (3 a 300 caracteres) e vale só para confirmar ou produzir.' using errcode = '22023';
  end if;
  begin
    perform set_config('mr.stock_override', coalesce(reason, ''), true);
    perform public.admin_set_order_status(oid, next_status, case when reason is not null then left('Exceção de estoque: ' || reason, 300) end);
    perform set_config('mr.stock_override', '', true);
  exception when raise_exception then
    perform set_config('mr.stock_override', '', true);
    get stacked diagnostics detail = message_text, stack = pg_exception_context;
    if next_status not in ('confirmado','em_producao') or
      (stack not like '%inventory_private.allocate_order(%' and stack not like '%inventory_private.snapshot_order(%') then raise; end if;
    insert into public.inventory_order_exceptions(order_id,requested_status,detail,actor) values(oid,next_status,detail,auth.uid());
    return jsonb_build_object('error',detail);
  end;
  return jsonb_build_object('shortages', (select count(*) from public.order_inventory_shortages s where s.order_id = oid));
end $$;

-- A-03: prontidão (dry-run) das encomendas em aberto antes de ativar ou confirmar
create function public.admin_inventory_readiness() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return coalesce((
    with open_orders as (
      select o.id, o.public_code, o.event_date from public.orders o where o.status in ('solicitado','orcado')
    ), items as (
      select oo.id order_id, oo.public_code, oo.event_date, oi.id item_id, oi.product_name, oi.qty, oi.customization,
        coalesce(a.recipe_id, (select r.id from public.recipes r where r.product_id = oi.product_id order by r.version desc limit 1)) recipe_id,
        coalesce(a.units_per_item, case when oi.customization is null then inventory_private.option_factor(oi.option_ids) end) factor
      from open_orders oo join public.order_items oi on oi.order_id = oo.id
      left join public.order_inventory_recipes a on a.order_item_id = oi.id
    ), needs as (
      select i.order_id, ri.ingredient_id, sum(ri.qty * u.to_base * i.qty * i.factor / (r.yield_units * (1 - r.loss_pct))) qty
      from items i join public.recipes r on r.id = i.recipe_id join public.recipe_items ri on ri.recipe_id = r.id
      join public.units u on u.code = ri.unit where i.factor is not null group by 1, 2
    ), short as (
      select n.order_id, jsonb_agg(jsonb_build_object('ingredient', g.name, 'missing', round(n.qty - coalesce(av.qty, 0), 6)) order by g.name) list
      from needs n join public.ingredients g on g.id = n.ingredient_id
      join open_orders oo on oo.id = n.order_id
      left join lateral (select sum(b.remaining_qty - b.reserved_qty) qty from public.inventory_batches b
        where b.ingredient_id = n.ingredient_id and (b.expires is null or b.expires >= oo.event_date)
          and (b.purchase_item_id is not null or b.initial_cents > 0)) av on true
      where n.qty > coalesce(av.qty, 0) group by n.order_id
    )
    select jsonb_agg(jsonb_build_object('orderId', oo.id, 'code', oo.public_code, 'date', oo.event_date,
      'review', (select coalesce(jsonb_agg(i.product_name), '[]') from items i where i.order_id = oo.id and (i.factor is null or i.recipe_id is null)),
      'shortages', coalesce(s.list, '[]')) order by oo.event_date)
    from open_orders oo left join short s on s.order_id = oo.id
    where s.list is not null or exists (select 1 from items i where i.order_id = oo.id and (i.factor is null or i.recipe_id is null))
  ), '[]'::jsonb);
end $$;

revoke execute on all functions in schema inventory_private from public, anon, authenticated;
revoke execute on all functions in schema finance_private from public, anon, authenticated;
revoke all on function public.admin_transition_order(uuid, text, text), public.admin_inventory_readiness() from public, anon, authenticated;
grant execute on function public.admin_transition_order(uuid, text, text), public.admin_inventory_readiness() to authenticated;
