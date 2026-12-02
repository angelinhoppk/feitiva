-- Rosé Nail Studio - status "arrived" (Chegou). Re-runnable.
-- Transitions: pending|confirmed -> arrived (from 2h before start); arrived -> completed | canceled | confirmed (undo of a wrong check-in; never no_show).
-- An arrived appointment still occupies the professional (exclusion constraint, availability, conflict message, block warning).
-- NOTE: the new enum value is never used as a literal in DDL here (unsafe in the same transaction); the exclusion
-- predicate is written as "not terminal" instead, and the functions below are plpgsql/sql bodies resolved at run time.

alter type rn_appt_status add value if not exists 'arrived' before 'completed';

alter table rn_appointments drop constraint if exists rn_no_overlap;
alter table rn_appointments add constraint rn_no_overlap
  exclude using gist (professional_id with =, block_range with &&)
  where (status not in ('completed','canceled','no_show'));

create or replace function rn_appointments_guard() returns trigger language plpgsql set search_path = public as $$
declare ok boolean;
begin
  new.block_range := tstzrange(new.start_at - make_interval(mins => new.buffer_before_min),
                               new.end_at + make_interval(mins => new.buffer_after_min), '[)');
  if new.end_at - new.start_at <> make_interval(mins => new.duration_min) then
    raise exception 'rn: end_at must equal start_at + duration_min' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then return new; end if;

  if (new.customer_id, new.service_id, new.service_name, new.duration_min, new.buffer_before_min,
      new.buffer_after_min, new.quoted_price_cents, new.price_is_from, new.source, new.idempotency_key,
      new.manage_token_hash, new.any_professional, new.created_at)
     is distinct from
     (old.customer_id, old.service_id, old.service_name, old.duration_min, old.buffer_before_min,
      old.buffer_after_min, old.quoted_price_cents, old.price_is_from, old.source, old.idempotency_key,
      old.manage_token_hash, old.any_professional, old.created_at) then
    raise exception 'rn: appointment snapshot columns are immutable' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    ok := case old.status
      when 'pending'   then new.status in ('confirmed','canceled','arrived')
      when 'confirmed' then new.status in ('completed','canceled','no_show','arrived')
      when 'arrived'   then new.status in ('completed','canceled','confirmed')   -- no_show is impossible once the client is here; ->confirmed undoes a wrong check-in
      else new.status = 'confirmed' and coalesce(current_setting('rn.reopen', true), '') = 'on'
    end;
    if not ok then
      raise exception 'rn: invalid status transition % -> %', old.status, new.status using errcode = 'P0001';
    end if;
    if new.status = 'arrived' and new.start_at - interval '2 hours' > now() then
      raise exception 'rn: arrival can only be marked from 2 hours before the start time' using errcode = 'P0001';
    end if;
    if new.status in ('completed','no_show') and new.start_at > now() then
      raise exception 'rn: % is only allowed after the start time', new.status using errcode = 'P0001';
    end if;
  end if;

  if (new.start_at, new.end_at, new.professional_id) is distinct from (old.start_at, old.end_at, old.professional_id)
     and (old.status not in ('pending','confirmed') or new.status not in ('pending','confirmed')) then
    raise exception 'rn: only pending/confirmed appointments can be rescheduled' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end $$;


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
                       where a.professional_id = p_pro and a.status in ('pending','confirmed','arrived') and a.block_range && v_day
                         and (p_ignore is null or a.id <> p_ignore));
  return (v_work - v_busy) * tstzmultirange(v_day);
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
     where a.professional_id = any (p_pros) and a.status in ('pending','confirmed','arrived') and a.block_range && p_range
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
  select count(*) into v_aff from rn_appointments a where a.status in ('pending','confirmed','arrived') and a.block_range && tstzrange(p_from, p_to, '[)')
     and (p_professional is null or a.professional_id = p_professional);
  return jsonb_build_object('id', v_id, 'affected_appointments', case when p_kind = 'extra_work' then 0 else v_aff end);
end $$;


create or replace function rn_report(p_from date, p_to date, p_professional uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare st rn_studio%rowtype; v_from timestamptz; v_to timestamptz; res jsonb;
begin
  perform rn_require_owner();
  if p_from is null or p_to is null or p_to < p_from then raise exception 'rn: invalid range' using errcode = '22023'; end if;
  select * into st from rn_studio where id = 1;
  v_from := p_from::timestamp at time zone st.timezone;
  v_to := (p_to + 1)::timestamp at time zone st.timezone;
  with a as (
    select * from rn_appointments x where x.start_at >= v_from and x.start_at < v_to
       and (p_professional is null or x.professional_id = p_professional) and (st.is_sample or not x.is_sample)),
  p as (
    select pay.* from rn_payments pay join rn_appointments x on x.id = pay.appointment_id
     where pay.voided_at is null and pay.received_on between p_from and p_to
       and (p_professional is null or x.professional_id = p_professional) and (st.is_sample or not x.is_sample))
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'timezone', st.timezone, 'demo_mode', st.is_sample,
    'appointments', (select count(*) from a),
    'by_status', jsonb_build_object('pending', (select count(*) from a where status = 'pending'), 'confirmed', (select count(*) from a where status = 'confirmed'),
      'arrived', (select count(*) from a where status = 'arrived'),
      'completed', (select count(*) from a where status = 'completed'), 'canceled', (select count(*) from a where status = 'canceled'),
      'no_show', (select count(*) from a where status = 'no_show')),
    'cancellations', (select count(*) from a where status = 'canceled'),
    'no_shows', (select count(*) from a where status = 'no_show'),
    'top_services', coalesce((select jsonb_agg(jsonb_build_object('service_name', t.service_name, 'count', t.n) order by t.n desc, t.service_name)
        from (select service_name, count(*) n from a where status <> 'canceled' group by service_name order by count(*) desc, service_name limit 5) t), '[]'::jsonb),
    'quoted_completed_cents', (select coalesce(sum(quoted_price_cents), 0) from a where status = 'completed'),
    'received_cents', (select coalesce(sum(case kind when 'payment' then amount_cents else -amount_cents end), 0) from p),
    'payments_cents', (select coalesce(sum(amount_cents), 0) from p where kind = 'payment'),
    'refunds_cents', (select coalesce(sum(amount_cents), 0) from p where kind = 'refund')) into res;
  return res;
end $$;

