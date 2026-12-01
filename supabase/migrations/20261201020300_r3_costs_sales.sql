-- FEI-002-R3 · Pacote 4 (A-04, A-07): custo do estoque oferecido à precificação; vendas com base explícita e valor líquido.

create table public.ingredient_cost_changes (
  id bigint generated always as identity primary key,
  ingredient_id uuid not null references public.ingredients on delete restrict,
  old_cost_cents integer not null,
  new_cost_cents integer not null,
  source text not null check (source in ('average','last')),
  reason text not null check (char_length(reason) between 3 and 300),
  actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
alter table public.ingredient_cost_changes enable row level security;
revoke all on public.ingredient_cost_changes from public, anon, authenticated;
grant select on public.ingredient_cost_changes to authenticated;
create policy admin_read on public.ingredient_cost_changes for select to authenticated using ((select public.is_admin()));
create trigger append_only before update or delete on public.ingredient_cost_changes for each row execute function public.forbid_change();

-- custo por unidade-base em centavos: cadastro manual × média ponderada do estoque × última compra
create function public.admin_ingredient_cost_suggestions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('ingredientId', i.id, 'name', i.name,
      'manualPerBase', round(i.purchase_cost_cents::numeric / (i.purchase_qty * u.to_base), 6),
      'averagePerBase', avg_cost.v, 'lastPerBase', last_cost.v, 'lastAt', last_cost.at) order by i.name)
    from public.ingredients i join public.units u on u.code = i.purchase_unit
    left join lateral (select round(sum(b.remaining_cents)::numeric / nullif(sum(b.remaining_qty), 0), 6) v from public.inventory_batches b
      where b.ingredient_id = i.id and b.remaining_qty > 0 and (b.purchase_item_id is not null or b.initial_cents > 0)) avg_cost on true
    left join lateral (select round(b.initial_cents::numeric / b.initial_qty, 6) v, b.acquired at from public.inventory_batches b
      where b.ingredient_id = i.id and b.purchase_item_id is not null order by b.acquired desc, b.id desc limit 1) last_cost on true), '[]'::jsonb);
end $$;

