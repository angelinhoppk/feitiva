-- Uma chave nova substitui o hash anterior na mesma transação do evento.
create function public.admin_rotate_manual_tracking(order_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  selected public.orders;
  secret text;
begin
  perform public.assert_admin();
  select o.* into selected from public.orders o
    where o.id = order_id and o.source = 'painel'
    for update;
  if not found then
    raise exception 'Encomenda manual não encontrada.' using errcode = '22023';
  end if;
  secret := encode(extensions.gen_random_bytes(24), 'hex');
  update public.orders set tracking_token_hash = extensions.digest(secret, 'sha256')
    where id = selected.id;
  insert into public.order_events (order_id, from_status, to_status, note)
    values (selected.id, selected.status, selected.status, 'Chave de acompanhamento gerada.');
  return jsonb_build_object('code', selected.public_code, 'secret', secret);
end;
$$;

revoke all on function public.admin_rotate_manual_tracking(uuid) from public, anon, authenticated;
grant execute on function public.admin_rotate_manual_tracking(uuid) to authenticated;
