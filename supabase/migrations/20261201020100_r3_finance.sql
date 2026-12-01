-- FEI-002-R3 · Pacote 2 (A-02, A-06, A-12 parcial, A-13): reembolsos devidos, sinal antes da confirmação,
-- novo orçamento com ajuste financeiro, conferência por forma de pagamento. Histórico financeiro intacto (só inclusões).

-- A-06: conta a receber da encomenda criada sob demanda (sinal) com o orçamento vigente
create function finance_private.order_obligation(oid uuid) returns uuid language plpgsql set search_path = '' as $$
declare o public.orders; day date := inventory_private.inventory_today(); ident uuid;
begin
  -- sem FOR UPDATE: o caminho da encomenda trava a linha antes do lock financeiro; aqui o lock financeiro já está tomado
  select * into strict o from public.orders where id = oid;
  if o.status = 'cancelado' or coalesce(o.quoted_total_cents,0) <= 0 then
    raise exception 'Registre o orçamento antes do sinal; encomendas canceladas não recebem pagamento.';
  end if;
  select id into ident from public.finance_obligations where order_id = oid;
  if ident is null then
    perform finance_private.open_day(to_jsonb(day));
    insert into public.finance_obligations(direction,category_id,description,amount_cents,booked_date,due_date,order_id,customer_id,actor)
    values('receivable',(select id from public.finance_categories where system_key='orders'),'Encomenda ' || o.public_code,
      o.quoted_total_cents,day,greatest(day,o.event_date),o.id,o.customer_id,auth.uid())
    returning id into ident;
  end if;
  return ident;
end $$;

-- A-06: mudança de orçamento com conta já aberta vira ajuste auditado (nunca edição)
create function finance_private.quote_changed() returns trigger language plpgsql security definer set search_path = '' as $$
declare b record; day date := inventory_private.inventory_today();
begin
  if new.quoted_total_cents is not distinct from old.quoted_total_cents or new.quoted_total_cents is null then return new; end if;
  perform pg_advisory_xact_lock(17460248);
  select x.id, x.net_cents, x.paid_cents into b from finance_private.balances(day) x where x.order_id = new.id and not x.cancelled;
  if b.id is not null and b.net_cents <> new.quoted_total_cents then
    perform finance_private.open_day(to_jsonb(day));
    insert into public.finance_adjustments(obligation_id,book_date,kind,delta_cents,reason,actor)
    values(b.id,day,'adjustment',new.quoted_total_cents - b.net_cents,'Novo orçamento da encomenda ' || new.public_code,auth.uid());
  end if;
  return new;
end $$;
create trigger finance_quote_change after update of quoted_total_cents on public.orders
  for each row execute function finance_private.quote_changed();

-- A-06: novo orçamento depois de confirmada (status não muda; ajuste financeiro automático)
create function public.admin_requote_order(oid uuid, total_cents integer, reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  perform public.assert_admin();
  if total_cents is null or total_cents < 0 or total_cents > 10000000 then raise exception 'valor do orçamento inválido' using errcode = '22023'; end if;
  if reason is null or char_length(btrim(reason)) not between 3 and 300 then raise exception 'Informe o motivo do novo orçamento.' using errcode = '22023'; end if;
  select * into o from public.orders where id = oid for update;
  if o.id is null then raise exception 'encomenda não encontrada' using errcode = 'P0002'; end if;
  if o.status not in ('confirmado','em_producao','pronto') then
    raise exception 'Use o orçamento normal antes da confirmação; encomendas entregues ou canceladas não mudam.' using errcode = '22023';
  end if;
  update public.orders set quoted_total_cents = total_cents, quoted_at = now(), updated_at = now() where id = oid;
  insert into public.order_events (order_id, from_status, to_status, note)
  values (oid, o.status, o.status, left('Novo orçamento: ' || btrim(reason), 300));
  return jsonb_build_object('previous', o.quoted_total_cents, 'current', total_cents);
end $$;
revoke all on function public.admin_requote_order(uuid, integer, text) from public, anon, authenticated;
grant execute on function public.admin_requote_order(uuid, integer, text) to authenticated;

create or replace function finance_private.report(from_day date,to_day date) returns jsonb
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
    -- A-12: lista só o que importa ao intervalo (aberto, com crédito, ou movimentado no período); totais usam tudo
    'obligations',coalesce((select jsonb_agg(to_jsonb(o) order by due_date,id) from obligations o
      where (o.status not in ('settled','cancelled') or o.credit_cents > 0 or o.booked_date between from_day and to_day or o.due_date between from_day and to_day)),'[]'),
    'totals',(select jsonb_build_object('receivable',coalesce(sum(outstanding_cents) filter(where direction='receivable' and not cancelled),0),
      'payable',coalesce(sum(outstanding_cents) filter(where direction='payable' and not cancelled),0),
      'overdue',coalesce(sum(outstanding_cents) filter(where status='overdue'),0),
      -- A-02: crédito do cliente (pago acima do devido, inclusive encomenda cancelada) é dívida da confeitaria
      'refunds_due',coalesce(sum(credit_cents) filter(where direction='receivable'),0),
      'supplier_credit',coalesce(sum(credit_cents) filter(where direction='payable'),0)) from obligations),
    'daily',coalesce((select jsonb_agg(to_jsonb(s) order by day) from series s),'[]'),
    'monthly',coalesce((select jsonb_agg(to_jsonb(m) order by month) from monthly m),'[]'),
    'expenses',coalesce((select jsonb_agg(to_jsonb(e) order by name) from expenses e),'[]'),
    'profit',coalesce((select jsonb_agg(to_jsonb(p) order by public_code) from profit p),'[]')
  )
