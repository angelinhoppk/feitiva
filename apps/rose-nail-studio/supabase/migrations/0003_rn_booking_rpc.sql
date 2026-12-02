-- Rosé Nail Studio - availability, booking and token RPCs. Re-runnable.
-- Public entry points are SECURITY DEFINER, search_path pinned, and the ONLY way anon touches data.
-- Errors are returned as jsonb {error, message, ...} (HTTP 200) so the client can keep form state;
-- authorization failures raise 42501.

-- ---------------------------------------------------------------- internal: free time of one professional on one local day
-- Free = (work rules ∩ studio hours + extra_work) - breaks - blocks/time_off/holidays - pending/confirmed appointments.
create or replace function rn_pro_free(p_pro uuid, p_day date, p_ignore uuid default null)
returns tstzmultirange language plpgsql stable set search_path = public as $$
declare
  tz text := rn_tz(); wd int := extract(dow from p_day)::int;
  v_day tstzrange := tstzrange(p_day::timestamp at time zone tz, (p_day + 1)::timestamp at time zone tz, '[)');
  v_work tstzmultirange; v_hours tstzmultirange; v_extra tstzmultirange; v_busy tstzmultirange;
begin
  select coalesce(range_agg(tstzrange((p_day + w.starts) at time zone tz, (p_day + w.ends) at time zone tz, '[)')), '{}'::tstzmultirange)
    into v_work from rn_work_rules w
   where w.professional_id = p_pro and w.weekday = wd and w.kind = 'work' and w.valid_from <= p_day and (w.valid_to is null or w.valid_to >= p_day);
  select coalesce(range_agg(tstzrange((p_day + h.opens) at time zone tz, (p_day + h.closes) at time zone tz, '[)')), '{}'::tstzmultirange)
    into v_hours from rn_studio_hours h where h.weekday = wd;
  select coalesce(range_agg(e.period), '{}'::tstzmultirange) into v_extra from rn_schedule_exceptions e
   where e.kind = 'extra_work' and (e.professional_id = p_pro or e.professional_id is null) and e.period && v_day;
  v_work := (v_work * v_hours) + (v_extra * tstzmultirange(v_day));

  select coalesce(range_agg(tstzrange((p_day + w.starts) at time zone tz, (p_day + w.ends) at time zone tz, '[)')), '{}'::tstzmultirange)
    into v_busy from rn_work_rules w
   where w.professional_id = p_pro and w.weekday = wd and w.kind = 'break' and w.valid_from <= p_day and (w.valid_to is null or w.valid_to >= p_day);
  v_busy := v_busy + (select coalesce(range_agg(e.period), '{}'::tstzmultirange) from rn_schedule_exceptions e
                       where e.kind in ('block','time_off','holiday') and (e.professional_id = p_pro or e.professional_id is null) and e.period && v_day);
  v_busy := v_busy + (select coalesce(range_agg(a.block_range), '{}'::tstzmultirange) from rn_appointments a
                       where a.professional_id = p_pro and a.status in ('pending','confirmed') and a.block_range && v_day
                         and (p_ignore is null or a.id <> p_ignore));
  return (v_work - v_busy) * tstzmultirange(v_day);
end $$;

create or replace function rn_slot_is_free(p_pro uuid, p_start timestamptz, p_range tstzrange, p_ignore uuid default null)
returns boolean language sql stable set search_path = public as
$$ select rn_pro_free(p_pro, (p_start at time zone rn_tz())::date, p_ignore) @> p_range $$;

-- Candidate starts on the studio clock grid (minutes since local midnight multiple of slot_step_min), so a slot keeps
-- the same time when a neighbouring appointment is canceled. Lead time is NOT applied here (see rn_get_availability).
create or replace function rn_slots_raw(p_service uuid, p_professional uuid, p_from date, p_to date, p_ignore uuid default null)
returns table (slot_start timestamptz, pro_id uuid) language plpgsql stable set search_path = public as $$
declare
  s rn_services%rowtype; st rn_studio%rowtype; tz text := rn_tz();
  d date; pr uuid; rng tstzrange; d0 bigint; step bigint; first_s bigint; last_s bigint;
