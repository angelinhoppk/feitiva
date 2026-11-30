-- FEI-002-B: testes regressivos dos P0 da auditoria. Roda depois de 10_rules.sql (usa o admin de teste).
\set ON_ERROR_STOP on
create or replace function pg_temp.as_role(r text, uid uuid default null) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(uid::text, ''), false); execute format('set role %I', r); end $$;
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

-- dados de apoio criados como postgres
create temp table t (k text primary key, v text);
grant select on t to anon, authenticated;
insert into t select 'pid', id::text from public.products where slug = 'rose-de-framboesa';
insert into t select 'oid', id::text from public.orders order by created_at limit 1;
insert into t select 'day', min(day)::text from public.capacity_days where day >= current_date + 7 and capacity_units > 0;

-- ===== P0-1: admin autenticado de verdade não contorna as RPCs =====
select pg_temp.as_role('authenticated', '00000000-0000-0000-0000-0000000000a1');
select pg_temp.ok(public.is_admin(), 'sessão é admin real (admin_users + auth.uid)');
select pg_temp.fails($q$update public.products set published_price_cents = 1 where slug = 'framboesa-real'$q$, 'permission denied', 'admin não altera preço publicado direto');
select pg_temp.fails($q$update public.products set published = false where slug = 'framboesa-real'$q$, 'permission denied', 'admin não muda visibilidade direto (só RPC)');
select pg_temp.fails($q$update public.products set published_at = now()$q$, 'permission denied', 'admin não altera published_at');
select pg_temp.fails($q$delete from public.products where slug = 'framboesa-real'$q$, 'permission denied', 'admin não apaga produto (sem cascata)');
select pg_temp.fails($q$insert into public.price_simulations (product_id, recipe_id, recipe_version, inputs, cost_snapshot, result, price_cents) select product_id, id, version, '{}', '{}', '{}', 1 from public.recipes limit 1$q$, 'permission denied', 'admin não insere simulação falsificada');
select pg_temp.fails($q$update public.price_simulations set price_cents = 1$q$, 'permission denied', 'admin não edita simulação');
select pg_temp.fails($q$delete from public.price_simulations$q$, 'permission denied', 'admin não apaga simulação');
select pg_temp.fails($q$update public.orders set status = 'entregue'$q$, 'permission denied', 'admin não muda status direto');
select pg_temp.fails($q$update public.orders set quoted_total_cents = 1$q$, 'permission denied', 'admin não grava orçamento direto');
select pg_temp.fails($q$update public.orders set capacity_reserved = false$q$, 'permission denied', 'admin não mexe em capacity_reserved');
select pg_temp.fails($q$delete from public.orders$q$, 'permission denied', 'admin não apaga encomenda');
select pg_temp.fails($q$insert into public.orders (public_code, tracking_token_hash, customer_id, event_date, fulfillment, capacity_units) select 'X', '\x00', id, current_date, 'retirada', 1 from public.customers limit 1$q$, 'permission denied', 'admin não insere encomenda por fora da RPC');
select pg_temp.fails($q$update public.order_items set unit_price_cents = 1$q$, 'permission denied', 'admin não altera itens/snapshot');
select pg_temp.fails($q$delete from public.order_items$q$, 'permission denied', 'admin não apaga itens');
select pg_temp.fails($q$insert into public.order_events (order_id, to_status) select id, 'entregue' from public.orders limit 1$q$, 'permission denied', 'admin não forja evento');
select pg_temp.fails($q$delete from public.order_events$q$, 'permission denied', 'admin não apaga auditoria');
select pg_temp.fails($q$update public.capacity_days set used_units = 0$q$, 'permission denied', 'admin não zera used_units direto');
select pg_temp.fails($q$delete from public.capacity_days$q$, 'permission denied', 'admin não apaga dia de capacidade');
select pg_temp.fails($q$update public.recipes set loss_pct = 0$q$, 'permission denied', 'admin não edita ficha direto');
select pg_temp.fails($q$insert into public.recipe_items (recipe_id, ingredient_id, qty, unit) select r.id, i.id, 1, 'g' from public.recipes r, public.ingredients i limit 1$q$, 'permission denied', 'admin não insere item em ficha existente');
select pg_temp.fails($q$insert into public.price_publications (product_id, simulation_id, new_price_cents, actor) select product_id, id, 1, gen_random_uuid() from public.price_simulations limit 1$q$, 'permission denied', 'admin não forja histórico de publicação');
-- CRUD legítimo continua possível
select pg_temp.ok((select count(*) from public.products) >= 7, 'admin lê catálogo inteiro');
update public.products set description = 'Descrição editada no teste.' where slug = 'framboesa-real';
select pg_temp.ok((select description from public.products where slug = 'framboesa-real') = 'Descrição editada no teste.', 'admin edita texto do catálogo');
insert into public.products (slug, name, capacity_units) values ('bolo-novo-teste', 'Bolo novo teste', 1);
select pg_temp.fails($q$select public.set_product_published((select id from public.products where slug = 'bolo-novo-teste'), true)$q$, 'publique um preço', 'não mostra produto sem preço publicado');
update public.capacity_days set capacity_units = 8 where day = (select v::date from t where k = 'day');
select pg_temp.ok((select capacity_units from public.capacity_days where day = (select v::date from t where k = 'day')) = 8, 'admin ajusta capacidade total');
update public.cost_settings set labor_hour_cents = 2600;
select pg_temp.ok((select labor_hour_cents from public.cost_settings) = 2600, 'admin ajusta parâmetros de custo');
update public.cost_settings set labor_hour_cents = 2500;
reset role;

