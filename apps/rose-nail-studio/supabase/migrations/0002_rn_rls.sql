-- Rosé Nail Studio - RLS policies, per-table grants, storage bucket. Re-runnable.
-- Only rn_ tables are touched. No blanket revoke on schemas/other tables.
-- anon gets NO table access at all: public data flows through the rn_public_* / booking RPCs (0003).
-- Direct writes to appointments/payments are not granted to anyone: they go through RPCs that keep invariants.

alter table rn_schedule_exceptions alter column created_by set default auth.uid();

-- ---------------------------------------------------------------- function privileges
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('rn_is_owner','rn_is_staff','rn_my_professional_id','rn_normalize_phone',
             'rn_tz','rn_actor_kind','rn_appointments_guard','rn_appointments_log','rn_audit') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;
grant execute on function rn_is_owner(), rn_is_staff(), rn_my_professional_id() to authenticated;

-- ---------------------------------------------------------------- customer guard
-- Staff may only edit `notes`; owners and definer RPCs may edit everything.
create or replace function rn_customers_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and not rn_is_owner() then
    if (new.name, new.phone_e164, new.email, new.is_sample, new.created_at)
       is distinct from (old.name, old.phone_e164, old.email, old.is_sample, old.created_at) then
      raise exception 'rn: staff can only edit customer notes' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke all on function rn_customers_guard() from public, anon, authenticated;
drop trigger if exists rn_customers_guard on rn_customers;
create trigger rn_customers_guard before update on rn_customers for each row execute function rn_customers_guard();

-- ---------------------------------------------------------------- grants (explicit, per table)
do $$ declare t text; begin
  foreach t in array array['rn_studio','rn_studio_hours','rn_members','rn_professionals','rn_service_categories','rn_services',
    'rn_professional_services','rn_work_rules','rn_schedule_exceptions','rn_customers','rn_appointments','rn_appointment_events',
    'rn_gallery_items','rn_payments','rn_booking_attempts','rn_audit_log','rn_idempotency_results'] loop
    execute format('revoke all on table %I from public, anon, authenticated', t);
  end loop;
end $$;
grant select, update on rn_studio to authenticated;
grant select, insert, update, delete on rn_studio_hours, rn_members, rn_professionals, rn_service_categories, rn_services,
  rn_professional_services, rn_work_rules, rn_schedule_exceptions, rn_gallery_items to authenticated;
grant select, insert, update on rn_customers to authenticated;
grant select on rn_appointments, rn_appointment_events, rn_payments, rn_booking_attempts, rn_audit_log to authenticated;
-- rn_idempotency_results: no grants (holds plaintext manage tokens for 24h; definer RPCs only)

-- ---------------------------------------------------------------- policies
-- Pattern: owner = full, staff = narrow read (and block own time). All names start with rn_.
do $$ declare r record; begin
  for r in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public' and policyname like 'rn\_%' loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

-- studio / hours
create policy rn_studio_select on rn_studio for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_studio_update on rn_studio for update to authenticated using (rn_is_owner()) with check (rn_is_owner());
create policy rn_studio_hours_select on rn_studio_hours for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_studio_hours_owner on rn_studio_hours for all to authenticated using (rn_is_owner()) with check (rn_is_owner());

-- members: staff reads only their own row
create policy rn_members_select on rn_members for select to authenticated using (user_id = auth.uid() or rn_is_owner());
create policy rn_members_owner on rn_members for all to authenticated using (rn_is_owner()) with check (rn_is_owner());

-- catalog + team + rules: members read, owner writes
create policy rn_professionals_select on rn_professionals for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_professionals_owner on rn_professionals for all to authenticated using (rn_is_owner()) with check (rn_is_owner());
create policy rn_categories_select on rn_service_categories for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_categories_owner on rn_service_categories for all to authenticated using (rn_is_owner()) with check (rn_is_owner());
create policy rn_services_select on rn_services for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_services_owner on rn_services for all to authenticated using (rn_is_owner()) with check (rn_is_owner());
create policy rn_prof_services_select on rn_professional_services for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_prof_services_owner on rn_professional_services for all to authenticated using (rn_is_owner()) with check (rn_is_owner());
create policy rn_work_rules_select on rn_work_rules for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_work_rules_owner on rn_work_rules for all to authenticated using (rn_is_owner()) with check (rn_is_owner());

