create function public.public_available_dates(product_slug text, option_ids uuid[] default '{}')
returns date[]
language sql stable security definer set search_path = ''
as $$
  with product as (
    select id, capacity_units from public.products
    where published and slug = case when octet_length(product_slug) <= 60 then product_slug end
      and cardinality(option_ids) <= 6
  ), options as (
    select o.id, o.kind, o.capacity_extra
    from public.product_options o join product p on o.product_id = p.id
    where o.active and o.id = any(option_ids)
  ), need as (
    select capacity_units + (select coalesce(sum(capacity_extra), 0) from options) as units
    from product
    where (select count(*) from options) = cardinality(option_ids)
      and not exists (select 1 from options where kind in ('tamanho','recheio','cobertura')
                      group by kind having count(*) > 1)
  )
  select coalesce(array_agg(c.day order by c.day), '{}'::date[])
  from public.capacity_days c cross join public.order_settings s cross join need
  where c.day between (now() at time zone s.timezone)::date + s.min_notice_days
                  and (now() at time zone s.timezone)::date + s.horizon_days
    and c.capacity_units - c.used_units >= need.units
$$;

revoke all on function public.public_available_dates(text, uuid[]) from public, anon, authenticated;
grant execute on function public.public_available_dates(text, uuid[]) to anon, authenticated;