-- aplica explicitamente (com motivo) o custo do estoque ao cadastro usado pela precificação; simulações antigas mantêm seus snapshots
create function public.admin_apply_ingredient_cost(ingredient uuid, source text, reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.ingredients; per_base numeric; new_cents integer; base_factor numeric;
begin
  perform public.assert_admin();
  if source is null or source not in ('average','last') then raise exception 'Escolha média do estoque ou última compra.' using errcode = '22023'; end if;
  if reason is null or char_length(btrim(reason)) not between 3 and 300 then raise exception 'Informe o motivo.' using errcode = '22023'; end if;
  select * into i from public.ingredients where id = ingredient for update;
  if i.id is null then raise exception 'Ingrediente não encontrado.' using errcode = 'P0002'; end if;
  if source = 'average' then
    select sum(b.remaining_cents)::numeric / nullif(sum(b.remaining_qty), 0) into per_base from public.inventory_batches b
     where b.ingredient_id = i.id and b.remaining_qty > 0 and (b.purchase_item_id is not null or b.initial_cents > 0);
  else
    select b.initial_cents::numeric / b.initial_qty into per_base from public.inventory_batches b
     where b.ingredient_id = i.id and b.purchase_item_id is not null order by b.acquired desc, b.id desc limit 1;
  end if;
  if per_base is null or per_base <= 0 then raise exception 'Sem custo de estoque para este ingrediente.' using errcode = '22023'; end if;
  select u.to_base into base_factor from public.units u where u.code = i.purchase_unit;
  new_cents := round(per_base * i.purchase_qty * base_factor);
  if new_cents < 1 or new_cents > 100000000 then raise exception 'Custo calculado fora dos limites.' using errcode = '22023'; end if;
  update public.ingredients set purchase_cost_cents = new_cents where id = i.id;
  insert into public.ingredient_cost_changes (ingredient_id, old_cost_cents, new_cost_cents, source, reason, actor)
  values (i.id, i.purchase_cost_cents, new_cents, source, btrim(reason), auth.uid());
  return jsonb_build_object('old', i.purchase_cost_cents, 'new', new_cents);
end $$;

create or replace function public.admin_sales_summary(from_day date, to_day date)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  business_zone text;
begin
  perform public.assert_admin();
  if from_day is null or to_day is null or to_day < from_day or to_day - from_day > 366 then
    raise exception 'Período de vendas inválido.' using errcode = '22023';
  end if;
  select timezone into strict business_zone from public.order_settings;
  return (
    with orders as (
      select o.id, coalesce(c.merged_into, c.id) as customer_id, quoted_total_cents, source, fulfillment,
        o.status = 'cancelado' as cancelled,
        o.status in ('confirmado','em_producao','pronto','entregue') as sold,
        (o.created_at at time zone business_zone)::date as day
      from public.orders o join public.customers c on c.id = o.customer_id
      where o.created_at >= (from_day::timestamp at time zone business_zone)
        and o.created_at < ((to_day + 1)::timestamp at time zone business_zone)
    ), totals as (
      select count(*) as received, count(quoted_total_cents) as quoted,
        count(*) filter (where sold) as sold, count(*) filter (where cancelled) as cancelled,
        coalesce(sum(quoted_total_cents) filter (where sold), 0) as total,
        count(quoted_total_cents) filter (where sold) as priced
      from orders
    ), repeated as (
      select customer_id from orders where sold group by customer_id having count(*) > 1
    ), products as (
      select coalesce(max(i.product_name), 'Produto sem nome histórico') as name, sum(i.qty) as quantity
      from orders o join public.order_items i on i.order_id = o.id
      where o.sold group by i.product_id
    ), series as (
      select group_key.kind, group_key.key, count(*) as count, coalesce(sum(o.quoted_total_cents), 0) as total
      from orders o cross join lateral (values
        ('byDay', o.day::text), ('byWeek', (o.day - (extract(isodow from o.day)::int - 1))::text),
        ('byMonth', to_char(o.day, 'YYYY-MM')), ('byFulfillment', o.fulfillment), ('bySource', o.source)
      ) as group_key(kind, key)
      where o.sold group by group_key.kind, group_key.key
    ), series_json as (
      select kind, jsonb_agg(jsonb_build_object('key', key, 'count', count, 'total', total) order by key) as items
      from series group by kind
    )
    select jsonb_build_object(
      -- A-07: 'total' = orçamentos de encomendas vendidas criadas no período; 'netTotal' = contas a receber líquidas (descontos, ajustes)
      'basis', 'created_at', 'netTotal', (select coalesce(sum(b.net_cents), 0) from finance_private.balances(inventory_private.inventory_today()) b
        join orders x on x.id = b.order_id where x.sold and not b.cancelled),
      'refundsDue', (select coalesce(sum(b.credit_cents), 0) from finance_private.balances(inventory_private.inventory_today()) b join orders x on x.id = b.order_id),
      'received', received, 'quoted', quoted, 'sold', sold, 'cancelled', cancelled, 'total', total,
      'average', round(total::numeric / nullif(priced, 0)), 'repeatCustomers', (select count(*) from repeated),
      'cancellation', cancelled::numeric / nullif(received, 0), 'conversion', priced::numeric / nullif(quoted, 0),
      'products', coalesce((select jsonb_agg(to_jsonb(p) order by quantity desc, name) from products p), '[]'::jsonb),
      'byDay', coalesce((select items from series_json where kind = 'byDay'), '[]'::jsonb),
      'byWeek', coalesce((select items from series_json where kind = 'byWeek'), '[]'::jsonb),
      'byMonth', coalesce((select items from series_json where kind = 'byMonth'), '[]'::jsonb),
      'byFulfillment', coalesce((select items from series_json where kind = 'byFulfillment'), '[]'::jsonb),
      'bySource', coalesce((select items from series_json where kind = 'bySource'), '[]'::jsonb)
    ) from totals
  );
end;
$$;

revoke all on function public.admin_ingredient_cost_suggestions(), public.admin_apply_ingredient_cost(uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_ingredient_cost_suggestions(), public.admin_apply_ingredient_cost(uuid, text, text) to authenticated;
