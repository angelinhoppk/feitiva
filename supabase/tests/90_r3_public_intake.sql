-- FEI-002-R3 · A-01 / A-05 / A-09: limites por cliente nas RPCs públicas, revisão em vez de recusa global,
-- reconhecimento de cliente recorrente, unificação de cadastros e search_path.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALHOU: %', m; end if; raise notice 'ok - %', m; end $$;
create function pg_temp.fails(q text, pat text, m text) returns void language plpgsql as $$
begin begin execute q; exception when others then
  if sqlerrm ~* pat then raise notice 'ok - %', m; return; end if; raise exception 'FALHOU: % (%)', m, sqlerrm; end;
  raise exception 'FALHOU: % (não deu erro)', m; end $$;
create function pg_temp.ip(addr text) returns void language sql as $$
  select set_config('request.headers', case when addr is null then '' else json_build_object('x-forwarded-for', addr || ', 10.0.0.1')::text end, true) $$;
select format('create function pg_temp.req(phone text, nm text default %L) returns jsonb language sql as $f$ select public.request_order(jsonb_build_object(
  %L, gen_random_uuid(), %L, replace(gen_random_uuid()::text, %L, %L), %L, nm, %L, phone, %L, %L::date, %L, %L,
  %L, jsonb_build_array(jsonb_build_object(%L, %L, %L, 1)))) $f$',
  'Cliente R3', 'idempotencyKey', 'trackingSecret', '-', '', 'name', 'phone', 'date',
  (select min(day) from public.capacity_days where day >= current_date + 6 and capacity_units > 0), 'fulfillment', 'retirada',
  'items', 'slug', 'framboesa-real', 'qty') \gexec
grant execute on all functions in schema pg_temp to anon, authenticated;
delete from abuse_private.rate_buckets;
update abuse_private.settings set order_per_hour = 5, order_per_day = 15, status_per_10min = 30, dates_per_10min = 120, catalog_per_10min = 120, phone_hard_per_day = 6;
update public.order_settings set max_requests_per_phone_day = 3;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c3', 'r3@example.test');
insert into public.admin_users values ('00000000-0000-0000-0000-0000000000c3');

set local role anon;
-- A-01: limite por cliente dentro da RPC (chamada direta, sem passar pelo site)
select pg_temp.ip('203.0.113.10');
select pg_temp.req('1197000000' || n::text) from generate_series(1, 5) n;
select pg_temp.fails($$select pg_temp.req('11971111111')$$, 'muitas solicitações', 'A-01: 6º pedido do mesmo IP na hora é recusado na própria RPC');
select pg_temp.ip('198.51.100.20');
select pg_temp.ok(pg_temp.req('11972222222') ? 'code', 'A-01: outro IP continua pedindo');
select pg_temp.ip('198.51.100.20, 203.0.113.10');
select pg_temp.ok(pg_temp.req('11972222223') ? 'code', 'A-01: posição configurada (primeiro valor) define o cliente');
select pg_temp.ip(null);
select pg_temp.req('1197300000' || n::text) from generate_series(1, 5) n;
select pg_temp.fails($$select pg_temp.req('11973333333')$$, 'muitas solicitações', 'A-01: sem cabeçalho do gateway, balde único (fail-closed)');
select pg_temp.ip('192.0.2.30');
select count(public.order_status_public('MR-XXXXXX', 'segredo_inexistente_00000000')) from generate_series(1, 30);
select pg_temp.fails($$select public.order_status_public('MR-XXXXXX', 'segredo_inexistente_00000000')$$, 'muitas solicitações', 'A-01: acompanhamento limitado por IP (força bruta)');
select pg_temp.ip('192.0.2.31');
select count(public.public_available_dates('framboesa-real')) from generate_series(1, 120);
select pg_temp.fails($$select public.public_available_dates('framboesa-real')$$, 'muitas solicitações', 'A-01: datas disponíveis limitadas por IP');
select pg_temp.ip('192.0.2.32');
select count(public.public_catalog()) from generate_series(1, 120);
select pg_temp.fails($$select public.public_catalog()$$, 'muitas solicitações', 'A-01: catálogo limitado por IP');
reset role;
select pg_temp.ok(not exists (select 1 from abuse_private.rate_buckets where encode(client, 'escape') ~ '203\.0'), 'A-01: IP guardado só como hash');

