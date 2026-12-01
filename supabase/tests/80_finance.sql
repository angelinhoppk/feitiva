\set ON_ERROR_STOP on
begin;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000a8','financeiro@example.test');
insert into public.admin_users(user_id) values ('00000000-0000-0000-0000-0000000000a8');
set local role anon;
do $$ begin
  begin perform public.admin_finance_overview(current_date,current_date); raise exception 'anon acessou financeiro';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','',true);
do $$ begin
  if exists (select 1 from public.finance_categories) then raise exception 'RLS expôs categorias'; end if;
  begin perform public.admin_finance('opening','{}',gen_random_uuid()); raise exception 'usuário comum escreveu no financeiro';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000a8',true);
do $$
declare
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  month_start date := date_trunc('month',today)::date;
  previous_month date := (month_start - interval '1 month')::date;
  order_day date := today+20; product uuid; oid uuid; account uuid; tx bigint; category uuid;
  ingredient uuid; supplier uuid; purchase uuid; line uuid; recur uuid;
  estimate bigint; initial_payable bigint; before_cash jsonb; p jsonb; report jsonb; reply jsonb; key uuid; blocked uuid;
begin
  begin
    insert into public.finance_categories(name,direction) values ('Direto','payable');
    raise exception 'escrita direta permitida';
  exception when insufficient_privilege then null; end;
  perform public.admin_finance('opening',jsonb_build_object('date',previous_month,'amountCents',10000,'direction','receivable','note','Abertura de teste'),gen_random_uuid());
  select id into category from public.finance_categories where name='Contas e serviços';
  initial_payable := (public.admin_finance_overview(previous_month,today)->'totals'->>'payable')::bigint;
  perform public.admin_finance('expense',jsonb_build_object('date',previous_month,'due',previous_month,'description','Despesa parcelada','categoryId',category,
    'amountCents',1001,'installments',2),gen_random_uuid());
  if (select sum(amount_cents) from public.finance_obligations where description like 'Despesa parcelada%') <> 1001 then raise exception 'parcelamento perdeu centavos'; end if;
  report := public.admin_finance_overview(previous_month,today);
  if (report->'cash'->>'ending_balance')::bigint<>10000 or (report->'totals'->>'payable')::bigint<>initial_payable+1001 then
    raise exception 'despesas pendentes afetaram o caixa real';
  end if;
  perform public.admin_finance('close',jsonb_build_object('month',previous_month,'note','Fechamento fictício','reconciledCents',10000,'direction','receivable'),gen_random_uuid());
  begin
    perform public.admin_finance('manual',jsonb_build_object('date',previous_month,'amountCents',100,'direction','payable',
      'categoryId',category,'note','Teste','method','pix'),gen_random_uuid());
    raise exception 'período fechado permitiu alteração' using errcode='XX000';
  exception when raise_exception then
    if sqlerrm not like '%período fechado%' then raise; end if;
  end;
  perform public.admin_finance('reopen',jsonb_build_object('month',previous_month,'note','Reabertura auditada'),gen_random_uuid());
  recur := (public.admin_finance('recurring',jsonb_build_object('description','Conta mensal','categoryId',category,'amountCents',200,
    'month',month_start,'dueDay',20,'active',true),gen_random_uuid())->>'id')::uuid;
  p := jsonb_build_object('id',recur,'month',month_start);
  if public.admin_finance('generate',p,gen_random_uuid()) <> public.admin_finance('generate',p,gen_random_uuid()) then
    raise exception 'recorrência gerada duas vezes';
  end if;

  while extract(isodow from order_day)=1 loop order_day := order_day+1; end loop;
  select id into product from public.products where slug='framboesa-real';
  p := jsonb_build_object('idempotencyKey',gen_random_uuid(),'name','Cliente fictício','phone','11955550101','date',order_day,
    'fulfillment','retirada','quotedTotalCents',20000,'items',jsonb_build_array(jsonb_build_object('productId',product,'qty',1)));
  reply := public.admin_create_order(p);
  select id into oid from public.orders where public_code=reply->>'code';
  if exists(select 1 from public.finance_obligations where order_id=oid) then raise exception 'orçamento gerou conta prematura'; end if;
  perform public.admin_set_order_status(oid,'confirmado');
  select id into strict account from public.finance_obligations where order_id=oid;
  select ingredients_cents into strict estimate from public.finance_order_costs where order_id=oid;
  update public.ingredients set purchase_cost_cents=purchase_cost_cents+1000;
  if estimate is null or estimate is distinct from (select ingredients_cents from public.finance_order_costs where order_id=oid) then
    raise exception 'custo histórico mudou';
  end if;
  p := jsonb_build_object('obligationId',account,'date',today,'amountCents',8000,'method','pix','note','Depósito');
  key := gen_random_uuid();
  reply := public.admin_finance('payment',p,key);
  if public.admin_finance('payment',p,key) <> reply then raise exception 'pagamento não idempotente'; end if;
  tx := (reply->>'transactionId')::bigint;
  p := jsonb_build_object('transactionId',tx,'date',today,'amountCents',2000,'method','pix','note','Reembolso parcial');
  perform public.admin_finance('refund',p,gen_random_uuid());
  begin
    perform public.admin_finance('refund',p || '{"amountCents":7000}',gen_random_uuid());
    raise exception 'reembolso excedente aceito' using errcode='XX000';
  exception when raise_exception then
    if sqlerrm not like 'Reembolso excede%' then raise; end if;
  end;
  p := jsonb_build_object('obligationId',account,'date',today,'amountCents',14000,'method','dinheiro','note','Liquidação');
  perform public.admin_finance('payment',p,gen_random_uuid());
  report := public.admin_finance_overview(month_start,today);
  if not exists(select 1 from jsonb_array_elements(report->'obligations') o
    where o->>'id'=account::text and o->>'status'='settled') or (report->'cash'->>'ending_balance')::bigint<>30000 then
    raise exception 'liquidação ou caixa realizado incorreto';
  end if;
  perform public.admin_set_order_status(oid,'cancelado');
  report := public.admin_finance_overview(month_start,today);
  if not exists(select 1 from jsonb_array_elements(report->'obligations') o
    where o->>'id'=account::text and o->>'status'='cancelled' and (o->>'credit_cents')::bigint=20000)
    or (report->'cash'->>'ending_balance')::bigint<>30000 then raise exception 'cancelamento indevido do caixa'; end if;
  before_cash := report->'cash';
  select id into ingredient from public.ingredients where name='Farinha de trigo';
  supplier := (public.admin_inventory('supplier',jsonb_build_object('name','Fornecedor financeiro','active',true,'leadDays',0),gen_random_uuid())->>'id')::uuid;
  p := jsonb_build_object('supplierId',supplier,'date',today,'freightCents',0,'expensesCents',0,'discountCents',0,
    'items',jsonb_build_array(jsonb_build_object('ingredientId',ingredient,'quantity',2,'unit','kg','unitCents',1000)));
  purchase := (public.admin_inventory('purchase',p,gen_random_uuid())->>'id')::uuid;
  p := jsonb_build_object('id',purchase); key := gen_random_uuid();
  perform public.admin_inventory('order_purchase',p,key);
  perform public.admin_inventory('order_purchase',p,key);
  if (select count(*) from public.finance_obligations where purchase_id=purchase) <> 1 then raise exception 'compra duplicou dívida'; end if;
  select id into line from public.purchase_items where purchase_id=purchase;
  perform public.admin_inventory('receive',jsonb_build_object('id',purchase,'date',today,'items',
    jsonb_build_array(jsonb_build_object('itemId',line,'quantity',1,'unit','kg','batchCode','H'))),gen_random_uuid());
  perform public.admin_inventory('cancel_purchase',p,gen_random_uuid());
  report := public.admin_finance_overview(month_start,today);
  if report->'cash' <> before_cash or not exists(select 1 from jsonb_array_elements(report->'obligations') o
    where o->>'purchase_id'=purchase::text and (o->>'outstanding_cents')::bigint=1000) then
    raise exception 'saldo recebido da compra ou caixa incorreto';
  end if;
  perform public.admin_inventory('enable_orders','{}',gen_random_uuid());
  p := jsonb_build_object('idempotencyKey',gen_random_uuid(),'name','Cliente bloqueio','phone','11955550101','date',order_day,
    'fulfillment','retirada','quotedTotalCents',15000,'items',jsonb_build_array(jsonb_build_object('productId',product,'qty',1)));
  reply := public.admin_create_order(p);
  select id into blocked from public.orders where public_code=reply->>'code';
  reply := public.admin_transition_order(blocked,'confirmado');
  if coalesce(reply->>'error','') not like 'Estoque elegível insuficiente%' or
    not exists (select 1 from public.inventory_order_exceptions where order_id=blocked and actor=auth.uid()) or
    exists(select 1 from public.finance_obligations where order_id=blocked) then
    raise exception 'bloqueio de estoque não foi registrado ou gerou conta';
  end if;
  raise notice 'ok - obrigações, caixa, ajustes, reembolso, snapshots, recorrência, fechamento e permissões';
end $$;
rollback;
