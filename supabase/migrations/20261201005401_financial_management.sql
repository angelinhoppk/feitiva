create schema finance_private;
revoke all on schema finance_private from public;

create table public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 80),
  direction text not null check (direction in ('receivable','payable')),
  system_key text unique,
  active boolean not null default true
);
create unique index finance_categories_name_idx on public.finance_categories(direction,lower(name));
insert into public.finance_categories (name,direction,system_key) values
  ('Vendas de produtos','receivable','orders'),('Ingredientes','payable','purchases'),
  ('Entrega','receivable',null),('Embalagens','payable',null),('Contas e serviços','payable',null),
  ('Mão de obra','payable',null),('Marketing','payable',null),('Equipamentos','payable',null),
  ('Transporte','payable',null),('Taxas de pagamento','payable',null),('Outras despesas','payable',null);

create table public.finance_recurring (
  id uuid primary key default gen_random_uuid(),
  description text not null check (length(description) between 2 and 180),
  category_id uuid not null references public.finance_categories on delete restrict,
  supplier_id uuid references public.suppliers on delete restrict,
  amount_cents bigint not null check (amount_cents between 1 and 1000000000000),
  start_month date not null check (extract(day from start_month) = 1),
  due_day integer not null check (due_day between 1 and 31),
  active boolean not null default true,
  actor uuid not null references auth.users
);
create table public.finance_obligations (
  id uuid primary key default gen_random_uuid(),
  direction text not null check (direction in ('receivable','payable')),
  category_id uuid not null references public.finance_categories on delete restrict,
  description text not null check (length(description) between 2 and 180),
  amount_cents bigint not null check (amount_cents between 1 and 1000000000000),
  booked_date date not null,
  due_date date not null check (due_date >= booked_date),
  order_id uuid unique references public.orders on delete restrict,
  customer_id uuid references public.customers on delete restrict,
  purchase_id uuid unique references public.purchases on delete restrict,
  supplier_id uuid references public.suppliers on delete restrict,
  recurring_id uuid references public.finance_recurring on delete restrict,
  recurring_month date,
  installment_group uuid,
  installment_index integer check (installment_index between 1 and 36),
  actor uuid not null references auth.users,
  created_at timestamptz not null default now(),
  unique (recurring_id,recurring_month),
  unique (installment_group,installment_index)
);
create index finance_obligations_by_date on public.finance_obligations(booked_date,due_date);
create index finance_obligations_by_supplier on public.finance_obligations(supplier_id) where supplier_id is not null;
create table public.finance_adjustments (
  id bigint generated always as identity primary key,
  obligation_id uuid not null references public.finance_obligations on delete restrict,
  book_date date not null,
  kind text not null check (kind in ('discount','adjustment','cancel','purchase_balance','due')),
  delta_cents bigint not null check (delta_cents <> 0 or kind in ('cancel','due')),
  new_due_date date check (new_due_date is null or new_due_date >= book_date),
  reason text not null check (length(reason) between 1 and 300),
  actor uuid not null references auth.users,
  created_at timestamptz not null default now(),
  check ((kind='due')=(new_due_date is not null))
);
create index finance_adjustments_obligation on public.finance_adjustments(obligation_id,book_date);
create unique index finance_one_cancel on public.finance_adjustments(obligation_id) where kind = 'cancel';
create table public.finance_transactions (
  id bigint generated always as identity primary key,
  obligation_id uuid references public.finance_obligations on delete restrict,
  category_id uuid references public.finance_categories on delete restrict,
  book_date date not null,
  kind text not null check (kind in ('opening','payment','refund','manual','reversal')),
  signed_cents bigint not null check (signed_cents <> 0 or kind = 'opening'),
  method text check (method in ('pix','dinheiro','credito','debito','transferencia','outro')),
  reference text check (length(reference) <= 120),
  note text not null check (length(note) between 1 and 300),
  parent_id bigint references public.finance_transactions on delete restrict,
  actor uuid not null references auth.users,
  created_at timestamptz not null default now(),
  check ((kind in ('refund','reversal')) = (parent_id is not null))
);
create unique index finance_single_opening on public.finance_transactions(kind) where kind = 'opening';
create unique index finance_one_reversal on public.finance_transactions(parent_id) where kind = 'reversal';
create index finance_cash_by_date on public.finance_transactions (book_date,id);
create index finance_cash_by_obligation on public.finance_transactions (obligation_id,book_date);
create index finance_cash_by_parent on public.finance_transactions (parent_id);

