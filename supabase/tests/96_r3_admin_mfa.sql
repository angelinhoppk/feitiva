-- FEI-002-R3 · MFA de administradores exigida pelo banco quando ativada.
\set ON_ERROR_STOP on
begin;
create function pg_temp.ok(c boolean, m text) returns void language plpgsql as $$
begin if not coalesce(c,false) then raise exception 'FALHOU: %', m; end if; raise notice 'ok - %', m; end $$;
grant execute on all functions in schema pg_temp to authenticated;
insert into auth.users(id,email) values ('00000000-0000-0000-0000-0000000000aa','mfa@example.test');
insert into public.admin_users values ('00000000-0000-0000-0000-0000000000aa');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000aa',true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000aa","aal":"aal1"}',true);
select pg_temp.ok(public.is_admin(), 'MFA desligada (padrão): admin com senha continua entrando');
reset role;
update abuse_private.settings set require_admin_mfa = true;
set local role authenticated;
select pg_temp.ok(not public.is_admin(), 'MFA exigida: sessão aal1 (só senha) não é admin');
select pg_temp.ok((select count(*) from public.orders) = 0, 'MFA exigida: RLS esconde dados de sessão aal1');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000aa","aal":"aal2"}',true);
select pg_temp.ok(public.is_admin(), 'MFA exigida: sessão aal2 (TOTP verificado) é admin');
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000ab',true);
select pg_temp.ok(not public.is_admin(), 'aal2 de usuário que não é admin continua sem acesso');
rollback;