-- A-01: volume global alto e telefone repetido viram revisão, não recusa
update public.order_settings set max_open_requests_per_day = 1;
set local role anon;
select pg_temp.ip('192.0.2.40');
select pg_temp.req('11974444444', 'Maria Teste') ->> 'code' as c1 \gset
select pg_temp.req('11974444444', 'Maria Teste') ->> 'code' as c2 \gset
select pg_temp.req('11974444444', 'maria teste ') ->> 'code' as c3 \gset
select pg_temp.ip('192.0.2.41');
select pg_temp.req('11974444444', 'Maria Teste') ->> 'code' as c4 \gset
select pg_temp.req('11974444444', 'Outra Pessoa') ->> 'code' as c5 \gset
select pg_temp.req('11974444444', 'Maria Teste') ->> 'code' as c6 \gset
select pg_temp.fails($$select pg_temp.req('11974444444', 'Maria Teste')$$, 'muitos pedidos hoje para este telefone', 'A-01: teto duro por telefone (6/dia) ainda recusa');
reset role;
select pg_temp.ok((select review_reason ~ 'volume' from public.orders where public_code = :'c1'), 'A-01: volume global alto aceita o pedido e marca para revisão');
select pg_temp.ok((select review_reason ~ 'telefone' from public.orders where public_code = :'c4'), 'A-01: 4º pedido do telefone no dia entra para revisão (não bloqueia a vítima)');
-- A-05: cliente recorrente
select pg_temp.ok((select count(distinct customer_id) from public.orders where public_code in (:'c1', :'c2', :'c3', :'c4', :'c6')) = 1, 'A-05: mesmo telefone + mesmo nome = mesmo cliente (maiúsculas/espaços ignorados)');
select pg_temp.ok((select customer_id from public.orders where public_code = :'c5') <> (select customer_id from public.orders where public_code = :'c1'), 'A-05: mesmo telefone com outro nome não é fundido automaticamente');

-- A-05: unificação manual auditada
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', true);
select (select customer_id from public.orders where public_code = :'c1') as keep, (select customer_id from public.orders where public_code = :'c5') as dup \gset
select pg_temp.fails(format('select public.admin_merge_customers(%L, %L, %L)', :'keep', :'keep', 'x x x'), 'dois cadastros', 'A-05: não unifica cadastro com ele mesmo');
select (public.admin_merge_customers(:'keep', :'dup', 'mesma cliente, nome digitado diferente') ->> 'orders')::int as moved \gset
select pg_temp.ok(:moved = 1, 'A-05: unificação informa encomendas do cadastro absorvido');
select pg_temp.fails(format('select public.admin_merge_customers(%L, %L, %L)', :'dup', :'keep', 'reverter'), 'já unificado', 'A-05: cadastro absorvido não vira principal (sem ciclos)');
select pg_temp.ok((select count(*) from public.customer_merges where merged_id = :'dup') = 1, 'A-05: unificação registrada em trilha append-only');
reset role;
set local role anon;
select pg_temp.fails(format('select public.admin_merge_customers(%L, %L, %L)', :'keep', :'dup', 'xxx'), 'permission denied', 'A-05: anônimo não unifica');
reset role;

-- A-09: search_path e CREATE em public
select pg_temp.ok(not has_schema_privilege('anon', 'public', 'create') and not has_schema_privilege('authenticated', 'public', 'create'), 'A-09: papéis da API não criam objetos em public');
select pg_temp.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.prosecdef and n.nspname = 'public' and p.proname in ('request_order','order_status_public','public_catalog','public_available_dates','is_admin','assert_admin')
    and coalesce(array_to_string(p.proconfig, ','), '') <> 'search_path=""'), 'A-09: RPCs públicas e checagem de admin com search_path vazio');
select pg_temp.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(p.proconfig) cfg,
    unnest(string_to_array(replace(substr(cfg, 13), ' ', ''), ',')) sch
  where p.prosecdef and cfg like 'search_path=%' and sch <> '""'
    and (has_schema_privilege('anon', sch, 'create') or has_schema_privilege('authenticated', sch, 'create'))), 'A-09: nenhuma função SECURITY DEFINER busca schema gravável pela API');
rollback;