create table public.finance_order_costs (
  order_id uuid primary key references public.orders on delete restrict,
  quote_cents bigint not null check (quote_cents >= 0),
  recipe_snapshots jsonb not null,
  ingredients_cents bigint,
  packaging_cents bigint,
  labor_cents bigint,
  overhead_cents bigint,
  fees_cents bigint,
  missing_items text[] not null,
  created_at timestamptz not null default now()
);
create table public.finance_period_events (
  id bigint generated always as identity primary key,
  month date not null check (extract(day from month) = 1),
  kind text not null check (kind in ('close','reopen')),
  note text not null check (length(note) between 1 and 1000),
  snapshot jsonb,
  actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
create index finance_period_history on public.finance_period_events(month,id desc);
create table finance_private.requests (
  key uuid primary key,
  command text not null,
  digest bytea not null,
  result jsonb not null
);
alter table finance_private.requests enable row level security;

do $$
declare relation text;
begin
  foreach relation in array array['finance_categories','finance_recurring','finance_obligations','finance_adjustments',
    'finance_transactions','finance_order_costs','finance_period_events'] loop
    execute format('alter table public.%I enable row level security',relation);
    execute format('revoke all on public.%I from public,anon,authenticated',relation);
    execute format('grant select on public.%I to authenticated',relation);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))',relation);
    if relation not in ('finance_categories','finance_recurring') then
      execute format('create trigger append_only before update or delete on public.%I for each row execute function public.forbid_change()',relation);
    end if;
  end loop;
end $$;

create function finance_private.last_closed() returns date language sql stable set search_path = '' as $$
  select max(month) from (
    select distinct on (month) month,kind from public.finance_period_events order by month,id desc
  ) state where kind = 'close'
$$;
create function finance_private.open_day(value jsonb) returns date language plpgsql stable set search_path = '' as $$
declare d date := inventory_private.inventory_day(value);
begin
  if d is null or d > inventory_private.inventory_today() or d < date '2000-01-01' then
    raise exception 'Informe uma data de lançamento válida, até hoje.';
  end if;
  if d < finance_private.last_closed() + interval '1 month' then
    raise exception 'O lançamento afetaria um período fechado.';
  end if;
  return d;
end $$;
create function finance_private.category(id uuid, expected text) returns uuid language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.finance_categories c where c.id = category.id and c.direction = expected and c.active) then
    raise exception 'Escolha uma categoria ativa para este tipo de operação.';
  end if;
  return id;
end $$;

create function finance_private.balances(as_of date) returns table (
  id uuid,direction text,category_id uuid,description text,amount_cents bigint,booked_date date,due_date date,
  order_id uuid,purchase_id uuid,supplier_id uuid,net_cents bigint,paid_cents bigint,outstanding_cents bigint,
  credit_cents bigint,cancelled boolean,status text
) language sql stable set search_path = '' as $$
  with balances as (
    select o.*, o.amount_cents + coalesce(a.delta,0) as net,coalesce(p.paid,0) as paid,coalesce(a.cancelled,false) as cancelled,
      coalesce(a.due,o.due_date) as effective_due
    from public.finance_obligations o
    left join lateral (
      select sum(a.delta_cents)::bigint as delta,bool_or(a.kind='cancel') as cancelled,
        (array_agg(a.new_due_date order by a.book_date desc,a.id desc) filter(where kind='due'))[1] as due
      from public.finance_adjustments a where a.obligation_id=o.id and a.book_date <= as_of
    ) a on true
    left join lateral (
      select sum(t.signed_cents * case when o.direction='receivable' then 1 else -1 end)::bigint as paid
      from public.finance_transactions t where t.obligation_id=o.id and t.book_date <= as_of
    ) p on true
    where o.booked_date <= as_of
  )
  select id,direction,category_id,description,amount_cents,booked_date,effective_due,order_id,purchase_id,supplier_id,net,paid,
    greatest(net-paid,0),greatest(paid-net,0),cancelled,
    case when cancelled then 'cancelled' when paid >= net then 'settled' when effective_due < as_of then 'overdue'
      when paid > 0 then 'partial' else 'open' end
  from balances
$$;

