-- Maison Rosé — FEI-002-A: regras de negócio no servidor e RLS deny-by-default.
-- Público (anon): só public_catalog(), request_order() e order_status_public(). Nenhuma tabela é legível.
-- Admin: usuário autenticado presente em admin_users (checado no servidor por is_admin()).

create table public.order_settings (
  id boolean primary key default true check (id),
  min_notice_days integer not null default 2 check (min_notice_days between 0 and 60),
  horizon_days integer not null default 60 check (horizon_days between 1 and 365),
  max_requests_per_phone_day integer not null default 3 check (max_requests_per_phone_day between 1 and 50),
  timezone text not null default 'America/Sao_Paulo'
);
insert into public.order_settings default values;

-- ---------- Autorização ----------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid())
$$;

create or replace function public.assert_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'acesso restrito ao painel' using errcode = '42501';
  end if;
end $$;

-- ---------- Unidades ----------
create or replace function public.convert_qty(qty numeric, from_unit text, to_unit text)
returns numeric language plpgsql stable set search_path = public as $$
declare a public.units; b public.units;
begin
  if qty is null or qty < 0 then raise exception 'quantidade inválida' using errcode = '22023'; end if;
  select * into a from public.units where code = from_unit;
  select * into b from public.units where code = to_unit;
  if a.code is null or b.code is null then raise exception 'unidade desconhecida' using errcode = '22023'; end if;
  if a.dimension <> b.dimension then
    raise exception 'não dá para converter % (%) em % (%)', from_unit, a.dimension, to_unit, b.dimension using errcode = '22023';
  end if;
  return qty * a.to_base / b.to_base;
end $$;

-- ---------- Calculadora (mesma fórmula de lib/pricing.js) ----------
-- preço = custo total / (1 - taxas percentuais - margem); dinheiro arredondado ao centavo no fim.
create or replace function public.calc_price(p jsonb)
returns jsonb language plpgsql immutable as $$
declare
  ing numeric := coalesce((p->>'ingredientCost')::numeric, 0);
  pack numeric := coalesce((p->>'packagingCost')::numeric, 0);
  lh numeric := coalesce((p->>'laborHours')::numeric, 0);
  lr numeric := coalesce((p->>'laborHourCost')::numeric, 0);
  om numeric := coalesce((p->>'overheadMonthly')::numeric, 0);
  um numeric := coalesce((p->>'unitsMonthly')::numeric, 0);
  ff numeric := coalesce((p->>'fixedFees')::numeric, 0);
  pf numeric := coalesce((p->>'pctFees')::numeric, 0);
  mg numeric := coalesce((p->>'margin')::numeric, 0);
  labor numeric; overhead numeric; variable numeric; total numeric; denom numeric; price numeric; fees numeric; profit numeric;
begin
  if least(ing, pack, lh, lr, om, um, ff, pf, mg) < 0 then raise exception 'valores não podem ser negativos' using errcode = '22023'; end if;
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

-- Custo da ficha técnica: quantidades líquidas; perda aplicada uma vez sobre o total.
create or replace function public.recipe_cost_snapshot(rid uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.recipes; items jsonb; net numeric;
begin
  perform public.assert_admin();
  select * into r from public.recipes where id = rid;
  if r.id is null then raise exception 'ficha técnica não encontrada' using errcode = 'P0002'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'ingredient', i.name, 'qty', ri.qty, 'unit', ri.unit,
           'costPerBase', round(public.ingredient_cost_per_base(i), 6),
           'cost', round(public.convert_qty(ri.qty, ri.unit, (select code from public.units where dimension = u.dimension and to_base = 1)) * public.ingredient_cost_per_base(i), 4))
         order by i.name), '[]'::jsonb),
         coalesce(sum(public.convert_qty(ri.qty, ri.unit, (select code from public.units where dimension = u.dimension and to_base = 1)) * public.ingredient_cost_per_base(i)), 0)
    into items, net
  from public.recipe_items ri
  join public.ingredients i on i.id = ri.ingredient_id
  join public.units u on u.code = ri.unit
  where ri.recipe_id = rid;
  return jsonb_build_object('recipeId', r.id, 'version', r.version, 'yieldUnits', r.yield_units, 'lossPct', r.loss_pct,
    'items', items, 'netCost', round(net, 4), 'grossCost', round(net / (1 - r.loss_pct), 4),
    'ingredientCostPerUnit', round(net / (1 - r.loss_pct) / r.yield_units, 4),
    'packagingCents', r.packaging_cents, 'laborMinutes', r.labor_minutes);
