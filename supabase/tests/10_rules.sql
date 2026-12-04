-- Testes de regras, RLS e calculadora (Postgres local). Falha = exceção.
\set ON_ERROR_STOP on
set client_min_messages = warning;

create or replace function pg_temp.as_role(r text, uid uuid default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false);
  execute format('set role %I', r);
end $$;
create or replace function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(cond, false) then raise exception 'FALHOU: %', msg; end if; raise notice 'ok - %', msg; end $$;
create or replace function pg_temp.fails(q text, pattern text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm ~* pattern then raise notice 'ok - %', msg; return; end if;
    raise exception 'FALHOU: % (erro inesperado: %)', msg, sqlerrm;
  end;
  raise exception 'FALHOU: % (não deu erro)', msg;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

-- usuários fictícios
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'admin@exemplo.test'), ('00000000-0000-0000-0000-0000000000b2', 'comum@exemplo.test');
insert into public.admin_users (user_id) values ('00000000-0000-0000-0000-0000000000a1');
set client_min_messages = notice;

-- ===== 1. anon: nenhuma tabela legível; só as funções do site =====
select pg_temp.as_role('anon');
select pg_temp.fails('select * from public.products', 'permission denied', 'anon não lê products');
select pg_temp.fails('select * from public.ingredients', 'permission denied', 'anon não lê ingredients');
select pg_temp.fails('select * from public.orders', 'permission denied', 'anon não lê orders');
select pg_temp.fails('select * from public.customers', 'permission denied', 'anon não lê customers');
select pg_temp.fails('insert into public.orders (public_code, customer_id, event_date, fulfillment, capacity_units) values (''x'', gen_random_uuid(), current_date, ''retirada'', 1)', 'permission denied', 'anon não insere encomenda direto');
select pg_temp.fails('select public.simulate_price(gen_random_uuid())', 'permission denied', 'anon não executa simulate_price');
select pg_temp.fails('select public.publish_price(gen_random_uuid(), 1)', 'permission denied', 'anon não executa publish_price');
select pg_temp.ok(jsonb_array_length(public.public_catalog()) = 6, 'catálogo público mostra só os 6 publicados');
select pg_temp.ok(public.public_catalog()::text !~ 'rascunho', 'rascunho não aparece no catálogo');
select pg_temp.ok(public.public_catalog()::text !~* 'cost|recipe|loss|margin', 'catálogo não expõe custos nem ficha técnica');
reset role;

-- ===== 2. autenticado sem ser admin =====
select pg_temp.as_role('authenticated', '00000000-0000-0000-0000-0000000000b2');
select pg_temp.ok((select count(*) from public.products) = 0, 'não-admin: RLS esconde products');
select pg_temp.ok((select count(*) from public.orders) = 0, 'não-admin: RLS esconde orders');
select pg_temp.fails('select public.simulate_price((select id from public.products limit 1))', 'acesso restrito|produto sem', 'não-admin não simula preço');
select pg_temp.fails('insert into public.admin_users values (''00000000-0000-0000-0000-0000000000b2'')', 'permission denied', 'não-admin não se promove a admin');
select pg_temp.fails('update public.products set published_price_cents = 1', 'permission denied', 'não-admin não altera preço');
reset role;
-- o update acima sem linhas visíveis não dá erro em RLS; confirmar que nada mudou:
select pg_temp.ok((select count(*) from public.products where published_price_cents = 1) = 0, 'preço intacto após tentativa de não-admin');

-- ===== 3. calculadora no servidor (mesmos testes obrigatórios) =====
select pg_temp.as_role('authenticated', '00000000-0000-0000-0000-0000000000a1');
select pg_temp.ok((public.calc_price('{"ingredientCost":100,"pctFees":0.05,"margin":0.25}')->>'price')::numeric = 142.86, 'calc_price: 100, 5%, 25% → 142,86');
select pg_temp.fails('select public.calc_price(''{"ingredientCost":100,"pctFees":0.3,"margin":0.7}'')', 'menos de 100', 'calc_price rejeita taxa+margem >= 100%');
select pg_temp.fails('select public.calc_price(''{"ingredientCost":-1}'')', 'negativ', 'calc_price rejeita negativo');
select pg_temp.ok(public.convert_qty(1, 'kg', 'g') = 1000, 'convert_qty: 1 kg = 1000 g');
select pg_temp.fails('select public.convert_qty(1, ''kg'', ''ml'')', 'não dá para converter', 'convert_qty recusa massa → volume');
select pg_temp.ok((public.calc_price('{"ingredientCost":40,"packagingCost":6,"laborHours":1.5,"laborHourCost":20,"overheadMonthly":1500,"unitsMonthly":100,"fixedFees":2,"pctFees":0.05,"margin":0.3}')->>'price')::numeric = 143.08, 'calc_price completo = 143,08 (igual ao JS)');