create function finance_private.snapshot_costs(oid uuid, quote bigint) returns void language plpgsql set search_path = '' as $$
declare
  item record; recipe public.recipes; defaults public.cost_settings; multiplier numeric; product_recipe uuid;
  ingredient_cost numeric; missing_cost boolean;
  ingredients numeric := 0; packaging numeric := 0; labor numeric := 0; overhead numeric := 0; total_units numeric := 0;
  snapshots jsonb := '[]'; missing text[] := '{}'; no_recipe boolean := false;
begin
  select * into strict defaults from public.cost_settings;
  for item in select * from public.order_items where order_id = oid order by id loop
    select s.recipe_id,s.units_per_item into product_recipe,multiplier from public.order_inventory_recipes s where s.order_item_id = item.id;
    if product_recipe is null and item.customization is null and cardinality(item.option_ids)=0 then
      select r.id into product_recipe from public.recipes r where r.product_id=item.product_id order by version desc limit 1;
      multiplier := 1;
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

create function finance_private.auto_obligations() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  day date := inventory_private.inventory_today(); due date; oid uuid; obl uuid; sid uuid; cid uuid; source_total bigint; net bigint; target bigint;
  direction text; label text; category_key text;
begin
  if new.status is not distinct from old.status then return new; end if;
  if tg_table_name = 'orders' then
    if new.status not in ('confirmado','cancelado') then return new; end if;
    oid := new.id; cid := new.customer_id; source_total := new.quoted_total_cents; due := greatest(day,new.event_date);
    direction := 'receivable'; category_key := 'orders'; label := 'Encomenda ' || new.public_code;
  else
    if new.status not in ('ordered','cancelled') then return new; end if;
    sid := new.supplier_id; source_total := new.total_cents; due := greatest(day,new.expected_date);
    direction := 'payable'; category_key := 'purchases'; label := 'Compra ' || upper(left(new.id::text,8));
  end if;
  perform pg_advisory_xact_lock(17460248);
  if new.status in ('confirmado','ordered') then
    if source_total > 0 then
      if source_total > 1000000000000 then raise exception 'Valor excede o limite por obrigação financeira.'; end if;
      perform finance_private.open_day(to_jsonb(day));
      insert into public.finance_obligations(direction,category_id,description,amount_cents,booked_date,due_date,order_id,customer_id,purchase_id,supplier_id,actor)
      values(direction,(select id from public.finance_categories where system_key=category_key),label,source_total,day,due,oid,cid,
        case when oid is null then new.id end,sid,auth.uid()) on conflict do nothing;
    end if;
    if oid is not null then perform finance_private.snapshot_costs(oid,source_total); end if;
  else
    select b.id,b.net_cents into obl,net from finance_private.balances(day) b where not b.cancelled
      and (b.order_id=oid or (oid is null and b.purchase_id=new.id));
    if obl is not null then
      perform finance_private.open_day(to_jsonb(day));
      target := 0;
      if oid is null then
        select least(net,coalesce(sum(received_cents),0)) into target from public.purchase_items where purchase_id=new.id;
      end if;
      if oid is not null or target <> net then
        insert into public.finance_adjustments(obligation_id,book_date,kind,delta_cents,reason,actor)
        values(obl,day,case when target=0 then 'cancel' else 'purchase_balance' end,target-net,
          case when oid is null then 'Cancelamento do saldo da compra' else 'Cancelamento da encomenda' end,auth.uid());
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger finance_order_transition after update of status on public.orders
  for each row execute function finance_private.auto_obligations();
create trigger finance_purchase_transition after update of status on public.purchases
  for each row execute function finance_private.auto_obligations();

create function finance_private.obligation(ordering uuid, d date) returns record
language plpgsql stable set search_path = '' as $$
declare balance record;
begin
  select * into strict balance from finance_private.balances(d) b where b.id = ordering;
  if exists (select 1 from public.finance_adjustments where obligation_id = ordering and book_date > d)
    or exists (select 1 from public.finance_transactions where obligation_id = ordering and book_date > d) then
    raise exception 'Use uma data igual ou posterior ao último lançamento desta conta.';
  end if;
  return balance;
end $$;

create function finance_private.record_cash(command text,p jsonb) returns bigint language plpgsql set search_path = '' as $$
declare
  d date := finance_private.open_day(p->'date'); amount bigint; delta bigint; cid uuid; oid uuid;
  method text := inventory_private.inventory_text(p->'method',20);
  ref text := inventory_private.inventory_text(p->'reference',120); note text := inventory_private.inventory_text(p->'note',300);
  balance record; parent public.finance_transactions; result bigint; reimbursed bigint; cash_sign integer;