-- mesmo dentro de função security definer, histórico e fichas são imutáveis
select pg_temp.fails($q$update public.price_simulations set price_cents = 1$q$, 'somente inclusão', 'trigger: simulação imutável até para o dono do banco');
select pg_temp.fails($q$delete from public.order_events$q$, 'somente inclusão', 'trigger: auditoria imutável até para o dono do banco');
select pg_temp.fails($q$update public.recipe_items set qty = 1$q$, 'somente inclusão', 'trigger: ficha usada não muda (nova versão)');

-- publicação: confirmação + histórico; versões de ficha
select pg_temp.as_role('authenticated', '00000000-0000-0000-0000-0000000000a1');
do $$
declare pid uuid := (select v::uuid from t where k = 'pid'); sid uuid; before int; v jsonb; sim jsonb;
begin
  select published_price_cents into before from public.products where id = pid;
  sid := public.save_price_simulation(pid, 0.32);
  perform pg_temp.fails(format('select public.publish_price(%L, 1)', sid), 'não confere', 'publicar exige confirmar o valor exibido');
  perform pg_temp.ok((select published_price_cents from public.products where id = pid) = before, 'confirmação errada não muda preço');
  perform public.publish_price(sid, (select price_cents from public.price_simulations where id = sid));
  perform pg_temp.ok(exists (select 1 from public.price_publications where simulation_id = sid and old_price_cents = before), 'publicação registrada com preço anterior');
  v := public.create_recipe_version(pid, jsonb_build_object('yieldUnits', 1, 'lossPct', 0.1, 'packagingCents', 900, 'laborMinutes', 160,
         'items', (select jsonb_agg(jsonb_build_object('ingredientId', ingredient_id, 'qty', qty, 'unit', unit)) from public.recipe_items ri join public.recipes r on r.id = ri.recipe_id where r.product_id = pid and r.version = 1)));
  perform pg_temp.ok((v->>'version')::int = 2, 'nova versão de ficha criada (v2)');
  sim := public.simulate_price(pid);
  perform pg_temp.ok((sim->>'recipeVersion')::int = 2, 'simulação usa a versão mais recente');
  perform pg_temp.ok((public.simulate_price(pid, null, null, 0, 1)->>'recipeVersion')::int = 1, 'simulação de versão antiga continua possível');
  perform pg_temp.ok((select recipe_version from public.price_simulations where id = sid) = 1, 'simulação antiga continua apontando para v1');
