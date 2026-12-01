-- FEI-002-C: resposta perdida, duplo envio e alteração de payload com a mesma chave.
\set ON_ERROR_STOP on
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
grant execute on all functions in schema pg_temp to anon;
set role anon;
do $$
declare d date := current_date + 10; p jsonb; r1 jsonb; r2 jsonb;
begin
  while extract(isodow from d) = 1 loop d := d + 1; end loop;
  perform pg_temp.ok(d = any(public.public_available_dates('rose-chantilly')), 'data com capacidade retornada pelo catálogo');
  perform pg_temp.ok(cardinality(public.public_available_dates('produto-ausente')) = 0
    and cardinality(public.public_available_dates('rose-chantilly', array[gen_random_uuid()])) = 0,
    'produto ausente ou opção incompatível não retorna datas');
  p := jsonb_build_object('idempotencyKey', 'aaaaaaaa-0000-4000-8000-000000000001', 'trackingSecret', 'Zr3sq_kP-9vYc2LmQx7tWb4n',
       'name', 'Cliente C', 'phone', '11944443333', 'date', d, 'fulfillment', 'retirada', 'items', jsonb_build_array(jsonb_build_object('slug', 'rose-chantilly', 'qty', 1)));
  perform pg_temp.fails(format('select public.request_order(%L)', p - 'trackingSecret'), 'trackingSecret', 'sem segredo de acompanhamento é recusado');
  perform pg_temp.fails(format('select public.request_order(%L)', p || '{"trackingSecret":"curto"}'), 'trackingSecret', 'segredo curto é recusado');
  perform pg_temp.fails(format('select public.request_order(%L)', p || '{"trackingSecret":"tem espaço e acentuação ção"}'), 'trackingSecret', 'segredo fora do alfabeto é recusado');
  r1 := public.request_order(p);                       -- 1º envio: a resposta "se perde"
  r2 := public.request_order(p);                       -- cliente reenvia exatamente o mesmo
  perform pg_temp.ok(r2->>'code' = r1->>'code' and (r2->>'duplicate')::boolean, 'resposta perdida: reenvio igual devolve o mesmo código');
  perform pg_temp.ok(public.order_status_public(r2->>'code', 'Zr3sq_kP-9vYc2LmQx7tWb4n')->>'status' = 'solicitado', 'após resposta perdida o acompanhamento funciona com o segredo do cliente');
  perform pg_temp.ok(public.order_status_public(r2->>'code', null) is null and public.order_status_public(r2->>'code', 'Zr3sq_kP-9vYc2LmQx7tWb4X') is null, 'segredo nulo ou diferente não acompanha');
  perform pg_temp.ok(public.order_status_public(r2->>'code', repeat('a', 129)) is null
    and public.order_status_public(repeat('a', 65), 'Zr3sq_kP-9vYc2LmQx7tWb4n') is null,
    'RPC pública conserva resposta vazia para valores acima dos limites');
  perform pg_temp.fails(format('select public.request_order(%L)', p || '{"notes":"mudei o pedido"}'), 'já foi usada com outros dados', 'mesma chave com conteúdo diferente é recusada');
  perform pg_temp.fails(format('select public.request_order(%L)', p || '{"trackingSecret":"OutroSegredoQualquer_123"}'), 'já foi usada com outros dados', 'mesma chave com outro segredo é recusada');
  perform pg_temp.ok(r1::text !~ 'Zr3sq' and r2::text !~ 'Zr3sq', 'segredo nunca volta na resposta');
end $$;
reset role;
select pg_temp.ok((select count(*) from public.orders where idempotency_key = 'aaaaaaaa-0000-4000-8000-000000000001') = 1, 'duplo envio sequencial: 1 encomenda');
select pg_temp.ok(not exists (select 1 from public.order_events where note ~ 'Zr3sq') and not exists (select 1 from public.orders where notes ~ 'Zr3sq'), 'segredo não aparece em eventos nem notas');
select pg_temp.ok((select octet_length(request_hash) = 32 and octet_length(tracking_token_hash) = 32 from public.orders where idempotency_key = 'aaaaaaaa-0000-4000-8000-000000000001'), 'banco guarda só hashes SHA-256 (segredo e conteúdo)');