$$;

create or replace function finance_private.close_period(p jsonb, action text) returns date language plpgsql set search_path = '' as $$
declare
  period date := inventory_private.inventory_day(p->'month'); today date := inventory_private.inventory_today();
  until_day date := (period + interval '1 month - 1 day')::date;
  note text := inventory_private.inventory_text(p->'note',1000); summary jsonb; report jsonb; expected bigint; count_cents bigint;
  refunds bigint; flows jsonb; counted jsonb := p->'methods'; m text; method_count integer;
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
    -- A-13: conferência por forma de pagamento (movimento líquido do mês)
    select coalesce(jsonb_object_agg(k, v),'{}'), count(*) into flows, method_count from (
      select coalesce(t.method,'sem_forma') k, sum(t.signed_cents) v from public.finance_transactions t
      where t.kind<>'opening' and t.book_date between period and until_day group by 1 having sum(t.signed_cents)<>0) f;
    if counted is null and method_count > 1 then
      raise exception 'Informe o valor conferido de cada forma de pagamento (methods) antes de fechar.';
    end if;
    if counted is not null then
      if jsonb_typeof(counted) <> 'object' then raise exception 'Conferência por forma de pagamento inválida.'; end if;
      for m in select key from jsonb_each(flows) union select key from jsonb_each(counted) loop
        if counted ? m and (jsonb_typeof(counted->m) <> 'number' or (counted->m)::text !~ '^-?\d{1,15}$') then
          raise exception 'Valor conferido inválido para %.', m;
        end if;
        if coalesce((flows->>m)::bigint,0) <> coalesce((counted->>m)::bigint,0) then
          raise exception 'Forma de pagamento % não confere com os lançamentos do mês.', m;
        end if;
      end loop;
    end if;
    -- A-02: reembolsos pendentes precisam ser reconhecidos explicitamente
    refunds := (report->'totals'->>'refunds_due')::bigint;
    if refunds > 0 and p->'acknowledgeRefunds' is distinct from 'true'::jsonb then
      raise exception 'Há % centavos de reembolso devido a clientes. Registre os reembolsos ou confirme ciência (acknowledgeRefunds).', refunds;
    end if;
    summary := jsonb_build_object('cash',report->'cash','balances',report->'totals','reconciledCents',count_cents,
      'methods',flows,'refundsDue',refunds,
      'refunds',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'order_id',b.order_id,'credit_cents',b.credit_cents)),'[]')
        from finance_private.balances(until_day) b where b.direction='receivable' and b.credit_cents>0),
      'unpaid',(select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'direction',b.direction,'outstanding_cents',b.outstanding_cents,'due_date',b.due_date)),'[]')
        from finance_private.balances(until_day) b where not b.cancelled and b.outstanding_cents>0));
  end if;
  insert into public.finance_period_events(month,kind,note,snapshot,actor) values(period,action,note,summary,auth.uid());
  return period;
end $$;

create or replace function public.admin_finance(command text,payload jsonb,request_id uuid) returns jsonb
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
    when 'deposit' then
      ident := finance_private.order_obligation((payload->>'orderId')::uuid);
      tx := finance_private.record_cash('payment',payload || jsonb_build_object('obligationId',ident));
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

revoke execute on all functions in schema finance_private from public,anon,authenticated;

-- Correção lateral: com 6 bytes o código podia sair com menos de 6 caracteres após remover símbolos ambíguos.
create or replace function public.make_public_code()
returns text language sql volatile set search_path = '' as $$
  select 'MR-' || substr(translate(upper(encode(extensions.gen_random_bytes(12), 'base64')), '+/=0O1I', ''), 1, 6)
$$;
