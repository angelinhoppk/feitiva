-- FEI-002-R3 · A-03 / A-10: fator de produção por opção, exceção de falta sem saldo negativo, desativação reversível,
-- prontidão (dry-run) e capacidade devolvida só antes da produção.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALHOU: %', m; end if; raise notice 'ok - %', m; end $$;
create function pg_temp.fails(q text, pat text, m text) returns void language plpgsql as $$
begin begin execute q; exception when others then
  if sqlerrm ~* pat then raise notice 'ok - %', m; return; end if; raise exception 'FALHOU: % (%)', m, sqlerrm; end;
  raise exception 'FALHOU: % (não deu erro)', m; end $$;
create function pg_temp.balanced() returns boolean language sql as $$
  select not exists (select 1 from public.inventory_batches where remaining_qty < 0 or reserved_qty < 0 or reserved_qty > remaining_qty or remaining_cents < 0)
    and (select coalesce(sum(quantity),0) from inventory_private.inventory_allocations) = (select coalesce(sum(reserved_qty),0) from public.inventory_batches) $$;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000e3','r3inv@example.test');
insert into public.admin_users values ('00000000-0000-0000-0000-0000000000e3');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e3',true);
select id as pid from public.products where slug = 'framboesa-real' \gset
select id as opt_std from public.product_options where product_id = :'pid' and label = 'Tamanho padrão' \gset
select id as opt_big from public.product_options where product_id = :'pid' and label like 'Tamanho grande%' \gset
select id as opt_txt from public.product_options where product_id = :'pid' and label = 'Escrita no topo' \gset
select min(day) as d from public.capacity_days where day >= current_date + 10 and capacity_units > 0 \gset
select to_char((now() at time zone 'America/Sao_Paulo')::date,'YYYY-MM-DD') as today \gset
update public.capacity_days set capacity_units = 20 where day = :'d';
create function pg_temp.mk(phone text, opts jsonb) returns uuid language plpgsql as $$
declare c text; begin
  c := public.admin_create_order(jsonb_build_object('idempotencyKey',gen_random_uuid(),'name','Cliente Estoque','phone',phone,
    'date',(select min(day) from public.capacity_days where day >= current_date + 10 and capacity_units > 0),'fulfillment','retirada','quotedTotalCents',9000,
    'items',jsonb_build_array(jsonb_build_object('productId',(select id from public.products where slug='framboesa-real'),'qty',1,'options',opts)))) ->> 'code';
  return (select id from public.orders where public_code = c); end $$;
-- estoque: exatamente 2 bolos de framboesa-real (perda 5%: 300 g farinha → 315,79 g por bolo etc.)
select public.admin_inventory('intake', jsonb_build_object('ingredientId', ri.ingredient_id, 'date', :'today', 'batchCode', 'R3-' || left(ri.ingredient_id::text, 4),
  'reason', 'carga de teste', 'quantity', round(ri.qty * u.to_base * 2 / 0.95 + 0.000001, 6), 'unit', (select b.code from public.units b where b.dimension = u.dimension and b.to_base = 1),
  'totalCents', 1000), gen_random_uuid())
from public.recipe_items ri join public.recipes r on r.id = ri.recipe_id join public.units u on u.code = ri.unit where r.product_id = :'pid' and r.version = 1;
select public.admin_inventory('enable_orders', '{}'::jsonb, gen_random_uuid());