-- exceptions: staff may add/remove `block` entries for their own professional only
create policy rn_exceptions_select on rn_schedule_exceptions for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_exceptions_owner on rn_schedule_exceptions for all to authenticated using (rn_is_owner()) with check (rn_is_owner());
create policy rn_exceptions_staff_insert on rn_schedule_exceptions for insert to authenticated
  with check (rn_is_staff() and kind = 'block' and professional_id is not null and professional_id = rn_my_professional_id());
create policy rn_exceptions_staff_delete on rn_schedule_exceptions for delete to authenticated
  using (rn_is_staff() and kind = 'block' and professional_id = rn_my_professional_id());

-- customers: owner all; staff only customers who have an appointment with them (notes edit only, see trigger)
create policy rn_customers_owner on rn_customers for all to authenticated using (rn_is_owner()) with check (rn_is_owner());
create policy rn_customers_staff_select on rn_customers for select to authenticated using (
  rn_is_staff() and exists (select 1 from rn_appointments a where a.customer_id = rn_customers.id and a.professional_id = rn_my_professional_id()));
create policy rn_customers_staff_update on rn_customers for update to authenticated
  using (rn_is_staff() and exists (select 1 from rn_appointments a where a.customer_id = rn_customers.id and a.professional_id = rn_my_professional_id()))
  with check (rn_is_staff());

-- appointments + history: owner reads all, staff reads own professional's. Writes: RPC only.
create policy rn_appointments_select on rn_appointments for select to authenticated using (
  rn_is_owner() or (rn_is_staff() and professional_id = rn_my_professional_id()));
create policy rn_events_select on rn_appointment_events for select to authenticated using (
  rn_is_owner() or (rn_is_staff() and exists (select 1 from rn_appointments a where a.id = appointment_id and a.professional_id = rn_my_professional_id())));

-- finance / audit / abuse log: owner only
create policy rn_payments_select on rn_payments for select to authenticated using (rn_is_owner());
create policy rn_audit_select on rn_audit_log for select to authenticated using (rn_is_owner());
create policy rn_attempts_select on rn_booking_attempts for select to authenticated using (rn_is_owner());

-- gallery: members read all, owner writes (public sees only visible items through rn_public_gallery())
create policy rn_gallery_select on rn_gallery_items for select to authenticated using (rn_is_owner() or rn_is_staff());
create policy rn_gallery_owner on rn_gallery_items for all to authenticated using (rn_is_owner()) with check (rn_is_owner());

-- ---------------------------------------------------------------- storage bucket rn-gallery
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rn-gallery', 'rn-gallery', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists rn_gallery_owner_select on storage.objects;
drop policy if exists rn_gallery_owner_insert on storage.objects;
drop policy if exists rn_gallery_owner_update on storage.objects;
drop policy if exists rn_gallery_owner_delete on storage.objects;
-- Public bucket: object URLs are readable by anyone without a policy; listing/writing is owner-only.
create policy rn_gallery_owner_select on storage.objects for select to authenticated using (bucket_id = 'rn-gallery' and rn_is_owner());
create policy rn_gallery_owner_insert on storage.objects for insert to authenticated with check (bucket_id = 'rn-gallery' and rn_is_owner());
create policy rn_gallery_owner_update on storage.objects for update to authenticated using (bucket_id = 'rn-gallery' and rn_is_owner()) with check (bucket_id = 'rn-gallery' and rn_is_owner());
create policy rn_gallery_owner_delete on storage.objects for delete to authenticated using (bucket_id = 'rn-gallery' and rn_is_owner());