-- ===== 4. simular e guardar não altera o catálogo; publicar é explícito =====
do $$
declare pid uuid; before int; sim jsonb; sid uuid;
begin
  select id, published_price_cents into pid, before from public.products where slug = 'rose-de-framboesa';
  sim := public.simulate_price(pid, 0.35, 0.05, 0.10);
  perform pg_temp.ok((sim->'result'->>'price')::numeric > 0, 'simulação calcula preço a partir da ficha técnica');
  perform pg_temp.ok((sim->'result'->'discounted'->>'price')::numeric < (sim->'result'->>'price')::numeric, 'simulação de desconto reduz o preço');
  perform pg_temp.ok(sim->'costSnapshot'->'items' is not null and (sim->>'recipeVersion')::int = 1, 'simulação traz snapshot de custos e versão da receita');
  sid := public.save_price_simulation(pid, 0.35, 0.05, 0.10);
  perform pg_temp.ok((select published_price_cents from public.products where id = pid) = before, 'guardar simulação NÃO muda o preço publicado');
  perform pg_temp.ok((select count(*) from public.price_simulations where id = sid) = 1, 'simulação fica no histórico');
  perform public.publish_price(sid, (select price_cents from public.price_simulations where id = sid));
  perform pg_temp.ok((select published_price_cents from public.products where id = pid) = (select price_cents from public.price_simulations where id = sid), 'publicar aplica o preço da simulação escolhida');
end $$;
select pg_temp.fails('update public.price_simulations set price_cents = 1', 'permission denied', 'histórico de simulações não é editável');
reset role;