end $$;

-- Monta a simulação a partir da versão mais recente da ficha e dos parâmetros. Não grava nada.
create or replace function public.simulate_price(pid uuid, margin numeric default null, pct_fees numeric default null, discount numeric default 0)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.recipes; s public.cost_settings; snap jsonb; inputs jsonb; res jsonb; disc_price numeric;
begin
  perform public.assert_admin();
  select * into r from public.recipes where product_id = pid order by version desc limit 1;
  if r.id is null then raise exception 'produto sem ficha técnica' using errcode = 'P0002'; end if;
  if discount is null or discount < 0 or discount >= 1 then raise exception 'desconto precisa ficar entre 0 e 100%%' using errcode = '22023'; end if;
  select * into s from public.cost_settings;
  snap := public.recipe_cost_snapshot(r.id);
  inputs := jsonb_build_object(
    'ingredientCost', (snap->>'ingredientCostPerUnit')::numeric,
    'packagingCost', r.packaging_cents / 100.0,
    'laborHours', r.labor_minutes / 60.0,
    'laborHourCost', s.labor_hour_cents / 100.0,
    'overheadMonthly', s.overhead_monthly_cents / 100.0,
    'unitsMonthly', s.units_monthly,
    'fixedFees', s.fixed_fee_cents / 100.0,
    'pctFees', coalesce(pct_fees, s.pct_fees),
    'margin', coalesce(margin, s.default_margin),
    'discount', discount);
  res := public.calc_price(inputs);
  disc_price := round((res->>'price')::numeric * (1 - discount), 2);
  res := res || jsonb_build_object('discounted', jsonb_build_object(
    'price', disc_price,
    'profit', round(disc_price - (res->>'totalCost')::numeric - disc_price * coalesce(pct_fees, s.pct_fees), 2)),
    'breakEvenUnits', case when (res->>'price')::numeric * (1 - coalesce(pct_fees, s.pct_fees)) - (res->>'variableCost')::numeric > 0
      then ceil((s.overhead_monthly_cents / 100.0) / ((res->>'price')::numeric * (1 - coalesce(pct_fees, s.pct_fees)) - (res->>'variableCost')::numeric))
      else null end);
  return jsonb_build_object('productId', pid, 'recipeId', r.id, 'recipeVersion', r.version, 'inputs', inputs, 'costSnapshot', snap, 'result', res);
end $$;

-- Guarda a simulação no histórico (snapshot de custos + versão da receita). Não altera o catálogo.
create or replace function public.save_price_simulation(pid uuid, margin numeric default null, pct_fees numeric default null, discount numeric default 0)
returns uuid language plpgsql security definer set search_path = public as $$
declare sim jsonb; new_id uuid;
begin
  sim := public.simulate_price(pid, margin, pct_fees, discount);
  insert into public.price_simulations (product_id, recipe_id, recipe_version, inputs, cost_snapshot, result, price_cents)
  values (pid, (sim->>'recipeId')::uuid, (sim->>'recipeVersion')::int, sim->'inputs', sim->'costSnapshot', sim->'result',
          round(((sim->'result'->>'price')::numeric) * 100)::int)
  returning id into new_id;
  return new_id;
end $$;

-- Publicar preço é sempre uma ação explícita do admin, a partir de uma simulação guardada.
create or replace function public.publish_price(simulation_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s public.price_simulations;
begin
  perform public.assert_admin();
  select * into s from public.price_simulations where id = simulation_id;
  if s.id is null then raise exception 'simulação não encontrada' using errcode = 'P0002'; end if;
  update public.products set published_price_cents = s.price_cents, published_at = now(), updated_at = now() where id = s.product_id;
end $$;

-- ---------- Site público ----------
create or replace function public.public_catalog()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'slug', p.slug, 'name', p.name, 'description', p.description, 'image', p.image_path, 'serves', p.serves,
    'priceCents', p.published_price_cents,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'kind', o.kind, 'label', o.label, 'extraCents', o.extra_cents) order by o.sort), '[]'::jsonb)
                from public.product_options o where o.product_id = p.id and o.active))
    order by p.sort, p.name), '[]'::jsonb)
  from public.products p where p.published
$$;