begin
  select * into s from rn_services where id = p_service and archived_at is null;
  if not found then return; end if;
  select * into st from rn_studio where id = 1;
  step := st.slot_step_min * 60;
  for d in select g::date from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g loop
    d0 := extract(epoch from (d::timestamp at time zone tz))::bigint;
    for pr in select p.id from rn_professionals p
                join rn_professional_services ps on ps.professional_id = p.id and ps.service_id = p_service
               where p.active and (p_professional is null or p.id = p_professional) order by p.sort, p.id loop
      for rng in select r from unnest(rn_pro_free(pr, d, p_ignore)) r loop
        first_s := d0 + ceil((ceil(extract(epoch from lower(rng)))::bigint + s.buffer_before_min * 60 - d0)::numeric / step)::bigint * step;
        last_s := floor(extract(epoch from upper(rng)))::bigint - (s.duration_min + s.buffer_after_min) * 60;
        slot_start := null;
        return query select to_timestamp(g::double precision), pr from generate_series(first_s, last_s, step) g;
      end loop;
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------- public: availability
create or replace function rn_get_availability(p_service uuid, p_professional uuid, p_from date, p_to date)
returns table (slot_start timestamptz, professional_ids uuid[]) language plpgsql stable security definer set search_path = public as $$
declare st rn_studio%rowtype; today date; v_from date; v_to date;
begin
  select * into st from rn_studio where id = 1;
  today := (now() at time zone st.timezone)::date;
  v_from := greatest(p_from, today);
  v_to := least(p_to, today + st.horizon_days, v_from + 13);     -- horizon + max 14 days per call
  if v_to < v_from then return; end if;
  return query
    select r.slot_start, array_agg(r.pro_id order by p.sort, p.id)
      from rn_slots_raw(p_service, p_professional, v_from, v_to) r join rn_professionals p on p.id = r.pro_id
     where r.slot_start >= now() + make_interval(mins => st.min_lead_min)
     group by r.slot_start order by r.slot_start;
end $$;

