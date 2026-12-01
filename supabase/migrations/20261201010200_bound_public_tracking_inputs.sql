-- Limita a entrada antes de calcular o hash, inclusive nas chamadas diretas à RPC.
create or replace function public.order_status_public(code text, token text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if code is null or octet_length(code) not between 1 and 64
      or token is null or octet_length(token) not between 22 and 128
      or token !~ '^[A-Za-z0-9_-]+$' then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'code', o.public_code, 'status', o.status, 'date', o.event_date, 'fulfillment', o.fulfillment,
      'quotedTotalCents', o.quoted_total_cents,
      'items', (select jsonb_agg(jsonb_build_object(
        'name', i.product_name, 'qty', i.qty,
        'options', (select jsonb_agg(e->>'label') from jsonb_array_elements(i.options_snapshot) e)
      ) order by i.id) from public.order_items i where i.order_id = o.id)
    )
    from public.orders o
    where o.public_code = code and o.tracking_token_hash = extensions.digest(token, 'sha256')
  );
end;
$$;

revoke all on function public.order_status_public(text, text) from public;
grant execute on function public.order_status_public(text, text) to anon, authenticated;
