-- FEI-002-R3 · A-02 / A-06 / A-12 / A-13: reembolso devido, sinal, novo orçamento, conferência por forma de pagamento.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALHOU: %', m; end if; raise notice 'ok - %', m; end $$;
create function pg_temp.fails(q text, pat text, m text) returns void language plpgsql as $$
begin begin execute q; exception when others then
  if sqlerrm ~* pat then raise notice 'ok - %', m; return; end if; raise exception 'FALHOU: % (%)', m, sqlerrm; end;
  raise exception 'FALHOU: % (não deu erro)', m; end $$;
grant execute on all functions in schema pg_temp to authenticated;
delete from abuse_private.rate_buckets;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000f9','r3fin@example.test');
insert into public.admin_users values ('00000000-0000-0000-0000-0000000000f9');

-- histórico do mês anterior montado pelo dono do banco (apenas inclusões): encomenda paga e cancelada
do $$
declare pm date := (date_trunc('month',(now() at time zone 'America/Sao_Paulo')::date) - interval '1 month')::date;
  cust uuid; ord uuid; obl uuid; actor uuid := '00000000-0000-0000-0000-0000000000f9'; cat uuid;
begin
  select id into cat from public.finance_categories where system_key='orders';
  insert into public.customers(name,phone,is_demo) values ('Histórico R3','11955550000',true) returning id into cust;
  insert into public.orders(public_code,tracking_token_hash,customer_id,event_date,fulfillment,capacity_units,status,is_demo,created_at)
  values ('MR-HIST01','\x00',cust,pm+10,'retirada',1,'cancelado',true,pm) returning id into ord;
  insert into public.finance_transactions(category_id,book_date,kind,signed_cents,note,actor) values (null,pm,'opening',0,'abertura',actor);
  insert into public.finance_obligations(direction,category_id,description,amount_cents,booked_date,due_date,order_id,customer_id,actor)
  values ('receivable',cat,'Histórico',10000,pm+1,pm+10,ord,cust,actor) returning id into obl;
  insert into public.finance_transactions(obligation_id,category_id,book_date,kind,signed_cents,method,note,actor) values (obl,cat,pm+2,'payment',4000,'pix','sinal',actor);
  insert into public.finance_transactions(obligation_id,category_id,book_date,kind,signed_cents,method,note,actor) values (obl,cat,pm+3,'payment',1000,'dinheiro','resto',actor);
  insert into public.finance_adjustments(obligation_id,book_date,kind,delta_cents,reason,actor) values (obl,pm+5,'cancel',-10000,'Cancelamento da encomenda',actor);
  insert into public.finance_obligations(direction,category_id,description,amount_cents,booked_date,due_date,actor)
  values ('payable',(select id from public.finance_categories where name='Contas e serviços'),'Despesa quitada antiga',2000,pm+1,pm+2,actor) returning id into obl;
  insert into public.finance_transactions(obligation_id,category_id,book_date,kind,signed_cents,method,note,actor)
  values (obl,(select id from public.finance_categories where name='Contas e serviços'),pm+2,'payment',-2000,'transferencia','conta paga',actor);
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f9',true);
select (date_trunc('month',(now() at time zone 'America/Sao_Paulo')::date) - interval '1 month')::date as pm \gset
select to_char((now() at time zone 'America/Sao_Paulo')::date,'YYYY-MM-DD') as today \gset

-- A-02: crédito do cliente aparece nos totais
select pg_temp.ok((public.admin_finance_overview(:'pm'::date, (:'pm'::date + interval '1 month - 1 day')::date)->'totals'->>'refunds_due')::bigint = 5000,
  'A-02: encomenda paga e cancelada aparece como reembolso devido (R$ 50,00)');
-- A-13 + A-02: fechamento exige conferência por forma e ciência do reembolso
select pg_temp.fails(format('select public.admin_finance(%L,%L,gen_random_uuid())','close',
  jsonb_build_object('month',:'pm','note','fechar','reconciledCents',3000,'direction','receivable')), 'cada forma de pagamento', 'A-13: dois meios de pagamento no mês exigem conferência por forma');
select pg_temp.fails(format('select public.admin_finance(%L,%L,gen_random_uuid())','close',
  jsonb_build_object('month',:'pm','note','fechar','reconciledCents',3000,'direction','receivable','methods',jsonb_build_object('pix',5000))), 'não confere', 'A-13: total certo com formas trocadas é recusado');
select pg_temp.fails(format('select public.admin_finance(%L,%L,gen_random_uuid())','close',
  jsonb_build_object('month',:'pm','note','fechar','reconciledCents',3000,'direction','receivable','methods',jsonb_build_object('pix',4000,'dinheiro',1000,'transferencia',-2000))), 'reembolso devido', 'A-02: fechamento bloqueado sem ciência do reembolso pendente');
select public.admin_finance('close',jsonb_build_object('month',:'pm','note','fechar','reconciledCents',3000,'direction','receivable',
  'methods',jsonb_build_object('pix',4000,'dinheiro',1000,'transferencia',-2000),'acknowledgeRefunds',true),gen_random_uuid());