-- ---------------------------------------------------------------- internal helpers
create or replace function rn_new_token() returns text language sql volatile set search_path = public as
$$ select translate(encode(decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex'), 'base64'), '+/=', '-_') $$;

create or replace function rn_token_hash(p_token text) returns bytea language sql immutable as
$$ select sha256(convert_to(coalesce(p_token, ''), 'UTF8')) $$;

create or replace function rn_booking_payload(p_appt uuid, p_token text, p_replay boolean default false)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('appointment_id', a.id, 'status', a.status, 'manage_token', p_token, 'replay', p_replay,
    'start_at', a.start_at, 'end_at', a.end_at, 'timezone', st.timezone, 'service_name', a.service_name,
    'quoted_price_cents', a.quoted_price_cents, 'price_is_from', a.price_is_from, 'professional_name', p.name,
    'any_professional', a.any_professional, 'studio_name', st.name, 'studio_address', st.address,
    'cancel_window_h', st.cancel_window_h, 'reschedule_window_h', st.reschedule_window_h,
    'approval_mode', st.approval_mode, 'is_sample', a.is_sample or st.is_sample)
  from rn_appointments a join rn_professionals p on p.id = a.professional_id, rn_studio st
  where a.id = p_appt and st.id = 1 $$;

-- nearest free alternatives (same service, same professional choice), closest to the requested time first
create or replace function rn_alternatives(p_service uuid, p_professional uuid, p_start timestamptz, p_ignore uuid default null)
returns jsonb language plpgsql stable set search_path = public as $$
declare tz text := rn_tz(); d date := (p_start at time zone rn_tz())::date; st rn_studio%rowtype; out jsonb;
begin
  select * into st from rn_studio where id = 1;
  select coalesce(jsonb_agg(jsonb_build_object('start', x.slot_start, 'professional_ids', x.ids) order by abs(extract(epoch from x.slot_start - p_start)), x.slot_start), '[]'::jsonb)
    into out from (
      select r.slot_start, array_agg(r.pro_id order by p.sort, p.id) ids
        from rn_slots_raw(p_service, p_professional, greatest(d - 1, (now() at time zone tz)::date), d + 6, p_ignore) r
        join rn_professionals p on p.id = r.pro_id
       where r.slot_start >= now() + make_interval(mins => st.min_lead_min) and r.slot_start <> p_start
         and r.slot_start <= now() + make_interval(days => st.horizon_days)
       group by r.slot_start
       order by abs(extract(epoch from r.slot_start - p_start)), r.slot_start limit 6) x;
  return out;
end $$;

create or replace function rn_slot_taken(p_service uuid, p_professional uuid, p_start timestamptz, p_range tstzrange, p_pros uuid[], p_admin boolean, p_ignore uuid default null)
returns jsonb language plpgsql stable set search_path = public as $$
declare c record; tz text := rn_tz(); res jsonb;
begin
  res := jsonb_build_object('error', 'slot_taken',
    'message', 'Esse horário acabou de ser ocupado. Escolha outro horário disponível.',
    'alternatives', rn_alternatives(p_service, p_professional, p_start, p_ignore));
  if p_admin then
    select a.start_at, cu.name into c from rn_appointments a join rn_customers cu on cu.id = a.customer_id
     where a.professional_id = any (p_pros) and a.status in ('pending','confirmed') and a.block_range && p_range
       and (p_ignore is null or a.id <> p_ignore) order by a.start_at limit 1;
    if found then
      res := res || jsonb_build_object('message', format('Esse horário já está ocupado por %s (%s)', c.name, to_char(c.start_at at time zone tz, 'HH24:MI')),
        'conflict', jsonb_build_object('customer_name', c.name, 'start_at', c.start_at));
    else
      res := res || jsonb_build_object('error', 'unavailable', 'message', 'Fora do horário de atendimento ou bloqueado para esta profissional.');
    end if;
  end if;
  return res;
end $$;

-- ---------------------------------------------------------------- internal: booking core (shared by public + dashboard)
create or replace function rn_book_core(p_key uuid, p_service uuid, p_professional uuid, p_start timestamptz,
  p_name text, p_phone text, p_email text, p_note text, p_admin boolean, p_force boolean default false)
returns jsonb language plpgsql volatile set search_path = public as $$
declare
  s rn_services%rowtype; st rn_studio%rowtype; tz text; v_end timestamptz; v_range tstzrange; v_day date;
  v_pros uuid[]; v_elig uuid[]; v_pro uuid; v_cust uuid; v_appt uuid; v_token text; v_status rn_appt_status; v_rep record; v_mod int;
begin
  select * into s from rn_services where id = p_service and archived_at is null;
  if not found then return jsonb_build_object('error', 'service_unavailable', 'message', 'Serviço indisponível.'); end if;
  select * into st from rn_studio where id = 1;
  tz := st.timezone; v_end := p_start + make_interval(mins => s.duration_min);
  v_range := tstzrange(p_start - make_interval(mins => s.buffer_before_min), v_end + make_interval(mins => s.buffer_after_min), '[)');
  v_day := (p_start at time zone tz)::date;

  if not p_admin then
    v_mod := (extract(hour from p_start at time zone tz) * 60 + extract(minute from p_start at time zone tz))::int;
    if extract(second from p_start) <> 0 or v_mod % st.slot_step_min <> 0 then
      return jsonb_build_object('error', 'invalid_slot', 'message', 'Horário inválido.'); end if;
    if p_start < now() + make_interval(mins => st.min_lead_min) then
      return jsonb_build_object('error', 'too_soon', 'message', 'Este horário exige mais antecedência. Escolha outro.'); end if;
    if v_day > (now() at time zone tz)::date + st.horizon_days then
      return jsonb_build_object('error', 'too_far', 'message', 'Este horário está além do período de agendamento.'); end if;
  end if;

  -- eligible professionals; "Qualquer profissional" rule: fewest pending+confirmed minutes booked that local day,
  -- then lowest sort, then id.
  select coalesce(array_agg(p.id order by p.id), '{}') into v_elig from rn_professionals p
    join rn_professional_services ps on ps.professional_id = p.id and ps.service_id = p_service
   where p.active and (p_professional is null or p.id = p_professional);
  -- Serialize competing bookings per professional (locks taken in id order: no lock-order deadlock). Without this two
  -- overlapping inserts can deadlock on the exclusion constraint instead of one cleanly losing.
  for v_pro in select u from unnest(v_elig) u order by u loop
    perform pg_advisory_xact_lock(hashtextextended('rn_pro:' || v_pro::text, 0));
  end loop;
  if p_key is not null then   -- an identical retry that was waiting on the lock: return the first result
    select r.appointment_id, r.token into v_rep from rn_idempotency_results r where r.key = p_key;
    if found then return rn_booking_payload(v_rep.appointment_id, v_rep.token, true); end if;
  end if;
  select coalesce(array_agg(x.id order by x.booked, x.sort, x.id), '{}') into v_pros from (
    select p.id, p.sort,
      case when p_professional is null then
        coalesce((select sum(a.duration_min) from rn_appointments a where a.professional_id = p.id and a.status in ('pending','confirmed')
                   and (a.start_at at time zone tz)::date = v_day), 0) else 0 end booked
      from rn_professionals p where p.id = any (v_elig)) x;
  if cardinality(v_pros) = 0 then
    return jsonb_build_object('error', 'professional_unavailable', 'message', 'Profissional indisponível para este serviço.'); end if;

  v_status := case when p_admin or st.approval_mode = 'auto' then 'confirmed' else 'pending' end;
  v_token := case when p_admin then null else rn_new_token() end;

  foreach v_pro in array v_pros loop
    if not (p_force or rn_slot_is_free(v_pro, p_start, v_range)) then continue; end if;
    begin
      insert into rn_customers (name, phone_e164, email) values (p_name, p_phone, p_email)
        on conflict (phone_e164) do update set email = coalesce(rn_customers.email, excluded.email)
        returning id into v_cust;
      insert into rn_appointments (customer_id, professional_id, service_id, service_name, duration_min, buffer_before_min, buffer_after_min,
          quoted_price_cents, price_is_from, start_at, end_at, status, source, any_professional, idempotency_key, manage_token_hash, customer_note)
        values (v_cust, v_pro, s.id, s.name, s.duration_min, s.buffer_before_min, s.buffer_after_min, s.price_cents, s.price_is_from,
          p_start, v_end, v_status, case when p_admin then 'dashboard' else 'public' end, p_professional is null, p_key,
          case when v_token is null then null else rn_token_hash(v_token) end, p_note)
        returning id into v_appt;
      if v_token is not null and p_key is not null then
        insert into rn_idempotency_results (key, appointment_id, token) values (p_key, v_appt, v_token);
      end if;
      return rn_booking_payload(v_appt, v_token, false);
    exception when exclusion_violation or unique_violation then
      -- identical retry racing the first request: hand back the first result
      if p_key is not null then
        select r.appointment_id, r.token into v_rep from rn_idempotency_results r where r.key = p_key;
        if found then return rn_booking_payload(v_rep.appointment_id, v_rep.token, true); end if;
      end if;
      if sqlstate = '23505' then raise; end if;
      -- exclusion_violation: someone else took the slot after our check; try the next eligible professional
    end;
  end loop;
  return rn_slot_taken(p_service, p_professional, p_start, v_range, v_pros, p_admin);
end $$;

-- ---------------------------------------------------------------- public: create booking
create or replace function rn_create_booking(p_idempotency_key uuid, p_service uuid, p_professional uuid, p_start timestamptz,
  p_name text, p_phone text, p_email text default null, p_note text default null, p_honeypot text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_phone text; v_name text := btrim(coalesce(p_name, '')); v_email text := nullif(btrim(coalesce(p_email, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), ''); v_hash bytea; v_prev record; v_res jsonb; st rn_studio%rowtype;
begin
  perform set_config('rn.actor_kind', 'customer', true);
  if p_idempotency_key is null or p_service is null or p_start is null then
    return jsonb_build_object('error', 'validation', 'field', 'request', 'message', 'Pedido inválido.'); end if;

  -- replay of an earlier attempt: same row, same token
  select r.appointment_id, r.token, a.service_id, a.start_at into v_prev
    from rn_idempotency_results r join rn_appointments a on a.id = r.appointment_id where r.key = p_idempotency_key;
  if found then
    if v_prev.service_id <> p_service or v_prev.start_at <> p_start then
      return jsonb_build_object('error', 'idempotency_conflict', 'message', 'Esta tentativa já foi usada para outro horário.'); end if;
    return rn_booking_payload(v_prev.appointment_id, v_prev.token, true);
  end if;

  if coalesce(btrim(p_honeypot), '') <> '' then
    return jsonb_build_object('error', 'rejected', 'message', 'Não foi possível concluir o pedido.'); end if;
  if length(v_name) < 2 or length(v_name) > 80 then
    return jsonb_build_object('error', 'validation', 'field', 'name', 'message', 'Informe seu nome (2 a 80 caracteres).'); end if;
  v_phone := rn_normalize_phone(p_phone);
  if v_phone is null then
    return jsonb_build_object('error', 'validation', 'field', 'phone', 'message', 'Informe um WhatsApp válido com DDD.'); end if;
  if v_email is not null and (v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254) then
    return jsonb_build_object('error', 'validation', 'field', 'email', 'message', 'E-mail inválido.'); end if;
  if v_note is not null and length(v_note) > 500 then
    return jsonb_build_object('error', 'validation', 'field', 'note', 'message', 'Observação muito longa (máximo 500 caracteres).'); end if;

  -- abuse protection: per phone and per service/day, one hour windows. Attempts are recorded even when the booking fails.
  select * into st from rn_studio where id = 1;
  delete from rn_idempotency_results where created_at < now() - interval '24 hours';
  delete from rn_booking_attempts where at < now() - interval '1 day';
  v_hash := sha256(convert_to(v_phone, 'UTF8'));
  insert into rn_booking_attempts (phone_hash, service_id, slot_date) values (v_hash, p_service, (p_start at time zone st.timezone)::date);
  if (select count(*) from rn_booking_attempts where phone_hash = v_hash and at > now() - interval '1 hour') > 5
     or (select count(*) from rn_booking_attempts where service_id = p_service and slot_date = (p_start at time zone st.timezone)::date
           and at > now() - interval '1 hour') > 30 then
    return jsonb_build_object('error', 'rate_limited', 'message', 'Muitas tentativas. Tente novamente em alguns minutos ou fale com o estúdio pelo WhatsApp.'); end if;

  return rn_book_core(p_idempotency_key, p_service, p_professional, p_start, v_name, v_phone, v_email, v_note, false);
end $$;

-- ---------------------------------------------------------------- internal: move an appointment (customer token + dashboard)
create or replace function rn_move_appointment(p_appt uuid, p_new_start timestamptz, p_new_pro uuid, p_admin boolean, p_force boolean default false)
returns jsonb language plpgsql volatile set search_path = public as $$
declare a rn_appointments%rowtype; st rn_studio%rowtype; tz text; v_pro uuid; v_end timestamptz; v_range tstzrange; v_mod int; v_day date;
begin
  select * into a from rn_appointments where id = p_appt for update;
  if not found then return jsonb_build_object('error', 'not_found', 'message', 'Agendamento não encontrado.'); end if;
  if a.status not in ('pending','confirmed') then
    return jsonb_build_object('error', 'not_active', 'message', 'Este agendamento não pode mais ser alterado.'); end if;
  select * into st from rn_studio where id = 1; tz := st.timezone;
  v_pro := coalesce(p_new_pro, a.professional_id);
  if v_pro <> a.professional_id and not exists (select 1 from rn_professionals p join rn_professional_services ps on ps.professional_id = p.id
      where p.id = v_pro and p.active and ps.service_id = a.service_id) then
    return jsonb_build_object('error', 'professional_unavailable', 'message', 'Profissional indisponível para este serviço.'); end if;
  perform pg_advisory_xact_lock(hashtextextended('rn_pro:' || v_pro::text, 0));
  v_end := p_new_start + make_interval(mins => a.duration_min);
  v_range := tstzrange(p_new_start - make_interval(mins => a.buffer_before_min), v_end + make_interval(mins => a.buffer_after_min), '[)');
  v_day := (p_new_start at time zone tz)::date;
  if not p_admin then
    v_mod := (extract(hour from p_new_start at time zone tz) * 60 + extract(minute from p_new_start at time zone tz))::int;
    if extract(second from p_new_start) <> 0 or v_mod % st.slot_step_min <> 0 then
      return jsonb_build_object('error', 'invalid_slot', 'message', 'Horário inválido.'); end if;
    if p_new_start < now() + make_interval(mins => st.min_lead_min) then
      return jsonb_build_object('error', 'too_soon', 'message', 'Este horário exige mais antecedência. Escolha outro.'); end if;
    if v_day > (now() at time zone tz)::date + st.horizon_days then
      return jsonb_build_object('error', 'too_far', 'message', 'Este horário está além do período de agendamento.'); end if;
  end if;
  if p_new_start = a.start_at and v_pro = a.professional_id then
    return rn_booking_payload(a.id, null, true); end if;                       -- idempotent retry of the same move
  if not (p_force or rn_slot_is_free(v_pro, p_new_start, v_range, a.id)) then
    return rn_slot_taken(a.service_id, case when a.any_professional then null else v_pro end, p_new_start, v_range, array[v_pro], p_admin, a.id); end if;
  begin
    update rn_appointments set start_at = p_new_start, end_at = v_end, professional_id = v_pro where id = a.id;
  exception when exclusion_violation then
    return rn_slot_taken(a.service_id, case when a.any_professional then null else v_pro end, p_new_start, v_range, array[v_pro], p_admin, a.id);
  end;
  return rn_booking_payload(a.id, null, false);
end $$;

-- ---------------------------------------------------------------- public: token (private link) operations
create or replace function rn_get_booking_by_token(p_token text) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a rn_appointments%rowtype; st rn_studio%rowtype; res jsonb;
begin
  select * into a from rn_appointments where manage_token_hash = rn_token_hash(p_token);
  if not found then return null; end if;
  select * into st from rn_studio where id = 1;
  res := rn_booking_payload(a.id, null, false);
  return res || jsonb_build_object('customer_name', (select name from rn_customers where id = a.customer_id),
    'can_cancel', a.status in ('pending','confirmed') and a.start_at - now() >= make_interval(hours => st.cancel_window_h),
    'can_reschedule', a.status in ('pending','confirmed') and a.start_at - now() >= make_interval(hours => st.reschedule_window_h),
    'service_id', a.service_id, 'professional_id', case when a.any_professional then null else a.professional_id end);
end $$;

create or replace function rn_cancel_by_token(p_token text) returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare a rn_appointments%rowtype; st rn_studio%rowtype;
begin
  perform set_config('rn.actor_kind', 'customer', true);
  select * into a from rn_appointments where manage_token_hash = rn_token_hash(p_token) for update;
  if not found then return jsonb_build_object('error', 'not_found', 'message', 'Agendamento não encontrado.'); end if;
  if a.status not in ('pending','confirmed') then
    return jsonb_build_object('error', 'not_active', 'message', 'Este agendamento não pode mais ser cancelado.'); end if;
  select * into st from rn_studio where id = 1;
  if a.start_at - now() < make_interval(hours => st.cancel_window_h) then
    return jsonb_build_object('error', 'window_closed', 'message', 'O prazo para cancelar online já passou. Fale com o estúdio pelo WhatsApp.'); end if;
  update rn_appointments set status = 'canceled' where id = a.id;
  return rn_booking_payload(a.id, null, false);
end $$;

create or replace function rn_reschedule_by_token(p_token text, p_new_start timestamptz, p_idem uuid) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare a rn_appointments%rowtype; st rn_studio%rowtype;
begin
  perform set_config('rn.actor_kind', 'customer', true);
  select * into a from rn_appointments where manage_token_hash = rn_token_hash(p_token);
  if not found then return jsonb_build_object('error', 'not_found', 'message', 'Agendamento não encontrado.'); end if;
  select * into st from rn_studio where id = 1;
  if a.status in ('pending','confirmed') and a.start_at <> p_new_start and a.start_at - now() < make_interval(hours => st.reschedule_window_h) then
    return jsonb_build_object('error', 'window_closed', 'message', 'O prazo para remarcar online já passou. Fale com o estúdio pelo WhatsApp.'); end if;
  -- retry safety: moving to the time the appointment already has returns it unchanged (p_idem kept for client symmetry)
  return rn_move_appointment(a.id, p_new_start, null, false);
end $$;

-- ---------------------------------------------------------------- public read models
create or replace function rn_public_studio() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', s.name, 'timezone', s.timezone, 'address', s.address, 'area', s.area, 'whatsapp', s.whatsapp,
    'instagram', s.instagram, 'about', s.about, 'approval_mode', s.approval_mode, 'slot_step_min', s.slot_step_min,
    'horizon_days', s.horizon_days, 'min_lead_min', s.min_lead_min, 'cancel_window_h', s.cancel_window_h,
    'reschedule_window_h', s.reschedule_window_h, 'policies', s.policies, 'is_sample', s.is_sample,
    'hours', coalesce((select jsonb_agg(jsonb_build_object('weekday', h.weekday, 'opens', h.opens, 'closes', h.closes) order by h.weekday, h.opens)
                         from rn_studio_hours h), '[]'::jsonb))
  from rn_studio s where s.id = 1 $$;

create or replace function rn_public_catalog() returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('studio', rn_public_studio(),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'sort', c.sort,
        'services', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'name', v.name, 'description', v.description,
            'duration_min', v.duration_min, 'price_cents', v.price_cents, 'price_is_from', v.price_is_from, 'is_sample', v.is_sample,
            'professional_ids', (select coalesce(jsonb_agg(ps.professional_id), '[]'::jsonb) from rn_professional_services ps
                                  join rn_professionals p on p.id = ps.professional_id and p.active where ps.service_id = v.id)
          ) order by v.sort, v.name), '[]'::jsonb) from rn_services v where v.category_id = c.id and v.archived_at is null)
      ) order by c.sort, c.name)
      from rn_service_categories c where exists (select 1 from rn_services v where v.category_id = c.id and v.archived_at is null)), '[]'::jsonb),
    'professionals', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'bio', p.bio, 'photo_url', p.photo_url,
        'is_sample', p.is_sample) order by p.sort, p.name) from rn_professionals p where p.active), '[]'::jsonb)) $$;

create or replace function rn_public_gallery() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'storage_path', g.storage_path, 'alt', g.alt, 'category', g.category,
    'width', g.width, 'height', g.height, 'is_sample', g.is_sample) order by g.sort, g.created_at), '[]'::jsonb)
  from rn_gallery_items g where g.visible $$;

-- ---------------------------------------------------------------- privileges
do $$ declare r record; begin
  for r in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('rn_pro_free','rn_slot_is_free','rn_slots_raw','rn_get_availability','rn_new_token',
             'rn_token_hash','rn_booking_payload','rn_alternatives','rn_slot_taken','rn_book_core','rn_create_booking','rn_move_appointment',
             'rn_get_booking_by_token','rn_cancel_by_token','rn_reschedule_by_token','rn_public_studio','rn_public_catalog','rn_public_gallery') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.sig);
  end loop;
end $$;
grant execute on function rn_get_availability(uuid, uuid, date, date), rn_create_booking(uuid, uuid, uuid, timestamptz, text, text, text, text, text),
  rn_get_booking_by_token(text), rn_cancel_by_token(text), rn_reschedule_by_token(text, timestamptz, uuid),
  rn_public_studio(), rn_public_catalog(), rn_public_gallery() to anon, authenticated;