begin
  if note is null then raise exception 'Informe o motivo ou descrição do lançamento.'; end if;
  if command <> 'opening' and command <> 'reversal' and (method is null or method not in ('pix','dinheiro','credito','debito','transferencia','outro')) then
    raise exception 'Informe uma forma de pagamento válida.';
  end if;
  if command <> 'reversal' then
    amount := inventory_private.inventory_cents(p->'amountCents',1000000000000);
    if amount = 0 and command <> 'opening' then raise exception 'O valor precisa ser maior que zero.'; end if;
  end if;
  case command
    when 'opening' then
      if p->>'direction' not in ('receivable','payable') or p->>'direction' is null then raise exception 'Informe o sinal do saldo.'; end if;
      if exists (select 1 from public.finance_transactions where kind='opening') or
        exists (select 1 from public.finance_transactions where book_date < d) then
        raise exception 'O saldo inicial deve ser único e anteceder os movimentos de caixa.';
      end if;
      delta := amount * case when p->>'direction'='payable' then -1 else 1 end;
      method := null;
    when 'manual' then
      cid := finance_private.category((p->>'categoryId')::uuid,p->>'direction');
      delta := amount * case when p->>'direction'='receivable' then 1 else -1 end;
    when 'payment' then
      oid := (p->>'obligationId')::uuid;
      select * into balance from finance_private.obligation(oid,d) as b(id uuid,direction text,category_id uuid,description text,
        amount_cents bigint,booked_date date,due_date date,order_id uuid,purchase_id uuid,supplier_id uuid,net_cents bigint,paid_cents bigint,
        outstanding_cents bigint,credit_cents bigint,cancelled boolean,status text);
      if balance.cancelled or amount > balance.outstanding_cents then raise exception 'Pagamento excede o saldo em aberto.'; end if;
      cid := balance.category_id;
      delta := amount * case when balance.direction='receivable' then 1 else -1 end;
    when 'refund','reversal' then
      select * into strict parent from public.finance_transactions where id = inventory_private.inventory_cents(p->'transactionId',999999999999999);
      if d < parent.book_date or exists(select 1 from public.finance_transactions where parent_id=parent.id and kind='reversal') then
        raise exception 'Movimento já estornado ou data anterior ao lançamento.';
      end if;
      oid := parent.obligation_id;
      cid := parent.category_id;
      if oid is not null then perform finance_private.obligation(oid,d); end if;
      if parent.kind='payment' then
        select coalesce(sum(abs(r.signed_cents)),0) into reimbursed from public.finance_transactions r
        where r.parent_id=parent.id and r.kind='refund' and not exists (
          select 1 from public.finance_transactions v where v.parent_id=r.id and v.kind='reversal');
      end if;
      if command='refund' then
        if parent.kind <> 'payment' or amount > abs(parent.signed_cents)-reimbursed then raise exception 'Reembolso excede o pagamento elegível.'; end if;
        delta := -sign(parent.signed_cents) * amount;
      else
        if parent.kind not in ('payment','refund','manual') or coalesce(reimbursed,0) > 0 then
          raise exception 'Movimento indisponível para estorno. Reverta reembolsos relacionados antes de estornar o pagamento.';
        end if;
        delta := -parent.signed_cents;
        method := parent.method;
      end if;
  end case;
  if command <> 'opening' and exists (select 1 from public.finance_transactions where kind='opening' and book_date > d) then
    raise exception 'O movimento não pode anteceder o saldo inicial.';
  end if;
  insert into public.finance_transactions(obligation_id,category_id,book_date,kind,signed_cents,method,reference,note,parent_id,actor)
  values(oid,cid,d,command,delta,method,ref,note,parent.id,auth.uid()) returning id into result;
  return result;
end $$;

create function finance_private.adjust(p jsonb, action text) returns uuid language plpgsql set search_path = '' as $$
declare
  oid uuid := (p->>'obligationId')::uuid; d date := finance_private.open_day(p->'date'); balance record;
  note text := inventory_private.inventory_text(p->'note',300); delta bigint; new_due date;