end $$;
reset role;

-- ===== P0-2: unidades compatíveis nos dois caminhos =====
select pg_temp.as_role('authenticated', '00000000-0000-0000-0000-0000000000a1');
select pg_temp.fails(format('select public.create_recipe_version(%L, %L)', (select v from t where k = 'pid'),
  jsonb_build_object('yieldUnits', 1, 'items', jsonb_build_array(jsonb_build_object('ingredientId', (select id from public.ingredients where name = 'Farinha de trigo'), 'qty', 100, 'unit', 'ml')))),
  'dimensões diferentes', 'ficha: 100 ml de farinha comprada em kg é recusado');
select pg_temp.fails(format('select public.create_recipe_version(%L, %L)', (select v from t where k = 'pid'),
  jsonb_build_object('yieldUnits', 1, 'items', jsonb_build_array(jsonb_build_object('ingredientId', (select id from public.ingredients where name = 'Ovos'), 'qty', 50, 'unit', 'g')))),
  'dimensões diferentes', 'ficha: ovos (un) em gramas é recusado');
select pg_temp.fails($q$update public.ingredients set purchase_unit = 'l' where name = 'Farinha de trigo'$q$, 'mesma dimensão', 'ingrediente em uso não troca kg por litro');
update public.ingredients set purchase_unit = 'g', purchase_qty = 5000 where name = 'Farinha de trigo';
select pg_temp.ok((select purchase_unit from public.ingredients where name = 'Farinha de trigo') = 'g', 'troca dentro da dimensão (kg → g) é aceita');
insert into public.ingredients (name, purchase_qty, purchase_unit, purchase_cost_cents) values ('Essência teste', 30, 'ml', 900);
update public.ingredients set purchase_unit = 'g' where name = 'Essência teste';
select pg_temp.ok(true, 'ingrediente sem uso pode mudar de dimensão');
select pg_temp.fails(format('select public.create_recipe_version(%L, %L)', (select v from t where k = 'pid'),
  jsonb_build_object('yieldUnits', 1, 'items', jsonb_build_array(jsonb_build_object('ingredientId', (select id from public.ingredients where name = 'Ovos'), 'qty', 2, 'unit', 'un'), jsonb_build_object('ingredientId', (select id from public.ingredients where name = 'Ovos'), 'qty', 1, 'unit', 'un')))),
  'repetido', 'ingrediente repetido na ficha é recusado');
select pg_temp.fails(format('select public.create_recipe_version(%L, %L)', (select v from t where k = 'pid'), '{"yieldUnits":0,"items":[]}'), '1 a 60', 'ficha vazia recusada');
select pg_temp.fails(format('select public.create_recipe_version(%L, %L)', (select v from t where k = 'pid'),
  jsonb_build_object('yieldUnits', 1, 'lossPct', 1, 'items', jsonb_build_array(jsonb_build_object('ingredientId', (select id from public.ingredients where name = 'Ovos'), 'qty', 2, 'unit', 'un')))),
  'limites', 'perda de 100% recusada');
