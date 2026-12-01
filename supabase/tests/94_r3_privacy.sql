-- FEI-002-R3 · A-14: anonimização preserva vínculos financeiros e respeita pendências.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALHOU: %', m; end if; raise notice 'ok - %', m; end $$;
create function pg_temp.fails(q text, pat text, m text) returns void language plpgsql as $$
begin begin execute q; exception when others then
  if sqlerrm ~* pat then raise notice 'ok - %', m; return; end if; raise exception 'FALHOU: % (%)', m, sqlerrm; end;
  raise exception 'FALHOU: % (não deu erro)', m; end $$;
grant execute on all functions in schema pg_temp to anon;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000b5','r3priv@example.test');
insert into public.admin_users values ('00000000-0000-0000-0000-0000000000b5');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b5',true);
select to_char((now() at time zone 'America/Sao_Paulo')::date,'YYYY-MM-DD') as today \gset
select public.admin_create_order(jsonb_build_object('idempotencyKey',gen_random_uuid(),'name','Paula Privacidade','phone','11984440000','email','paula@example.test',
  'date',(select min(day) from public.capacity_days where day >= current_date + 8 and capacity_units > 0),'fulfillment','entrega','address','Rua Fictícia, 10',
  'notes','portão azul','quotedTotalCents',10000,'items',jsonb_build_array(jsonb_build_object('productId',(select id from public.products where slug='framboesa-real'),'qty',1,'customization','Feliz aniversário, Paula')))) ->> 'code' as code \gset
select id as oid, customer_id as cid from public.orders where public_code = :'code' \gset
select pg_temp.fails(format('select public.admin_anonymize_customer(%L,%L)', :'cid', 'pedido da titular'), 'em andamento', 'A-14: não anonimiza com encomenda em andamento');
select public.admin_transition_order(:'oid','confirmado');
select id as ob from public.finance_obligations where order_id = :'oid' \gset
select public.admin_finance('payment', jsonb_build_object('obligationId',:'ob','date',:'today','amountCents',10000,'method','pix','note','pago'), gen_random_uuid());
select public.admin_transition_order(:'oid','em_producao'); select public.admin_transition_order(:'oid','pronto'); select public.admin_transition_order(:'oid','entregue');
select pg_temp.fails(format('select public.admin_anonymize_customer(%L,%L)', :'cid', ''), 'motivo', 'A-14: exige motivo');
select public.admin_anonymize_customer(:'cid', 'pedido da titular (LGPD)');
select pg_temp.ok((select name = 'Cliente anonimizado' and phone = '0000000000' and email is null and anonymized_at is not null from public.customers where id = :'cid'), 'A-14: nome, telefone e e-mail substituídos');
select pg_temp.ok((select address = 'Endereço removido (anonimização)' and notes is null from public.orders where id = :'oid') and (select customization is null from public.order_items where order_id = :'oid'), 'A-14: endereço, observações e personalização removidos');
select pg_temp.ok((select count(*) from public.finance_obligations where order_id = :'oid' and customer_id = :'cid') = 1
  and (select sum(signed_cents) from public.finance_transactions t join public.finance_obligations o on o.id = t.obligation_id where o.order_id = :'oid') = 10000,
  'A-14: contas, pagamentos e vínculo com a encomenda preservados');
select pg_temp.ok((select reason ~ 'LGPD' and affected_orders = 1 from public.privacy_requests where customer_id = :'cid'), 'A-14: solicitação registrada sem dados pessoais');
select pg_temp.fails(format('select public.admin_anonymize_customer(%L,%L)', :'cid', 'de novo'), 'já anonimizado', 'A-14: não repete');
select pg_temp.ok(public.normalize_phone('0000000000') is null, 'A-14: telefone anonimizado nunca casa com pedidos novos');
select pg_temp.fails('select public.admin_privacy_candidates(3)', '6 a 120', 'A-14: prazo mínimo de retenção de 6 meses na busca');
set local role anon;
select pg_temp.fails(format('select public.admin_anonymize_customer(%L,%L)', :'cid', 'xxx'), 'permission denied', 'A-14: anônimo não executa');
rollback;