select pg_temp.mk('11981110001', jsonb_build_array(:'opt_std')) as o1 \gset
select pg_temp.ok(public.admin_transition_order(:'o1','confirmado') = '{"shortages": 0}', 'A-03: opção "Tamanho padrão" confirma sem revisão manual');
select pg_temp.ok((select units_per_item from public.order_inventory_recipes s join public.order_items i on i.id = s.order_item_id where i.order_id = :'o1') = 1, 'A-03: fator 1 gravado no snapshot da encomenda');
update public.product_options set needs_review = true where id = :'opt_txt';
select pg_temp.mk('11981110002', jsonb_build_array(:'opt_txt')) as o2 \gset
select pg_temp.ok(public.admin_transition_order(:'o2','confirmado') ->> 'error' ~ 'personalização', 'A-03: opção marcada para revisão continua exigindo revisão');
select pg_temp.mk('11981110003', jsonb_build_array(:'opt_big')) as o3 \gset
select pg_temp.ok(public.admin_transition_order(:'o3','confirmado') ->> 'error' ~ 'insuficiente', 'A-03: tamanho grande (1,5×) sem estoque suficiente é bloqueado sem exceção');
select pg_temp.ok((select count(*) from public.inventory_order_exceptions where order_id = :'o3') = 1, 'A-03: bloqueio registrado');
select pg_temp.ok((select jsonb_array_length(r->'shortages') > 0 from jsonb_array_elements(public.admin_inventory_readiness()) r where r->>'orderId' = :'o3'), 'A-03: prontidão (dry-run) aponta a falta antes da confirmação');
select pg_temp.ok(exists (select 1 from jsonb_array_elements(public.admin_inventory_readiness()) r where r->>'orderId' = :'o2' and jsonb_array_length(r->'review') = 1), 'A-03: prontidão aponta item que exige revisão');
select pg_temp.fails(format('select public.admin_transition_order(%L,%L,%L)', :'o3', 'confirmado', 'x'), 'motivo', 'A-03: exceção exige motivo');
select pg_temp.fails(format('select public.admin_transition_order(%L,%L,%L)', :'o3', 'pronto', 'falta de estoque'), 'só para confirmar ou produzir', 'A-03: exceção não vale para outros estados');
select public.admin_transition_order(:'o3','confirmado','fornecedor entrega amanhã cedo');
select pg_temp.ok((select status from public.orders where id = :'o3') = 'confirmado', 'A-03: exceção explícita confirma a encomenda');
select pg_temp.ok((select count(*) from public.order_inventory_shortages where order_id = :'o3' and phase = 'confirmado') = 5, 'A-03: falta registrada por ingrediente (5)');
select pg_temp.ok(pg_temp.balanced(), 'A-03: nenhum lote negativo e reservas = alocações após exceção');
select pg_temp.ok((select sum(remaining_qty - reserved_qty) from public.inventory_batches) = 0, 'A-03: exceção reservou só o saldo existente (disponível = 0)');
select pg_temp.ok(public.admin_transition_order(:'o3','em_producao') ->> 'error' ~ 'insuficiente', 'A-03: produzir com falta exige nova exceção');
select public.admin_transition_order(:'o3','em_producao','produzido com farinha comprada no mercado');
select pg_temp.ok((select count(*) from public.order_inventory_shortages where order_id = :'o3' and phase = 'em_producao') > 0 and pg_temp.balanced()
  and not exists (select 1 from public.inventory_batches where remaining_qty < 0), 'A-03: consumo com exceção baixa só o existente e registra o restante');
select pg_temp.fails('update public.order_inventory_shortages set quantity = 1', 'permission denied|somente inclusão', 'A-03: registro de falta é imutável');
-- desativação reversível
select pg_temp.mk('11981110004', jsonb_build_array(:'opt_std')) as o4 \gset
select pg_temp.fails($$select public.admin_inventory('disable_orders', '{}'::jsonb, gen_random_uuid())$$, 'motivo', 'A-03: desativar exige motivo');
select public.admin_inventory('disable_orders', '{"reason":"ajuste de cadastro de estoque"}'::jsonb, gen_random_uuid());
select pg_temp.ok((select enabled_at is null from public.inventory_control) and (select coalesce(sum(reserved_qty),0) from public.inventory_batches) = 0 and pg_temp.balanced(),
  'A-03: desativar devolve todas as reservas sem mexer no físico');
select pg_temp.ok(public.admin_transition_order(:'o4','confirmado') = '{"shortages": 0}', 'A-03: com integração desligada a confirmação não depende de estoque');
select public.admin_inventory('enable_orders', '{"reason":"cadastro conferido"}'::jsonb, gen_random_uuid());
select pg_temp.ok((select string_agg(action, ',' order by id) from public.inventory_control_events) = 'enabled,disabled,enabled', 'A-03: ativação e desativação auditadas');
-- A-10: capacidade
select used_units as u0 from public.capacity_days where day = :'d' \gset
select public.admin_transition_order(:'o4','cancelado');
select pg_temp.ok((select used_units from public.capacity_days where day = :'d') = :u0 - 1, 'A-10: cancelar antes da produção devolve a agenda');
select used_units as u1 from public.capacity_days where day = :'d' \gset
select public.admin_transition_order(:'o3','cancelado');
select pg_temp.ok((select used_units from public.capacity_days where day = :'d') = :u1, 'A-10: cancelar depois de iniciar a produção não devolve a agenda');
-- fatores pelo painel: admin altera via PostgREST (RLS + grant de tabela); não-admin não altera
grant execute on all functions in schema pg_temp to authenticated;
set local role authenticated;
update public.product_options set production_factor = 2, needs_review = false where id = :'opt_std';
select pg_temp.ok((select production_factor from public.product_options where id = :'opt_std') = 2, 'painel: admin ajusta o fator de produção da opção');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000dead',true);
update public.product_options set production_factor = 3 where id = :'opt_std';
reset role;
select pg_temp.ok((select production_factor from public.product_options where id = :'opt_std') = 2, 'painel: usuário não-admin não altera fatores (RLS)');
select pg_temp.fails($$update public.product_options set production_factor = 0 where label = 'Tamanho padrão'$$, 'check', 'fator zero recusado pelo banco');
rollback;