-- NaN / Infinity / texto / vazio / limites
select pg_temp.fails($q$select public.calc_price('{"ingredientCost":"NaN"}')$q$, 'inválido', 'calc_price recusa "NaN"');
select pg_temp.fails($q$select public.calc_price('{"ingredientCost":"Infinity"}')$q$, 'inválido', 'calc_price recusa "Infinity"');
select pg_temp.fails($q$select public.calc_price('{"ingredientCost":""}')$q$, 'inválido', 'calc_price recusa vazio');
select pg_temp.fails($q$select public.calc_price('{"ingredientCost":"10"}')$q$, 'inválido', 'calc_price recusa número em texto (igual ao JS)');
select pg_temp.fails($q$select public.calc_price('{"ingredientCost":1000000001}')$q$, 'limite', 'calc_price recusa acima de 1e9');
select pg_temp.fails($q$select public.calc_price('[1]')$q$, 'parâmetros inválidos', 'calc_price recusa JSON que não é objeto');
select pg_temp.fails($q$select public.calc_price(null)$q$, 'parâmetros inválidos', 'calc_price recusa nulo');
select pg_temp.ok((public.calc_price('{"ingredientCost":null}')->>'price')::numeric = 0, 'null = 0 (igual ao JS)');
select pg_temp.fails($q$select public.calc_price('{"ingredientCost":10,"pctFees":1}')$q$, 'menos de 100', 'taxa de 100% recusada');
select pg_temp.fails($q$select public.discount_result(100, 0.1, 50, 1)$q$, 'menores que 100', 'desconto com taxa 100% recusado');
select pg_temp.fails($q$select public.break_even_units(100, 10, 1.2, 100)$q$, 'menores que 100', 'equilíbrio com taxa > 100% recusado');
select pg_temp.fails(format('select public.simulate_price(%L, 0.5, 0.5)', (select v from t where k = 'pid')), 'menos de 100', 'simulação com margem+taxa = 100% recusada');
select pg_temp.fails(format('select public.simulate_price(%L, 1.1)', (select v from t where k = 'pid')), 'entre 0 e 100', 'simulação com margem > 100% recusada');
select pg_temp.ok((public.calc_price('{}')->>'price')::numeric = 0 and (public.calc_price('{}')->>'markupOnCost')::numeric = 0, 'custo zero: preço 0, sem divisão por zero');
reset role;

-- ===== P0-3: pedidos públicos =====
select pg_temp.as_role('anon');
do $$
declare d date := (select v::date from t where k = 'day'); base jsonb; r jsonb; r2 jsonb; opts jsonb; tam uuid[];
begin
  base := jsonb_build_object('name', 'Cliente P0', 'phone', '+55 (21) 98888-1111', 'date', d, 'fulfillment', 'retirada',
                             'items', jsonb_build_array(jsonb_build_object('slug', 'framboesa-real', 'qty', 1)));
  perform pg_temp.fails(format('select public.request_order(%L)', base), 'idempotencyKey', 'exige chave de idempotência');
  perform pg_temp.fails('select public.request_order(null)', 'pedido inválido', 'payload nulo recusado');
  perform pg_temp.fails($q$select public.request_order('[]')$q$, 'pedido inválido', 'payload que não é objeto recusado');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'notes', repeat('x', 9000))), 'grande demais', 'payload acima de 8 KB recusado');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'name', null)), 'nome', 'nome nulo recusado');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'name', 123)), 'nome', 'nome numérico recusado');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'phone', '00 0000-0000')), 'telefone', 'telefone sem DDD válido recusado');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'date', 'amanhã')), 'escolha uma data', 'data inválida recusada');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'items', jsonb_build_array(jsonb_build_object('slug', 'framboesa-real', 'qty', '1')))), 'quantidade', 'quantidade em texto recusada');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'items', jsonb_build_array(jsonb_build_object('slug', 'framboesa-real', 'qty', 1.5)))), 'quantidade', 'quantidade fracionada recusada');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'items', jsonb_build_array(null))), 'item inválido', 'item nulo recusado');
  -- opções
  select array_agg(o.id order by o.sort) into tam from public.public_catalog() c, jsonb_array_elements(c) e
    cross join lateral (select (x->>'id')::uuid id, (x->>'kind') kind, ord sort from jsonb_array_elements(e->'options') with ordinality as y(x, ord)) o
   where e->>'slug' = 'framboesa-real' and o.kind = 'tamanho';
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'items', jsonb_build_array(jsonb_build_object('slug', 'framboesa-real', 'qty', 1, 'options', jsonb_build_array(tam[1], tam[1]))))), 'repetida', 'opção duplicada recusada');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'items', jsonb_build_array(jsonb_build_object('slug', 'framboesa-real', 'qty', 1, 'options', jsonb_build_array(tam[1], tam[2]))))), 'só uma opção de cada tipo', 'dois tamanhos no mesmo bolo recusados');
  perform pg_temp.fails(format('select public.request_order(%L)', base || jsonb_build_object('idempotencyKey', gen_random_uuid(), 'items', jsonb_build_array(jsonb_build_object('slug', 'framboesa-real', 'qty', 1, 'options', jsonb_build_array('nao-e-uuid'))))), 'opção inválida', 'opção malformada recusada');
  -- pedido válido com opção grande: snapshot e idempotência
  r := public.request_order(base || jsonb_build_object('idempotencyKey', '11111111-2222-3333-4444-555555555555', 'items', jsonb_build_array(jsonb_build_object('slug', 'framboesa-real', 'qty', 2, 'options', jsonb_build_array(tam[2])))));
  r2 := public.request_order(base || jsonb_build_object('idempotencyKey', '11111111-2222-3333-4444-555555555555'));
  perform pg_temp.ok(r2->>'code' = r->>'code' and (r2->>'duplicate')::boolean and r2->'token' is null, 'reenvio com a mesma chave devolve o mesmo pedido e não repete o token');
  perform pg_temp.ok((public.order_status_public(r->>'code', (r->>'token')::uuid)->'items'->0->>'name') = 'Framboesa Real', 'acompanhamento mostra o nome guardado no pedido');