begin
  if note is null then raise exception 'Informe o motivo da alteração.'; end if;
  select * into balance from finance_private.obligation(oid,d) as b(id uuid,direction text,category_id uuid,description text,
    amount_cents bigint,booked_date date,due_date date,order_id uuid,purchase_id uuid,supplier_id uuid,net_cents bigint,paid_cents bigint,
    outstanding_cents bigint,credit_cents bigint,cancelled boolean,status text);
  if balance.cancelled then raise exception 'Conta cancelada.'; end if;
  if action='cancel' then
    if balance.order_id is not null or balance.purchase_id is not null then raise exception 'Cancele pelo fluxo da encomenda ou compra.'; end if;
    delta := -balance.net_cents;
  elsif action='due' then
    new_due := inventory_private.inventory_day(p->'due');
    if new_due is null or new_due<d or balance.outstanding_cents=0 then raise exception 'Vencimento ou saldo inválido.'; end if;
    delta := 0;
  else
    delta := inventory_private.inventory_cents(p->'amountCents',1000000000000);
    if action='discount' or p->>'sign'='decrease' then delta := -delta; end if;
    if delta=0 or balance.net_cents+delta not between 0 and 1000000000000 then raise exception 'Ajuste excede o valor da conta.'; end if;
  end if;
  insert into public.finance_adjustments(obligation_id,book_date,kind,delta_cents,reason,actor,new_due_date)
  values(oid,d,action,delta,note,auth.uid(),new_due);
  return oid;
end $$;