select pg_temp.ok((select (snapshot->>'refundsDue')::bigint = 5000 and snapshot->'methods'->>'pix' = '4000' and jsonb_array_length(snapshot->'refunds') = 1
  from public.finance_period_events where month = :'pm' and kind = 'close'), 'A-02/A-13: fechamento guarda reembolsos devidos e conferência por forma');

-- A-06: sinal antes da confirmação, confirmação sem duplicar conta, novo orçamento como ajuste
reset role;
select format('select public.request_order(%L::jsonb)', jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret','segredo_r3_financeiro_0001',
  'name','Cliente Sinal','phone','11955551111','date',(select min(day) from public.capacity_days where day >= current_date + 6 and capacity_units > 0),
  'fulfillment','retirada','items',jsonb_build_array(jsonb_build_object('slug','framboesa-real','qty',1)))) as q \gset
set local role anon;
select (:q) ->> 'code' as code \gset
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f9',true);
select id as oid from public.orders where public_code = :'code' \gset
select pg_temp.fails(format('select public.admin_finance(%L,%L,gen_random_uuid())','deposit',
  jsonb_build_object('orderId',:'oid','date',:'today','amountCents',3000,'method','pix','note','sinal')), 'orçamento antes do sinal', 'A-06: sinal exige orçamento');
select public.admin_quote_order(:'oid', 10000);
select gen_random_uuid() as k \gset
select public.admin_finance('deposit',jsonb_build_object('orderId',:'oid','date',:'today','amountCents',3000,'method','pix','note','sinal'),:'k');
select public.admin_finance('deposit',jsonb_build_object('orderId',:'oid','date',:'today','amountCents',3000,'method','pix','note','sinal'),:'k');
select pg_temp.ok((select count(*) from public.finance_transactions t join public.finance_obligations o on o.id=t.obligation_id where o.order_id=:'oid') = 1,
  'A-06: sinal antes da confirmação fica ligado à encomenda (repetição idempotente)');
select public.admin_quote_order(:'oid', 11000);
select pg_temp.ok((select net_cents from (select (b->>'net_cents')::bigint net_cents, b->>'order_id' o from jsonb_array_elements(public.admin_finance_overview(null,null)->'obligations') b) x where o = :'oid') = 11000,
  'A-06: refazer orçamento com sinal ajusta a conta (+R$ 10,00) sem editar o lançamento original');
select public.admin_transition_order(:'oid','confirmado');
select pg_temp.ok((select count(*) from public.finance_obligations where order_id=:'oid') = 1, 'A-06: confirmação reaproveita a conta do sinal (sem duplicar)');
select pg_temp.fails(format('select public.admin_requote_order(%L, 5000, %L)', :'oid', ''), 'motivo', 'A-06: novo orçamento exige motivo');
select public.admin_requote_order(:'oid', 2000, 'cliente reduziu o pedido');
select pg_temp.ok((public.admin_finance_overview(null,null)->'totals'->>'refunds_due')::bigint >= 1000, 'A-06/A-02: orçamento abaixo do já pago vira reembolso devido');
select pg_temp.ok((select count(*) from public.finance_adjustments a join public.finance_obligations o on o.id=a.obligation_id where o.order_id=:'oid' and a.kind='adjustment') = 2,
  'A-06: cada mudança de orçamento gera ajuste auditado');
select pg_temp.ok((select quoted_total_cents from public.orders where id=:'oid') = 2000 and exists (select 1 from public.order_events where order_id=:'oid' and note like 'Novo orçamento%'),
  'A-06: novo orçamento registrado na encomenda e no histórico');
select public.admin_transition_order(:'oid','cancelado');
select pg_temp.fails(format('select public.admin_finance(%L,%L,gen_random_uuid())','deposit',
  jsonb_build_object('orderId',:'oid','date',:'today','amountCents',100,'method','pix','note','x')), 'canceladas', 'A-06: encomenda cancelada não recebe sinal');
select pg_temp.ok((select (b->>'credit_cents')::bigint from jsonb_array_elements(public.admin_finance_overview(null,null)->'obligations') b where b->>'order_id' = :'oid') = 3000,
  'A-02: cancelamento após sinal mantém o crédito visível na lista');
-- A-12: lista do período omite contas liquidadas fora do intervalo
select pg_temp.ok(not exists (select 1 from jsonb_array_elements(public.admin_finance_overview(:'today'::date, :'today'::date)->'obligations') b
  where b->>'description' = 'Despesa quitada antiga')
  and exists (select 1 from jsonb_array_elements(public.admin_finance_overview(:'pm'::date, (:'pm'::date + interval '1 month - 1 day')::date)->'obligations') b
  where b->>'description' = 'Despesa quitada antiga'), 'A-12: conta liquidada fora do intervalo sai da lista, mas aparece no seu período');
select pg_temp.fails($$update public.finance_adjustments set delta_cents = 0$$, 'permission denied', 'histórico financeiro continua imutável');
rollback;
