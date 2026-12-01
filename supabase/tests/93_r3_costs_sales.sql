-- FEI-002-R3 · A-04 / A-07 / A-05 (relatório): custo do estoque na precificação; vendas líquidas e cliente recorrente.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALHOU: %', m; end if; raise notice 'ok - %', m; end $$;
create function pg_temp.fails(q text, pat text, m text) returns void language plpgsql as $$
begin begin execute q; exception when others then
  if sqlerrm ~* pat then raise notice 'ok - %', m; return; end if; raise exception 'FALHOU: % (%)', m, sqlerrm; end;
  raise exception 'FALHOU: % (não deu erro)', m; end $$;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000d4','r3custo@example.test');
insert into public.admin_users values ('00000000-0000-0000-0000-0000000000d4');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d4',true);
select id as ing from public.ingredients where name = 'Farinha de trigo' \gset
select id as pid from public.products where slug = 'framboesa-real' \gset
select to_char((now() at time zone 'America/Sao_Paulo')::date,'YYYY-MM-DD') as today \gset
select public.admin_inventory('supplier', jsonb_build_object('name','Moinho R3','active',true,'leadDays',1,'ingredients',jsonb_build_array(:'ing')), gen_random_uuid()) ->> 'id' as sup \gset
select public.admin_inventory('purchase', jsonb_build_object('supplierId',:'sup','date',:'today','freightCents',0,'expensesCents',0,'discountCents',0,
  'items',jsonb_build_array(jsonb_build_object('ingredientId',:'ing','quantity',2,'unit','kg','unitCents',1000))), gen_random_uuid()) ->> 'id' as pur \gset
select public.admin_inventory('order_purchase', jsonb_build_object('id',:'pur'), gen_random_uuid());
select id as line from public.purchase_items where purchase_id = :'pur' \gset
select public.admin_inventory('receive', jsonb_build_object('id',:'pur','date',:'today','items',jsonb_build_array(
  jsonb_build_object('itemId',:'line','quantity',2,'unit','kg','batchCode','R3C','expires',(current_date + 60)::text))), gen_random_uuid());
select public.admin_inventory('intake', jsonb_build_object('ingredientId',:'ing','date',:'today','batchCode','R3A','reason','sobra contada','quantity',1000,'unit','g','totalCents',400), gen_random_uuid());

select s as sug from jsonb_array_elements(public.admin_ingredient_cost_suggestions()) s where s->>'ingredientId' = :'ing' \gset
select pg_temp.ok((:'sug'::jsonb->>'manualPerBase')::numeric = 0.598 and (:'sug'::jsonb->>'averagePerBase')::numeric = 0.8 and (:'sug'::jsonb->>'lastPerBase')::numeric = 1,
  'A-04: sugestão mostra cadastro (0,598), média ponderada do estoque (0,8) e última compra (1,0) por grama');
select (public.simulate_price(:'pid') -> 'result' ->> 'totalCost')::numeric as before_cost \gset
select public.save_price_simulation(:'pid') as sim \gset
select pg_temp.fails(format('select public.admin_apply_ingredient_cost(%L,%L,%L)', :'ing', 'average', ''), 'motivo', 'A-04: aplicar custo exige motivo');
select pg_temp.fails(format('select public.admin_apply_ingredient_cost(%L,%L,%L)', (select id from public.ingredients where name='Mirtilo'), 'average', 'sem estoque'), 'Sem custo', 'A-04: ingrediente sem estoque não recebe custo');
select public.admin_apply_ingredient_cost(:'ing', 'average', 'reajuste do moinho');
select pg_temp.ok((select purchase_cost_cents from public.ingredients where id = :'ing') = 4000, 'A-04: média do estoque aplicada ao cadastro (R$ 40,00 por 5 kg)');
select pg_temp.ok((public.simulate_price(:'pid') -> 'result' ->> 'totalCost')::numeric > :before_cost, 'A-04: precificação passa a refletir o custo real de compra');
select pg_temp.ok((select (cost_snapshot->'items'->0->>'costPerBase') is not null and price_cents > 0 from public.price_simulations where id = :'sim'), 'A-04: simulação anterior mantém seu snapshot de custo');
select public.admin_apply_ingredient_cost(:'ing', 'last', 'usar última nota');
select pg_temp.ok((select string_agg(source || ':' || old_cost_cents || '>' || new_cost_cents, ',' order by id) from public.ingredient_cost_changes where ingredient_id = :'ing') = 'average:2990>4000,last:4000>5000',
  'A-04: cada aplicação fica na trilha append-only com valor anterior');

-- A-07 + A-05: vendas líquidas e cliente recorrente após unificação
select min(day) as d from public.capacity_days where day >= current_date + 8 and capacity_units > 0 \gset
create function pg_temp.mk(nm text, phone text) returns uuid language plpgsql as $$ declare c text; begin
  c := public.admin_create_order(jsonb_build_object('idempotencyKey',gen_random_uuid(),'name',nm,'phone',phone,
    'date',(select min(day) from public.capacity_days where day >= current_date + 8 and capacity_units > 0),'fulfillment','retirada','quotedTotalCents',10000,
    'items',jsonb_build_array(jsonb_build_object('productId',(select id from public.products where slug='framboesa-real'),'qty',1)))) ->> 'code';
  return (select id from public.orders where public_code = c); end $$;
select pg_temp.mk('Ana Sales','11983330001') as s1 \gset
select pg_temp.mk('Ana S.','11983330002') as s2 \gset
select public.admin_transition_order(:'s1','confirmado'); select public.admin_transition_order(:'s2','confirmado');
select id as ob from public.finance_obligations where order_id = :'s1' \gset
select public.admin_finance('discount', jsonb_build_object('obligationId',:'ob','date',:'today','amountCents',1500,'note','desconto fidelidade'), gen_random_uuid());
select public.admin_sales_summary(current_date, current_date) as rep \gset
select pg_temp.ok((:'rep'::jsonb->>'total')::bigint - (:'rep'::jsonb->>'netTotal')::bigint = 1500 and :'rep'::jsonb->>'basis' = 'created_at',
  'A-07: relatório traz total orçado e total líquido (desconto de R$ 15,00) com base declarada');
select pg_temp.ok((:'rep'::jsonb->>'repeatCustomers')::int = 0, 'A-05: cadastros distintos ainda não contam como recorrentes');
select public.admin_merge_customers((select customer_id from public.orders where id=:'s1'), (select customer_id from public.orders where id=:'s2'), 'mesma cliente, dois telefones');
select pg_temp.ok((public.admin_sales_summary(current_date, current_date)->>'repeatCustomers')::int = 1, 'A-05: após unificação, a cliente conta como recorrente');
rollback;