create or replace function public.make_public_code()
returns text language sql volatile as $$
  select 'MR-' || upper(substr(translate(encode(gen_random_bytes(6), 'base64'), '+/=0O1Il', 'XYZ'), 1, 6))
$$;

-- Pedido de orçamento/encomenda: valida tudo no servidor e reserva capacidade de forma atômica.
-- Não confirma pagamento nem preço: o status nasce "solicitado".
create or replace function public.request_order(payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  st public.order_settings;
  v_name text := btrim(coalesce(payload->>'name', ''));
  v_phone text := regexp_replace(coalesce(payload->>'phone', ''), '\D', '', 'g');
  v_email text := nullif(btrim(coalesce(payload->>'email', '')), '');
  v_date date;
  v_ful text := payload->>'fulfillment';
  v_addr text := nullif(btrim(coalesce(payload->>'address', '')), '');
  v_notes text := nullif(btrim(coalesce(payload->>'notes', '')), '');
  v_items jsonb := payload->'items';
  it jsonb; prod public.products; opt_ids uuid[]; opt_cap integer; units_needed integer := 0;
  today date; cust_id uuid; ord_id uuid; code text; token uuid; recent integer; reserved integer;
  lines jsonb := '[]'::jsonb;
begin
  select * into st from public.order_settings;
  today := (now() at time zone st.timezone)::date;

  if char_length(v_name) not between 2 and 120 then raise exception 'informe seu nome' using errcode = '22023'; end if;
  if v_phone !~ '^[0-9]{10,13}$' then raise exception 'informe um telefone com DDD' using errcode = '22023'; end if;
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'e-mail inválido' using errcode = '22023'; end if;
  begin v_date := (payload->>'date')::date; exception when others then raise exception 'data inválida' using errcode = '22023'; end;
  if v_date is null or v_date < today + st.min_notice_days or v_date > today + st.horizon_days then
    raise exception 'escolha uma data entre % e % dias a partir de hoje', st.min_notice_days, st.horizon_days using errcode = '22023';
  end if;
  if v_ful not in ('retirada', 'entrega') then raise exception 'escolha retirada ou entrega' using errcode = '22023'; end if;
  if v_ful = 'entrega' and (v_addr is null or char_length(v_addr) > 300) then raise exception 'informe o endereço de entrega' using errcode = '22023'; end if;
  if v_notes is not null and char_length(v_notes) > 1000 then raise exception 'detalhes muito longos' using errcode = '22023'; end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) not between 1 and 10 then raise exception 'escolha de 1 a 10 itens' using errcode = '22023'; end if;

  -- limite simples contra abuso
  select count(*) into recent from public.orders o join public.customers c on c.id = o.customer_id
   where c.phone = v_phone and o.created_at > now() - interval '1 day';
  if recent >= st.max_requests_per_phone_day then raise exception 'muitos pedidos hoje para este telefone; fale com a loja' using errcode = '22023'; end if;

  -- itens: só produtos publicados e opções ativas desse produto
  for it in select * from jsonb_array_elements(v_items) loop
    select * into prod from public.products where slug = it->>'slug' and published;
    if prod.id is null then raise exception 'produto indisponível' using errcode = '22023'; end if;
    if coalesce((it->>'qty')::int, 0) not between 1 and 5 then raise exception 'quantidade entre 1 e 5' using errcode = '22023'; end if;
    select coalesce(array_agg(o.id), '{}'), coalesce(sum(o.capacity_extra), 0) into opt_ids, opt_cap
      from public.product_options o
     where o.product_id = prod.id and o.active
       and o.id in (select (x)::uuid from jsonb_array_elements_text(coalesce(it->'options', '[]'::jsonb)) x);
    if cardinality(opt_ids) <> jsonb_array_length(coalesce(it->'options', '[]'::jsonb)) then raise exception 'opção inválida' using errcode = '22023'; end if;
    units_needed := units_needed + (prod.capacity_units + opt_cap) * (it->>'qty')::int;
    lines := lines || jsonb_build_object('product_id', prod.id, 'options', to_jsonb(opt_ids), 'qty', (it->>'qty')::int,
                                         'price', prod.published_price_cents, 'cap', (prod.capacity_units + opt_cap) * (it->>'qty')::int);
  end loop;

  -- reserva atômica: um único UPDATE condicionado; a linha fica travada até o fim da transação
  update public.capacity_days set used_units = used_units + units_needed
   where day = v_date and used_units + units_needed <= capacity_units
  returning used_units into reserved;
  if reserved is null then raise exception 'sem disponibilidade para esta data' using errcode = 'P0001'; end if;

  insert into public.customers (name, phone, email, is_demo) values (v_name, v_phone, v_email, false) returning id into cust_id;
  loop
    code := public.make_public_code();
    exit when not exists (select 1 from public.orders where public_code = code);
  end loop;
  insert into public.orders (public_code, customer_id, event_date, fulfillment, address, notes, capacity_units, is_demo)
  values (code, cust_id, v_date, v_ful, v_addr, v_notes, units_needed, false)
  returning id, tracking_token into ord_id, token;
  insert into public.order_items (order_id, product_id, option_ids, qty, unit_price_cents, capacity_units)
  select ord_id, (l->>'product_id')::uuid, array(select jsonb_array_elements_text(l->'options'))::uuid[], (l->>'qty')::int, (l->>'price')::int, (l->>'cap')::int
  from jsonb_array_elements(lines) l;
  insert into public.order_events (order_id, to_status, note, actor) values (ord_id, 'solicitado', 'pedido feito pelo site', null);

  return jsonb_build_object('code', code, 'token', token, 'status', 'solicitado', 'date', v_date);