create function finance_private.expense(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare
  label text := inventory_private.inventory_text(p->'description',180);
  d date := finance_private.open_day(p->'date'); due date := inventory_private.inventory_day(p->'due');
  n integer := inventory_private.inventory_cents(p->'installments',36);
  total bigint := inventory_private.inventory_cents(p->'amountCents',1000000000000);
  category uuid := finance_private.category((p->>'categoryId')::uuid,'payable');
  supplier uuid := (p->>'supplierId')::uuid; bundle uuid := gen_random_uuid();
begin
  if label is null or due is null or due < d or n < 1 or total < n then raise exception 'Dados de despesa ou parcelas inválidos.'; end if;
  insert into public.finance_obligations(direction,category_id,description,amount_cents,booked_date,due_date,supplier_id,installment_group,installment_index,actor)
  select 'payable',category,case when n>1 then left(label,165) || ' (' || i || '/' || n || ')' else label end,
    total/n + case when i <= total % n then 1 else 0 end,d,(due + (i-1)*interval '1 month')::date,supplier,bundle,i,auth.uid()
  from generate_series(1,n) i;
  return bundle;
end $$;

create function finance_private.adopt_order(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare
  o public.orders; journal date := finance_private.open_day(p->'date');
  due date := inventory_private.inventory_day(p->'due'); ident uuid;
begin
  select * into strict o from public.orders where id=(p->>'orderId')::uuid;
  if o.status not in ('confirmado','em_producao','pronto','entregue') or coalesce(o.quoted_total_cents,0)<=0
    or due is null or due<journal then raise exception 'Encomenda ou vencimento indisponível para lançamento.'; end if;
  insert into public.finance_obligations(direction,category_id,description,amount_cents,booked_date,due_date,order_id,customer_id,actor)
  values('receivable',(select id from public.finance_categories where system_key='orders'),
    'Encomenda anterior ' || o.public_code,o.quoted_total_cents,journal,due,o.id,o.customer_id,auth.uid())
  on conflict (order_id) do nothing returning id into ident;
  if not found then raise exception 'A encomenda já tem conta a receber.'; end if;
  return ident;
end $$;

create function finance_private.recurrence(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare
  ident uuid := coalesce((p->>'id')::uuid,gen_random_uuid());
  active boolean := (p->'active')::boolean;
begin
  insert into public.finance_recurring(id,description,category_id,supplier_id,amount_cents,start_month,due_day,active,actor)
  values(ident,inventory_private.inventory_text(p->'description',180),finance_private.category((p->>'categoryId')::uuid,'payable'),
    (p->>'supplierId')::uuid,inventory_private.inventory_cents(p->'amountCents',1000000000000),
    inventory_private.inventory_day(p->'month'),inventory_private.inventory_cents(p->'dueDay',31),active,auth.uid())
  on conflict(id) do update set description=excluded.description,category_id=excluded.category_id,supplier_id=excluded.supplier_id,
    amount_cents=excluded.amount_cents,start_month=excluded.start_month,due_day=excluded.due_day,active=excluded.active;
  return ident;
end $$;
create function finance_private.generate_recurring(p jsonb) returns uuid language plpgsql set search_path = '' as $$
declare
  r public.finance_recurring; month date := inventory_private.inventory_day(p->'month');
  d date := finance_private.open_day(to_jsonb(inventory_private.inventory_today())); created_id uuid;
begin
  select * into strict r from public.finance_recurring where id=(p->>'id')::uuid and active;
  if month is null or extract(day from month)<>1 or month<r.start_month or month>(d+interval '1 year') then
    raise exception 'Competência inválida para esta recorrência.';
  end if;
  perform finance_private.category(r.category_id,'payable');
  insert into public.finance_obligations(direction,category_id,description,amount_cents,booked_date,due_date,supplier_id,recurring_id,recurring_month,actor)
  values('payable',r.category_id,r.description,r.amount_cents,d,
    greatest(d,least(month+r.due_day-1,(month+interval '1 month - 1 day')::date)),r.supplier_id,r.id,month,auth.uid())
  on conflict(recurring_id,recurring_month) do nothing returning finance_obligations.id into created_id;
  if created_id is null then select o.id into created_id from public.finance_obligations o where o.recurring_id=r.id and o.recurring_month=month; end if;
  return created_id;
end $$;

create function finance_private.report(from_day date,to_day date) returns jsonb
language sql stable set search_path = '' as $$
  with config as (select timezone from public.order_settings),
  cash as (select * from public.finance_transactions where book_date <= to_day),
  obligations as (select * from finance_private.balances(least(to_day,inventory_private.inventory_today()))),
  closing_cash as (
    select coalesce(sum(signed_cents) filter(where kind='opening' or book_date<from_day),0) as opening_balance,
      bool_or(kind='opening') as has_opening,
      coalesce(sum(signed_cents) filter(where kind<>'opening' and book_date>=from_day and signed_cents>0),0) as inflows,
      coalesce(-sum(signed_cents) filter(where kind<>'opening' and book_date>=from_day and signed_cents<0),0) as outflows,
      coalesce(sum(signed_cents),0) as ending_balance,
      coalesce(sum(signed_cents) filter(where book_date>=from_day and kind<>'opening' and category_id in (
        select id from public.finance_categories where direction='receivable'
      )),0) as net_income,
      coalesce(-sum(signed_cents) filter(where book_date>=from_day and kind<>'opening' and category_id in (
        select id from public.finance_categories where direction='payable'
      )),0) as net_expenses
    from cash
  ),
  series as (
    select d::date as day,
      coalesce(sum(t.signed_cents) filter(where t.signed_cents>0),0) as inflows,
      coalesce(-sum(t.signed_cents) filter(where t.signed_cents<0),0) as outflows,
      (select coalesce(sum(outstanding_cents),0) from obligations where due_date=d::date and direction='receivable' and not cancelled) as projected_in,
      (select coalesce(sum(outstanding_cents),0) from obligations where due_date=d::date and direction='payable' and not cancelled) as projected_out
    from generate_series(from_day::timestamp,to_day::timestamp,interval '1 day') d
    left join cash t on t.book_date=d::date and t.kind<>'opening'
    group by d
  ),
  monthly as (
    select date_trunc('month',day)::date as month,sum(inflows) as inflows,sum(outflows) as outflows,
      sum(projected_in) as projected_in,sum(projected_out) as projected_out
    from series group by date_trunc('month',day)
  ),
  expenses as (
    select c.name, -sum(t.signed_cents) as net_cents
      from cash t join public.finance_categories c on c.id=t.category_id and c.direction='payable'
      where t.book_date>=from_day group by c.id,c.name
  ),
  profit as (
    select o.public_code, c.order_id, c.recipe_snapshots, c.quote_cents, b.net_cents as net_revenue_cents,
      c.quote_cents-coalesce(b.net_cents,0) as net_reductions_cents, c.ingredients_cents, c.packaging_cents,
      c.labor_cents,c.overhead_cents,c.fees_cents, c.missing_items,
      case when b.cancelled then null
        else coalesce(b.net_cents,0)-c.ingredients_cents-c.packaging_cents-c.labor_cents-c.fees_cents end as contribution_cents,
      case when b.cancelled then null
        else coalesce(b.net_cents,0)-c.ingredients_cents-c.packaging_cents-c.labor_cents end as gross_estimate_cents,
      case when b.cancelled then null
        else coalesce(b.net_cents,0)-c.ingredients_cents-c.packaging_cents-c.labor_cents-c.overhead_cents-c.fees_cents end as operating_estimate_cents,
      (select -sum(cost_delta_cents) from public.inventory_movements m where reference_type='order' and reference_id=o.id and kind='consume'
        and (m.created_at at time zone config.timezone)::date <= to_day) as actual_ingredient_cents
    from public.finance_order_costs c join public.orders o on o.id=c.order_id left join obligations b on b.order_id=c.order_id
    cross join config where (c.created_at at time zone config.timezone)::date between from_day and to_day
  )
  select jsonb_build_object(
    'cash', (select to_jsonb(closing_cash) from closing_cash),
    'transactions',coalesce((select jsonb_agg(to_jsonb(c) order by book_date desc,id desc) from cash c where book_date>=from_day),'[]'),
    'obligations',coalesce((select jsonb_agg(to_jsonb(o) order by due_date,id) from obligations o),'[]'),
    'totals',(select jsonb_build_object('receivable',coalesce(sum(outstanding_cents) filter(where direction='receivable' and not cancelled),0),
      'payable',coalesce(sum(outstanding_cents) filter(where direction='payable' and not cancelled),0),
      'overdue',coalesce(sum(outstanding_cents) filter(where status='overdue'),0)) from obligations),
    'daily',coalesce((select jsonb_agg(to_jsonb(s) order by day) from series s),'[]'),
    'monthly',coalesce((select jsonb_agg(to_jsonb(m) order by month) from monthly m),'[]'),
    'expenses',coalesce((select jsonb_agg(to_jsonb(e) order by name) from expenses e),'[]'),
    'profit',coalesce((select jsonb_agg(to_jsonb(p) order by public_code) from profit p),'[]')
  )
$$;

create function finance_private.close_period(p jsonb, action text) returns date language plpgsql set search_path = '' as $$
declare
  period date := inventory_private.inventory_day(p->'month'); today date := inventory_private.inventory_today();
  until_day date := (period + interval '1 month - 1 day')::date;
  note text := inventory_private.inventory_text(p->'note',1000); summary jsonb; report jsonb; expected bigint; count_cents bigint;
begin
  if period is null or extract(day from period)<>1 or until_day>=today or note is null then
    raise exception 'Informe um mês encerrado e o motivo da operação.';
  end if;
  if action='reopen' then
    if period is distinct from finance_private.last_closed() then raise exception 'Só o último período fechado pode ser reaberto.'; end if;
  else
    if period <= finance_private.last_closed() then raise exception 'Feche períodos em ordem cronológica.'; end if;
    report := finance_private.report(period,until_day);
    if (report->'cash'->>'has_opening')::boolean is distinct from true then raise exception 'Registre o saldo inicial antes de fechar.'; end if;
    expected := (report->'cash'->>'ending_balance')::bigint;
    count_cents := inventory_private.inventory_cents(p->'reconciledCents',1000000000000)
      * case when p->>'direction'='payable' then -1 else 1 end;
    if expected<>count_cents then raise exception 'O saldo conciliado difere do saldo registrado. Corrija os lançamentos antes de fechar.'; end if;
    summary := jsonb_build_object('cash',report->'cash','balances',report->'totals','reconciledCents',count_cents,
      'unpaid',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'direction',b.direction,'outstanding_cents',b.outstanding_cents,'due_date',b.due_date)),'[]')
        from finance_private.balances(until_day) b where not b.cancelled and b.outstanding_cents>0));
  end if;
  insert into public.finance_period_events(month,kind,note,snapshot,actor) values(period,action,note,summary,auth.uid());
  return period;
