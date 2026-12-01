create index orders_created_at_idx on public.orders (created_at);

create function public.admin_sales_summary(from_day date, to_day date)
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
      select id, customer_id, quoted_total_cents, source, fulfillment,
        status = 'cancelado' as cancelled,
        status in ('confirmado','em_producao','pronto','entregue') as sold,
        (created_at at time zone business_zone)::date as day
      from public.orders
      where created_at >= (from_day::timestamp at time zone business_zone)
        and created_at < ((to_day + 1)::timestamp at time zone business_zone)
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

revoke all on function public.admin_sales_summary(date, date) from public, anon, authenticated;
grant execute on function public.admin_sales_summary(date, date) to authenticated;
