-- Rosé Nail Studio - owner report. Re-runnable.
-- Definitions (also shown in the UI/README). Range = LOCAL dates, both ends inclusive, studio time zone.
--  appointments      every appointment whose start falls in the range (any status)
--  by_status         counts per status; cancellations = canceled; no_shows = no_show
--  top_services      most booked services (pending+confirmed+completed+no_show; canceled excluded), by snapshot name
--  quoted_completed  sum of quoted price of COMPLETED appointments (what was quoted, not money received)
--  received          payments minus refunds, non-voided, by the date they were received (received_on) in the range
-- Sample rows are included only while the studio itself is flagged is_sample (demo mode).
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

revoke all on function rn_report(date, date, uuid) from public, anon, authenticated;
grant execute on function rn_report(date, date, uuid) to authenticated;