end $$;

-- Acompanhamento: precisa do código e do token; não devolve dados pessoais.
create or replace function public.order_status_public(code text, token uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', o.public_code, 'status', o.status, 'date', o.event_date, 'fulfillment', o.fulfillment,
    'items', (select jsonb_agg(jsonb_build_object('name', p.name, 'qty', i.qty)) from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id))
  from public.orders o where o.public_code = code and o.tracking_token = token
$$;

-- ---------- Painel: estados da encomenda ----------
create or replace function public.admin_set_order_status(oid uuid, new_status text, note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare o public.orders; allowed text[];
begin
  perform public.assert_admin();
  select * into o from public.orders where id = oid for update;
  if o.id is null then raise exception 'encomenda não encontrada' using errcode = 'P0002'; end if;
  allowed := case o.status
    when 'solicitado' then array['orcado', 'confirmado', 'cancelado']
    when 'orcado' then array['confirmado', 'cancelado']
    when 'confirmado' then array['em_producao', 'cancelado']
    when 'em_producao' then array['pronto', 'cancelado']
    when 'pronto' then array['entregue', 'cancelado']
    else array[]::text[] end;
  if not (new_status = any (allowed)) then
    raise exception 'mudança de % para % não é permitida', o.status, new_status using errcode = '22023';
  end if;
  if new_status = 'cancelado' then
    update public.capacity_days set used_units = greatest(used_units - o.capacity_units, 0) where day = o.event_date;
  end if;
  update public.orders set status = new_status, updated_at = now() where id = oid;
  insert into public.order_events (order_id, from_status, to_status, note) values (oid, o.status, new_status, note);
end $$;

-- ---------- RLS deny-by-default ----------
do $$
declare t text;
begin
  foreach t in array array['admin_users', 'units', 'products', 'product_options', 'ingredients', 'recipes', 'recipe_items',
                           'cost_settings', 'price_simulations', 'capacity_days', 'customers', 'orders', 'order_items',
                           'order_events', 'order_settings'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy admin_all on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;
-- admin_users: admins leem, ninguém se promove pelo cliente (só service_role / SQL)
drop policy admin_all on public.admin_users;
revoke insert, update, delete on public.admin_users from authenticated;
create policy admin_read on public.admin_users for select to authenticated using (public.is_admin());
-- histórico de eventos e simulações não é editável
revoke update, delete on public.order_events, public.price_simulations from authenticated;

-- funções: público só as três de site; demais só autenticados (e checam admin por dentro)
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.public_catalog(), public.request_order(jsonb), public.order_status_public(text, uuid) to anon, authenticated;
grant execute on function public.is_admin(), public.convert_qty(numeric, text, text), public.calc_price(jsonb),
  public.recipe_cost_snapshot(uuid), public.simulate_price(uuid, numeric, numeric, numeric),
  public.save_price_simulation(uuid, numeric, numeric, numeric), public.publish_price(uuid),
  public.admin_set_order_status(uuid, text, text), public.ingredient_cost_per_base(public.ingredients) to authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