end $$;

create function public.admin_finance(command text,payload jsonb,request_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  previous finance_private.requests; digest bytea; result jsonb; ident uuid; tx bigint; month date;
  label text; direction text; is_active boolean;
begin
  perform public.assert_admin();
  if request_id is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>10000 then
    raise exception 'Operação financeira inválida.';
  end if;
  perform pg_advisory_xact_lock(17460248);
  digest := extensions.digest(payload::text,'sha256');
  select * into previous from finance_private.requests where key=request_id;
  if found then
    if previous.command is distinct from command or previous.digest is distinct from digest then
      raise exception 'Chave de operação já usada com outros dados.';
    end if;
    return previous.result;
  end if;
  case command
    when 'opening','payment','refund','manual','reversal' then tx := finance_private.record_cash(command,payload);
    when 'discount','adjustment','cancel','due' then ident := finance_private.adjust(payload,command);
    when 'expense' then ident := finance_private.expense(payload);
    when 'adopt_order' then ident := finance_private.adopt_order(payload);
    when 'recurring' then ident := finance_private.recurrence(payload);
    when 'generate' then ident := finance_private.generate_recurring(payload);
    when 'close','reopen' then month := finance_private.close_period(payload,command);
    when 'category' then
      ident := coalesce((payload->>'id')::uuid,gen_random_uuid());
      label := inventory_private.inventory_text(payload->'name',80);
      direction := payload->>'direction'; is_active := (payload->'active')::boolean;
      if not is_active and exists(select 1 from public.finance_categories c where c.id=ident and c.system_key is not null) then
        raise exception 'Categorias usadas pela integração não podem ser desativadas.';
      end if;
      insert into public.finance_categories(id,name,direction,active) values(ident,label,direction,is_active)
      on conflict(id) do update set name=excluded.name,active=excluded.active where finance_categories.direction=excluded.direction;
      if not found then raise exception 'A direção de uma categoria existente é fixa.'; end if;
    else raise exception 'Operação financeira desconhecida.';
  end case;
  result := jsonb_strip_nulls(jsonb_build_object('id',ident,'transactionId',tx,'month',month));
  insert into finance_private.requests values(request_id,command,digest,result);
  return result;
end $$;

create function public.admin_finance_overview(from_day date,to_day date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := inventory_private.inventory_today();
begin
  perform public.assert_admin();
  if from_day is null and to_day is null then
    from_day := date_trunc('month',today)::date;
    to_day := (from_day + interval '1 month - 1 day')::date;
  end if;
  if from_day is null or to_day is null or to_day<from_day or to_day-from_day>366
    or to_day>today+366 then raise exception 'Escolha um intervalo válido de até 367 dias.'; end if;
  return finance_private.report(from_day,to_day) || jsonb_build_object('today',today,'from',from_day,'to',to_day,
    'categories',(select jsonb_agg(to_jsonb(c) order by name) from public.finance_categories c),
    'recurring',coalesce((select jsonb_agg(to_jsonb(r) order by description) from public.finance_recurring r),'[]'),
    'periods',coalesce((select jsonb_agg(to_jsonb(e) order by id desc) from public.finance_period_events e),'[]'),
    'lastClosed',finance_private.last_closed());
end $$;
revoke execute on all functions in schema finance_private from public,anon,authenticated;
revoke execute on function public.admin_finance(text,jsonb,uuid),public.admin_finance_overview(date,date) from public,anon;
grant execute on function public.admin_finance(text,jsonb,uuid),public.admin_finance_overview(date,date) to authenticated;

create table public.inventory_order_exceptions (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders on delete restrict,
  requested_status text not null check (requested_status in ('confirmado','em_producao')),
  detail text not null,
  actor uuid not null references auth.users,
  created_at timestamptz not null default now()
);
alter table public.inventory_order_exceptions enable row level security;
revoke all on public.inventory_order_exceptions from public,anon,authenticated;
grant select on public.inventory_order_exceptions to authenticated;
create policy admin_read on public.inventory_order_exceptions for select to authenticated using ((select public.is_admin()));
create trigger append_only before update or delete on public.inventory_order_exceptions
  for each row execute function public.forbid_change();

create function public.admin_transition_order(oid uuid,next_status text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare detail text; stack text;
begin
  perform public.assert_admin();
  begin
    perform public.admin_set_order_status(oid,next_status);
  exception when raise_exception then
    get stacked diagnostics detail = message_text, stack = pg_exception_context;
    if next_status not in ('confirmado','em_producao') or
      (stack not like '%inventory_private.allocate_order(%' and stack not like '%inventory_private.snapshot_order(%') then raise; end if;
    insert into public.inventory_order_exceptions(order_id,requested_status,detail,actor)
    values(oid,next_status,detail,auth.uid());
    return jsonb_build_object('error',detail);
  end;
  return '{}'::jsonb;
end $$;
revoke execute on function public.admin_transition_order(uuid,text) from public,anon;
grant execute on function public.admin_transition_order(uuid,text) to authenticated;