end $$;
reset role;
select pg_temp.ok((select phone from public.customers c join public.orders o on o.customer_id = c.id where o.idempotency_key = '11111111-2222-3333-4444-555555555555') = '21988881111', 'telefone normalizado (+55 e máscara removidos)');
select pg_temp.ok((select i.product_name = 'Framboesa Real' and i.extra_cents = 4500 and i.options_snapshot->0->>'label' like 'Tamanho grande%' and i.capacity_units = 4
                    from public.order_items i join public.orders o on o.id = i.order_id where o.idempotency_key = '11111111-2222-3333-4444-555555555555'), 'item guarda snapshot de nome, opção, adicional e capacidade');
select pg_temp.ok(not exists (select 1 from information_schema.columns where table_name = 'orders' and column_name = 'tracking_token'), 'token de acompanhamento não é guardado em texto');
select pg_temp.ok((select bool_and(octet_length(tracking_token_hash) = 32) from public.orders), 'só o hash SHA-256 do token fica no banco');
select pg_temp.ok(not exists (select 1 from public.order_events e join public.orders o on o.id = e.order_id where e.note ~* '[0-9a-f]{8}-[0-9a-f]{4}-'), 'nenhum token/uuid nos eventos');
select pg_temp.ok((select bool_and(is_demo) from public.orders) and (select bool_and(is_demo) from public.customers), 'ambiente de teste (demo_mode): pedidos e clientes marcados como demo');
-- produto despublicado depois do pedido: snapshot mantém o histórico
select pg_temp.as_role('authenticated', '00000000-0000-0000-0000-0000000000a1');
select public.set_product_published((select id from public.products where slug = 'framboesa-real'), false);
select pg_temp.ok(public.public_catalog()::text !~ 'framboesa-real', 'despublicar tira do catálogo público');
select pg_temp.ok((select count(*) from public.order_items where product_name = 'Framboesa Real') > 0, 'encomendas antigas mantêm o produto');
select public.set_product_published((select id from public.products where slug = 'framboesa-real'), true);
-- orçamento
select pg_temp.fails($q$select public.admin_quote_order((select id from public.orders where status = 'cancelado' limit 1), 100)$q$, 'só dá para orçar', 'não orça encomenda cancelada');
select pg_temp.fails($q$select public.admin_quote_order((select id from public.orders where status = 'solicitado' limit 1), -1)$q$, 'inválido', 'orçamento negativo recusado');
reset role;
