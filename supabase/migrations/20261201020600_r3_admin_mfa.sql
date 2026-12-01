-- FEI-002-R3 · MFA de administradores exigível pelo banco (desligado por padrão até todos os admins ativarem).
-- Com require_admin_mfa = true, is_admin() só é verdadeiro para sessões aal2 (TOTP verificado) — vale para todas as RPCs e políticas RLS.
alter table abuse_private.settings add column require_admin_mfa boolean not null default false;

create or replace function public.is_admin()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare claims json; need_mfa boolean;
begin
  if not exists (select 1 from public.admin_users a where a.user_id = auth.uid()) then return false; end if;
  select s.require_admin_mfa into need_mfa from abuse_private.settings s;
  if not coalesce(need_mfa, false) then return true; end if;
  begin claims := nullif(current_setting('request.jwt.claims', true), '')::json; exception when others then claims := null; end;
  return coalesce(claims ->> 'aal', '') = 'aal2';
end $$;
