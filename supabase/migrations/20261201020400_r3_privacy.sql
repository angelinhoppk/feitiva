-- FEI-002-R3 · Pacote 5 (A-14): retenção e anonimização de clientes sem quebrar vínculos financeiros.
-- A política (prazos, base legal, canal do titular) depende de aprovação jurídica: ver docs/fei-002/FEI-002-R3.md.

create table public.privacy_requests (
  id bigint generated always as identity primary key,
  customer_id uuid not null references public.customers on delete restrict,
  action text not null check (action in ('anonymize')),
  reason text not null check (char_length(reason) between 3 and 300),
  affected_customers integer not null,
  affected_orders integer not null,
  actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
alter table public.privacy_requests enable row level security;
revoke all on public.privacy_requests from public, anon, authenticated;
grant select on public.privacy_requests to authenticated;
create policy admin_read on public.privacy_requests for select to authenticated using ((select public.is_admin()));
create trigger append_only before update or delete on public.privacy_requests for each row execute function public.forbid_change();

-- cadastros sem encomenda aberta, sem saldo/crédito e com última encomenda há mais de N meses (mínimo 6)
create function public.admin_privacy_candidates(months integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.assert_admin();
  if months is null or months < 6 or months > 120 then raise exception 'Informe de 6 a 120 meses.' using errcode = '22023'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('customerId', c.id, 'lastOrder', x.last_day, 'orders', x.n) order by x.last_day)
    from public.customers c
    join lateral (select max(o.event_date) last_day, count(*) n, bool_or(o.status not in ('entregue','cancelado')) open_
      from public.orders o join public.customers m on m.id = o.customer_id where coalesce(m.merged_into, m.id) = c.id) x on true
    where c.merged_into is null and c.anonymized_at is null and x.n > 0 and not x.open_
      and x.last_day < (now() at time zone 'America/Sao_Paulo')::date - make_interval(months => months)
      and not exists (select 1 from finance_private.balances(inventory_private.inventory_today()) b
        join public.orders o on o.id = b.order_id join public.customers m on m.id = o.customer_id
        where coalesce(m.merged_into, m.id) = c.id and (b.outstanding_cents > 0 or b.credit_cents > 0) and not (b.cancelled and b.credit_cents = 0))), '[]'::jsonb);
end $$;

-- substitui dados pessoais (nome, telefone, e-mail, endereço, observações, personalização) mantendo ids e valores
create function public.admin_anonymize_customer(customer uuid, reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.customers; ids uuid[]; n_orders integer;
begin
  perform public.assert_admin();
  if reason is null or char_length(btrim(reason)) not between 3 and 300 then raise exception 'Informe o motivo (pedido do titular, prazo de retenção…).' using errcode = '22023'; end if;
  select * into c from public.customers where id = customer for update;
  if c.id is null then raise exception 'Cliente não encontrado.' using errcode = 'P0002'; end if;
  if c.merged_into is not null then raise exception 'Anonimize o cadastro principal.' using errcode = '22023'; end if;
  if c.anonymized_at is not null then raise exception 'Cliente já anonimizado.' using errcode = '22023'; end if;
  select array_agg(id order by id) into ids from public.customers where id = customer or merged_into = customer;
  perform 1 from public.customers where id = any(ids) order by id for update;
  if exists (select 1 from public.orders o where o.customer_id = any(ids) and o.status not in ('entregue','cancelado')) then
    raise exception 'Há encomenda em andamento para este cliente.' using errcode = '22023';
  end if;
  if exists (select 1 from finance_private.balances(inventory_private.inventory_today()) b join public.orders o on o.id = b.order_id
             where o.customer_id = any(ids) and ((not b.cancelled and b.outstanding_cents > 0) or b.credit_cents > 0)) then
    raise exception 'Há saldo ou reembolso pendente: regularize antes de anonimizar.' using errcode = '22023';
  end if;
  update public.customers set name = 'Cliente anonimizado', phone = '0000000000', email = null, anonymized_at = now() where id = any(ids);
  update public.orders set address = case when fulfillment = 'entrega' then 'Endereço removido (anonimização)' end, notes = null where customer_id = any(ids);
  get diagnostics n_orders = row_count;
  update public.order_items set customization = null where order_id in (select id from public.orders where customer_id = any(ids));
  insert into public.privacy_requests (customer_id, action, reason, affected_customers, affected_orders, actor)
  values (customer, 'anonymize', btrim(reason), cardinality(ids), n_orders, auth.uid());
  return jsonb_build_object('customers', cardinality(ids), 'orders', n_orders);
end $$;

revoke all on function public.admin_privacy_candidates(integer), public.admin_anonymize_customer(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_privacy_candidates(integer), public.admin_anonymize_customer(uuid, text) to authenticated;