-- ===== 5. pedido pelo site =====
select pg_temp.as_role('anon');
do $$
declare d date := current_date + 3; r jsonb; st jsonb; used int;
begin
  while extract(isodow from d) = 1 loop d := d + 1; end loop; -- evita segunda (fechado)
  perform pg_temp.fails(format('select public.request_order(%L::jsonb)', jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret',replace(gen_random_uuid()::text,'-',''),'name','Cliente Teste','phone','123','date',d,'fulfillment','retirada','items',jsonb_build_array(jsonb_build_object('slug','framboesa-real','qty',1)))), 'telefone', 'recusa telefone inválido');
  perform pg_temp.fails(format('select public.request_order(%L::jsonb)', jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret',replace(gen_random_uuid()::text,'-',''),'name','Cliente Teste','phone','11999990000','date',current_date,'fulfillment','retirada','items',jsonb_build_array(jsonb_build_object('slug','framboesa-real','qty',1)))), 'escolha uma data', 'recusa data sem antecedência');
  perform pg_temp.fails(format('select public.request_order(%L::jsonb)', jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret',replace(gen_random_uuid()::text,'-',''),'name','Cliente Teste','phone','11999990000','date',d,'fulfillment','retirada','items',jsonb_build_array(jsonb_build_object('slug','bolo-teste-rascunho','qty',1)))), 'indisponível', 'recusa produto não publicado');
  perform pg_temp.fails(format('select public.request_order(%L::jsonb)', jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret',replace(gen_random_uuid()::text,'-',''),'name','Cliente Teste','phone','11999990000','date',d,'fulfillment','entrega','items',jsonb_build_array(jsonb_build_object('slug','framboesa-real','qty',1)))), 'endereço', 'entrega exige endereço');
  perform pg_temp.fails(format('select public.request_order(%L::jsonb)', jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret',replace(gen_random_uuid()::text,'-',''),'name','Cliente Teste','phone','11999990000','date',d,'fulfillment','retirada','items',jsonb_build_array(jsonb_build_object('slug','framboesa-real','qty',9)))), 'quantidade', 'recusa quantidade fora do limite');
  perform pg_temp.fails(format('select public.request_order(%L::jsonb)', jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret',replace(gen_random_uuid()::text,'-',''),'name','Cliente Teste','phone','11999990000','date',d,'fulfillment','retirada','items',jsonb_build_array(jsonb_build_object('slug','framboesa-real','qty',1,'options',jsonb_build_array(gen_random_uuid()))))), 'opção', 'recusa opção que não é do produto');
  r := public.request_order(jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret','segredo_de_teste_0000000001','name','Cliente Teste','phone','(11) 99999-0000','date',d,'fulfillment','retirada','items',jsonb_build_array(jsonb_build_object('slug','rose-de-framboesa','qty',1))));
  perform pg_temp.ok(r->>'code' ~ '^MR-[A-Z0-9]{6}$' and r->>'status' = 'solicitado', 'pedido válido devolve código e nasce como solicitado');
  st := public.order_status_public(r->>'code', 'segredo_errado_000000000001');
  perform pg_temp.ok(st is null, 'acompanhamento com token errado não devolve nada');
  st := public.order_status_public(r->>'code', 'segredo_de_teste_0000000001');
  perform pg_temp.ok(st->>'status' = 'solicitado' and st::text !~* 'phone|99999|Cliente Teste|address', 'acompanhamento correto sem dados pessoais');
end $$;
reset role;
select pg_temp.ok((select used_units from public.capacity_days where day = (select event_date from public.orders limit 1)) = 0, 'pedido do site NÃO reserva capacidade (só a confirmação)');
select pg_temp.ok((select count(*) from public.orders where status = 'solicitado' and is_demo and quoted_total_cents is null) = 1, 'pedido do site gravado como demo, sem orçamento nem pagamento');

-- dia fechado (capacidade 0)
select pg_temp.as_role('anon');
do $$ declare d date := current_date + 2; begin
  while extract(isodow from d) <> 1 loop d := d + 1; end loop;
  perform pg_temp.fails(format('select public.request_order(%L::jsonb)', jsonb_build_object('idempotencyKey',gen_random_uuid(),'trackingSecret',replace(gen_random_uuid()::text,'-',''),'name','Outra Pessoa','phone','11988887777','date',d,'fulfillment','retirada','items',jsonb_build_array(jsonb_build_object('slug','framboesa-real','qty',1)))), 'sem disponibilidade', 'dia fechado recusa pedido');
end $$;
reset role;

-- ===== 6. estados da encomenda =====
select pg_temp.as_role('authenticated', '00000000-0000-0000-0000-0000000000a1');
do $$ declare oid uuid; d date; before int; begin
  select id, event_date into oid, d from public.orders limit 1;
  perform pg_temp.fails(format('select public.admin_set_order_status(%L, ''entregue'')', oid), 'não é permitida', 'não pula de solicitado para entregue');
  perform pg_temp.fails(format('select public.admin_set_order_status(%L, ''confirmado'')', oid), 'não é permitida', 'não confirma sem orçamento');
  perform public.admin_quote_order(oid, 12990);
  select used_units into before from public.capacity_days where day = d;
  perform public.admin_set_order_status(oid, 'confirmado');
  perform pg_temp.ok((select used_units from public.capacity_days where day = d) = before + 2, 'confirmar reserva a capacidade');
  select used_units into before from public.capacity_days where day = d;
  perform public.admin_set_order_status(oid, 'cancelado', 'cliente desistiu');
  perform pg_temp.ok((select used_units from public.capacity_days where day = d) = before - 2, 'cancelar devolve a capacidade');
  perform pg_temp.ok((select count(*) from public.order_events where order_id = oid) = 4, 'cada mudança fica registrada');
  perform pg_temp.fails(format('select public.admin_set_order_status(%L, ''confirmado'')', oid), 'não é permitida', 'cancelado não volta');
end $$;
reset role;
select pg_temp.as_role('authenticated', '00000000-0000-0000-0000-0000000000b2');
select pg_temp.fails('select public.admin_set_order_status((select gen_random_uuid()), ''orcado'')', 'acesso restrito', 'não-admin não muda status');
reset role;
select 'TODOS OS TESTES DE REGRAS PASSARAM' as resultado;
