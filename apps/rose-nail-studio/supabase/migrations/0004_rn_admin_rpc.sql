-- Rosé Nail Studio - dashboard RPCs (owner / staff). Re-runnable.
-- Every function checks the caller itself (SECURITY DEFINER) and raises 42501 when out of scope.
-- Staff scope = the professional linked to their login (rn_my_professional_id()). Owner = everything.

create or replace function rn_require_member() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not (rn_is_owner() or rn_is_staff()) then raise exception 'rn: not allowed' using errcode = '42501'; end if;
end $$;

create or replace function rn_require_owner() returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not rn_is_owner() then raise exception 'rn: owner only' using errcode = '42501'; end if;
end $$;

-- owner: any professional; staff: only their own
create or replace function rn_require_pro_scope(p_pro uuid) returns void language plpgsql stable security definer set search_path = public as $$
begin
  if rn_is_owner() then return; end if;
  if rn_is_staff() and p_pro is not null and p_pro = rn_my_professional_id() then return; end if;
  raise exception 'rn: outside your schedule' using errcode = '42501';
end $$;

-- ---------------------------------------------------------------- bookings
create or replace function rn_admin_create_booking(p_service uuid, p_professional uuid, p_start timestamptz, p_name text, p_phone text,
  p_email text default null, p_note text default null, p_force boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_phone text := rn_normalize_phone(p_phone); v_name text := btrim(coalesce(p_name, ''));
        v_email text := nullif(btrim(coalesce(p_email, '')), ''); v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform rn_require_pro_scope(p_professional);
  if p_force and not rn_is_owner() then raise exception 'rn: owner only' using errcode = '42501'; end if;
  if length(v_name) < 2 or length(v_name) > 80 then return jsonb_build_object('error', 'validation', 'field', 'name', 'message', 'Informe o nome (2 a 80 caracteres).'); end if;
  if v_phone is null then return jsonb_build_object('error', 'validation', 'field', 'phone', 'message', 'Informe um WhatsApp válido com DDD.'); end if;
  if v_email is not null and (v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254) then
    return jsonb_build_object('error', 'validation', 'field', 'email', 'message', 'E-mail inválido.'); end if;
  if v_note is not null and length(v_note) > 500 then return jsonb_build_object('error', 'validation', 'field', 'note', 'message', 'Observação muito longa (máximo 500 caracteres).'); end if;
  return rn_book_core(null, p_service, p_professional, p_start, v_name, v_phone, v_email, v_note, true, p_force);
end $$;

create or replace function rn_reschedule_appointment(p_appt uuid, p_new_start timestamptz, p_new_professional uuid default null, p_force boolean default false)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a rn_appointments%rowtype;
begin
  perform rn_require_member();
  select * into a from rn_appointments where id = p_appt;
  if not found then
    if rn_is_owner() then return jsonb_build_object('error', 'not_found', 'message', 'Agendamento não encontrado.'); end if;
    raise exception 'rn: outside your schedule' using errcode = '42501';
  end if;
  perform rn_require_pro_scope(a.professional_id);
  if p_new_professional is not null and p_new_professional <> a.professional_id then perform rn_require_owner(); end if;
  if p_force then perform rn_require_owner(); end if;
  return rn_move_appointment(p_appt, p_new_start, p_new_professional, true, p_force);
end $$;

-- Status changes. Validity of the transition is enforced by the rn_appointments_guard trigger (raises P0001);
-- reopening a terminal appointment (-> confirmed) is owner only and re-checks overlap through the exclusion constraint.
create or replace function rn_set_status(p_appt uuid, p_to rn_appt_status, p_reason text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a rn_appointments%rowtype; v_range tstzrange;
begin
  perform rn_require_member();
  select * into a from rn_appointments where id = p_appt for update;
  if not found then
    if rn_is_owner() then return jsonb_build_object('error', 'not_found', 'message', 'Agendamento não encontrado.'); end if;
    raise exception 'rn: outside your schedule' using errcode = '42501';
  end if;
  perform rn_require_pro_scope(a.professional_id);
  if a.status in ('completed','canceled','no_show') and p_to = 'confirmed' then
    perform rn_require_owner();
    perform set_config('rn.reopen', 'on', true);
  end if;
  begin
    update rn_appointments set status = p_to where id = p_appt;
  exception when exclusion_violation then
    perform set_config('rn.reopen', '', true);
    return rn_slot_taken(a.service_id, a.professional_id, a.start_at, a.block_range, array[a.professional_id], true, a.id);
  end;
  perform set_config('rn.reopen', '', true);
  return rn_booking_payload(p_appt, null, false);
end $$;

-- ---------------------------------------------------------------- blocking time
create or replace function rn_block_time(p_professional uuid, p_from timestamptz, p_to timestamptz, p_reason text default null, p_kind text default 'block')
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_aff int;
begin
  perform rn_require_member();
  if p_kind not in ('block','time_off','holiday','extra_work') then raise exception 'rn: invalid kind' using errcode = '22023'; end if;
  if p_from is null or p_to is null or p_to <= p_from then raise exception 'rn: invalid period' using errcode = '22023'; end if;
  if p_kind <> 'block' or p_professional is null then perform rn_require_owner(); end if;
  perform rn_require_pro_scope(p_professional);
  insert into rn_schedule_exceptions (professional_id, kind, period, reason, created_by)
    values (p_professional, p_kind, tstzrange(p_from, p_to, '[)'), nullif(btrim(coalesce(p_reason, '')), ''), auth.uid()) returning id into v_id;
  select count(*) into v_aff from rn_appointments a where a.status in ('pending','confirmed') and a.block_range && tstzrange(p_from, p_to, '[)')
     and (p_professional is null or a.professional_id = p_professional);
  return jsonb_build_object('id', v_id, 'affected_appointments', case when p_kind = 'extra_work' then 0 else v_aff end);
end $$;

create or replace function rn_unblock_time(p_id uuid) returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare e rn_schedule_exceptions%rowtype;
begin
  perform rn_require_member();
  select * into e from rn_schedule_exceptions where id = p_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  if e.kind <> 'block' or e.professional_id is null then perform rn_require_owner(); end if;
  perform rn_require_pro_scope(e.professional_id);
  delete from rn_schedule_exceptions where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- payments (manual records only; owner)
create or replace function rn_net_received(p_appt uuid) returns int language sql stable security definer set search_path = public as
$$ select coalesce(sum(case kind when 'payment' then amount_cents else -amount_cents end), 0)::int from rn_payments where appointment_id = p_appt and voided_at is null $$;

create or replace function rn_record_payment(p_appt uuid, p_kind rn_pay_kind, p_amount_cents int, p_method rn_pay_method, p_received_on date, p_note text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_id uuid; v_net int;
begin
  perform rn_require_owner();
  if p_amount_cents is null or p_amount_cents <= 0 then return jsonb_build_object('error', 'validation', 'field', 'amount', 'message', 'Informe um valor maior que zero.'); end if;
  if p_received_on is null then return jsonb_build_object('error', 'validation', 'field', 'received_on', 'message', 'Informe a data.'); end if;
  if not exists (select 1 from rn_appointments where id = p_appt) then return jsonb_build_object('error', 'not_found', 'message', 'Agendamento não encontrado.'); end if;
  perform pg_advisory_xact_lock(hashtextextended('rn_pay:' || p_appt::text, 0));
  if p_kind = 'refund' and p_amount_cents > rn_net_received(p_appt) then
    return jsonb_build_object('error', 'refund_exceeds', 'message', 'O estorno não pode ser maior que o valor recebido.'); end if;
  insert into rn_payments (appointment_id, kind, amount_cents, method, received_on, note, recorded_by)
    values (p_appt, p_kind, p_amount_cents, p_method, p_received_on, nullif(btrim(coalesce(p_note, '')), ''), auth.uid()) returning id into v_id;
  v_net := rn_net_received(p_appt);
  return jsonb_build_object('id', v_id, 'net_received_cents', v_net);
end $$;

create or replace function rn_void_payment(p_payment uuid, p_reason text) returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare p rn_payments%rowtype;
begin
  perform rn_require_owner();
  if length(btrim(coalesce(p_reason, ''))) < 3 then return jsonb_build_object('error', 'validation', 'field', 'reason', 'message', 'Informe o motivo da anulação.'); end if;
  select * into p from rn_payments where id = p_payment for update;
  if not found then return jsonb_build_object('error', 'not_found', 'message', 'Registro não encontrado.'); end if;
  if p.voided_at is not null then return jsonb_build_object('error', 'already_voided', 'message', 'Registro já anulado.'); end if;
  perform pg_advisory_xact_lock(hashtextextended('rn_pay:' || p.appointment_id::text, 0));
  if p.kind = 'payment' and rn_net_received(p.appointment_id) - p.amount_cents < 0 then
    return jsonb_build_object('error', 'refund_exceeds', 'message', 'Anule primeiro os estornos deste agendamento.'); end if;
  update rn_payments set voided_at = now(), void_reason = btrim(p_reason) where id = p_payment;
  return jsonb_build_object('ok', true, 'net_received_cents', rn_net_received(p.appointment_id));
end $$;

-- ---------------------------------------------------------------- services (owner)
create or replace function rn_upsert_category(p_id uuid, p_name text, p_sort int default 0) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare v uuid;
begin
  perform rn_require_owner();
  if p_id is null then insert into rn_service_categories (name, sort) values (btrim(p_name), coalesce(p_sort, 0)) returning id into v;
  else update rn_service_categories set name = btrim(p_name), sort = coalesce(p_sort, sort) where id = p_id returning id into v; end if;
  return v;
end $$;

-- p_data keys: category_id, name, description, duration_min, buffer_before_min, buffer_after_min, price_cents, price_is_from.
-- Existing appointments keep their snapshot; the result reports how many future ones the edit does NOT change.
create or replace function rn_upsert_service(p_id uuid, p_data jsonb, p_professional_ids uuid[] default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v uuid := p_id; v_future int;
begin
  perform rn_require_owner();
  if p_id is null then
    insert into rn_services (category_id, name, description, duration_min, buffer_before_min, buffer_after_min, price_cents, price_is_from, sort)
    values ((p_data ->> 'category_id')::uuid, btrim(p_data ->> 'name'), p_data ->> 'description', (p_data ->> 'duration_min')::int,
      coalesce((p_data ->> 'buffer_before_min')::int, 0), coalesce((p_data ->> 'buffer_after_min')::int, 0), (p_data ->> 'price_cents')::int,
      coalesce((p_data ->> 'price_is_from')::boolean, false), coalesce((select max(sort) + 1 from rn_services), 0))
    returning id into v;
  else
    update rn_services set
      category_id = coalesce((p_data ->> 'category_id')::uuid, category_id), name = coalesce(btrim(p_data ->> 'name'), name),
      description = case when p_data ? 'description' then p_data ->> 'description' else description end,
      duration_min = coalesce((p_data ->> 'duration_min')::int, duration_min),
      buffer_before_min = coalesce((p_data ->> 'buffer_before_min')::int, buffer_before_min),
      buffer_after_min = coalesce((p_data ->> 'buffer_after_min')::int, buffer_after_min),
      price_cents = coalesce((p_data ->> 'price_cents')::int, price_cents),
      price_is_from = coalesce((p_data ->> 'price_is_from')::boolean, price_is_from)
     where id = p_id;
    if not found then return jsonb_build_object('error', 'not_found', 'message', 'Serviço não encontrado.'); end if;
  end if;
  if p_professional_ids is not null then
    delete from rn_professional_services where service_id = v and professional_id <> all (p_professional_ids);
    insert into rn_professional_services (professional_id, service_id) select u, v from unnest(p_professional_ids) u on conflict do nothing;
  end if;
  select count(*) into v_future from rn_appointments where service_id = v and status in ('pending','confirmed') and start_at > now();
  return jsonb_build_object('id', v, 'future_appointments_keeping_snapshot', v_future);
end $$;

create or replace function rn_reorder_services(p_ids uuid[]) returns int language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  perform rn_require_owner();
  update rn_services s set sort = o.ord from unnest(p_ids) with ordinality as o(id, ord) where s.id = o.id;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function rn_archive_service(p_id uuid, p_archived boolean default true) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
begin
  perform rn_require_owner();
  update rn_services set archived_at = case when p_archived then coalesce(archived_at, now()) else null end where id = p_id;
  if not found then return jsonb_build_object('error', 'not_found', 'message', 'Serviço não encontrado.'); end if;
  return jsonb_build_object('ok', true, 'future_appointments_unchanged',
    (select count(*) from rn_appointments where service_id = p_id and status in ('pending','confirmed') and start_at > now()));
end $$;

-- ---------------------------------------------------------------- weekly hours (owner)
-- p_rows: [{weekday, starts:'09:00', ends:'18:00', kind:'work'|'break'}]. Replaces all rules of the professional and returns
-- how many future pending/confirmed appointments no longer fit the new schedule (they are kept, the owner decides).
create or replace function rn_set_work_rules(p_pro uuid, p_rows jsonb) returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare r jsonb; a record; v_aff int := 0; v_n int := 0;
begin
  perform rn_require_owner();
  if not exists (select 1 from rn_professionals where id = p_pro) then return jsonb_build_object('error', 'not_found', 'message', 'Profissional não encontrada.'); end if;
  delete from rn_work_rules where professional_id = p_pro;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    insert into rn_work_rules (professional_id, weekday, starts, ends, kind, valid_from)
      values (p_pro, (r ->> 'weekday')::smallint, (r ->> 'starts')::time, (r ->> 'ends')::time, coalesce(r ->> 'kind', 'work'), date '2000-01-01');
    v_n := v_n + 1;
  end loop;
  for a in select id, start_at, block_range from rn_appointments where professional_id = p_pro and status in ('pending','confirmed') and start_at > now() loop
    if not (rn_pro_free(p_pro, (a.start_at at time zone rn_tz())::date, a.id) @> a.block_range) then v_aff := v_aff + 1; end if;
  end loop;
  return jsonb_build_object('rules', v_n, 'affected_future_appointments', v_aff);
end $$;

-- ---------------------------------------------------------------- privileges
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('rn_require_member','rn_require_owner','rn_require_pro_scope','rn_admin_create_booking',
             'rn_reschedule_appointment','rn_set_status','rn_block_time','rn_unblock_time','rn_net_received','rn_record_payment','rn_void_payment',
             'rn_upsert_category','rn_upsert_service','rn_reorder_services','rn_archive_service','rn_set_work_rules') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;
grant execute on function
  rn_admin_create_booking(uuid, uuid, timestamptz, text, text, text, text, boolean),
  rn_reschedule_appointment(uuid, timestamptz, uuid, boolean), rn_set_status(uuid, rn_appt_status, text),
  rn_block_time(uuid, timestamptz, timestamptz, text, text), rn_unblock_time(uuid),
  rn_record_payment(uuid, rn_pay_kind, int, rn_pay_method, date, text), rn_void_payment(uuid, text),
  rn_upsert_category(uuid, text, int), rn_upsert_service(uuid, jsonb, uuid[]), rn_reorder_services(uuid[]),
  rn_archive_service(uuid, boolean), rn_set_work_rules(uuid, jsonb) to authenticated;
