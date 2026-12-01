-- FEI-002-R3 · Gateway com CAPTCHA: com require_gateway, só pedidos assinados pela Edge Function passam (inclusive RPC direta).
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALHOU: %', m; end if; raise notice 'ok - %', m; end $$;
create function pg_temp.fails(q text, pat text, m text) returns void language plpgsql as $$
begin begin execute q; exception when others then
  if sqlerrm ~* pat then raise notice 'ok - %', m; return; end if; raise exception 'FALHOU: % (%)', m, sqlerrm; end;
  raise exception 'FALHOU: % (não deu erro)', m; end $$;
-- assina como a Edge Function (segredo de teste, só nesta transação)
create function pg_temp.sign(k text, ip text, age integer default 0, secret text default 'segredo-de-teste-do-gateway-0123456789') returns void language sql as $$
  select set_config('request.headers', json_build_object('x-forwarded-for', '10.9.9.9', 'x-mr-gw-ts', (extract(epoch from now())::bigint - age)::text,
    'x-mr-gw-ip', ip, 'x-mr-gw-key', k, 'x-mr-gw-sig',
    encode(extensions.hmac((extract(epoch from now())::bigint - age)::text || '|' || ip || '|' || k, secret, 'sha256'), 'hex'))::text, true) $$;
select format('create function pg_temp.req(k uuid) returns jsonb language sql as $f$ select public.request_order(jsonb_build_object(%L, k, %L, %L, %L, %L, %L, %L, %L, %L::date, %L, %L, %L, jsonb_build_array(jsonb_build_object(%L, %L, %L, 1)))) $f$',
  'idempotencyKey', 'trackingSecret', 'segredo_gateway_teste_0001', 'name', 'Cliente Gateway', 'phone', '11986660000', 'date',
  (select min(day) from public.capacity_days where day >= current_date + 6 and capacity_units > 0), 'fulfillment', 'retirada', 'items', 'slug', 'framboesa-real', 'qty') \gexec
grant execute on all functions in schema pg_temp to anon;
delete from abuse_private.rate_buckets;
update abuse_private.settings set require_gateway = true, order_per_hour = 5;

set local role anon;
select pg_temp.fails($$select pg_temp.req(gen_random_uuid())$$, 'não configurado', 'gateway ativo sem segredo configurado recusa (fail-closed)');
reset role;
insert into abuse_private.gateway_secret (secret) values ('segredo-de-teste-do-gateway-0123456789');
set local role anon;
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.50"}', true);
select pg_temp.fails($$select pg_temp.req(gen_random_uuid())$$, 'anti-robô', 'RPC chamada direto, sem assinatura, é recusada');
select gen_random_uuid() as k \gset
select pg_temp.sign(:'k', '198.51.100.7');
select pg_temp.ok(pg_temp.req(:'k') ? 'code', 'pedido assinado pela Edge Function é aceito');
select pg_temp.sign(:'k', '198.51.100.7', 0, 'segredo-errado-0000000000000000000000');
select pg_temp.fails(format('select pg_temp.req(%L)', :'k'), 'anti-robô', 'assinatura com segredo errado é recusada');
select pg_temp.sign(:'k', '198.51.100.7', 120);
select pg_temp.fails(format('select pg_temp.req(%L)', :'k'), 'anti-robô', 'assinatura vencida (> 60 s) é recusada');
select pg_temp.sign(:'k', '198.51.100.7');
select pg_temp.fails($$select pg_temp.req(gen_random_uuid())$$, 'anti-robô', 'assinatura de outro pedido (outra idempotencyKey) é recusada');
select pg_temp.ok((pg_temp.req(:'k') ->> 'duplicate')::boolean, 'reuso da mesma assinatura só devolve o mesmo pedido (idempotente)');
select pg_temp.ok(jsonb_array_length(public.public_catalog()) > 0, 'leituras públicas continuam sem gateway');
reset role;
select pg_temp.ok(exists (select 1 from abuse_private.rate_buckets where client = extensions.digest('mr-client:198.51.100.7', 'sha256') and scope = 'order_hour'),
  'limite por cliente usa o IP assinado, não o cabeçalho forjável');
update abuse_private.settings set require_gateway = false;
set local role anon;
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.51"}', true);
select pg_temp.ok(pg_temp.req(gen_random_uuid()) ? 'code', 'com o gateway desligado (padrão), o fluxo atual continua');
rollback;
