-- Rosé Nail Studio - SAMPLE data (concept). Every row is is_sample = true. Idempotent (fixed ids, upserts).
-- No auth users here: see scripts/seed-users.mjs (needs the service role key, run locally by the coordinator/owner).
-- Never contains real customers. Appointment dates are relative to the day the seed is first run.

update rn_studio set
  name = 'Rosé Nail Studio (conceito)', timezone = 'America/Sao_Paulo',
  address = 'Endereço a definir (exemplo)', area = 'Bairro a definir (exemplo)', whatsapp = null, instagram = null,
  about = 'Projeto conceito da Feitiva. Serviços, preços, horários, equipe e agendamentos deste site são dados de exemplo.',
  approval_mode = 'auto', slot_step_min = 15, horizon_days = 60, min_lead_min = 120, cancel_window_h = 24, reschedule_window_h = 24,
  policies = jsonb_build_object('lateness', '[A DEFINIR PELA DONA] Política de atraso.', 'cancel', '[A DEFINIR PELA DONA] Cancelamento com 24 h de antecedência?',
    'reschedule', '[A DEFINIR PELA DONA] Regras de remarcação.', 'prep', '[A DEFINIR PELA DONA] Preparação para o atendimento.',
    'deposit', '[A DEFINIR PELA DONA] Ainda não cobramos sinal.'),
  is_sample = true, updated_at = now()
where id = 1;

delete from rn_studio_hours;
insert into rn_studio_hours (weekday, opens, closes) select d, '09:00', '19:00' from generate_series(2, 6) d;   -- terça a sábado

insert into rn_professionals (id, name, bio, sort, active, is_sample) values
  (md5('rn-seed:pro:1')::uuid, 'Ana (exemplo)', 'Perfil de exemplo.', 1, true, true),
  (md5('rn-seed:pro:2')::uuid, 'Bia (exemplo)', 'Perfil de exemplo.', 2, true, true),
  (md5('rn-seed:pro:3')::uuid, 'Clara (exemplo)', 'Perfil de exemplo.', 3, true, true)
on conflict (id) do update set name = excluded.name, bio = excluded.bio, sort = excluded.sort, is_sample = true;

insert into rn_service_categories (id, name, sort) values
  (md5('rn-seed:cat:1')::uuid, 'Manicure', 1), (md5('rn-seed:cat:2')::uuid, 'Pedicure', 2), (md5('rn-seed:cat:3')::uuid, 'Gel', 3),
  (md5('rn-seed:cat:4')::uuid, 'Alongamento', 4), (md5('rn-seed:cat:5')::uuid, 'Manutenção', 5), (md5('rn-seed:cat:6')::uuid, 'Nail art', 6)
on conflict (id) do update set name = excluded.name, sort = excluded.sort;

-- (n, category, name, description, duration, buffer_after, price_cents, from?, professionals)
drop table if exists pg_temp.rn_seed_svc;
create temp table rn_seed_svc as
select * from (values
  (1, 1, 'Manicure simples', 'Cutilagem e esmaltação (exemplo).', 45, 5, 4500, false, '{1,2,3}'::int[]),
  (2, 1, 'Manicure com esmaltação em gel', 'Preparação e esmaltação em gel (exemplo).', 60, 5, 7000, false, '{1,2,3}'),
  (3, 2, 'Pedicure simples', 'Cutilagem e esmaltação dos pés (exemplo).', 60, 10, 5500, false, '{1,2,3}'),
  (4, 2, 'Pedicure com esmaltação em gel', 'Pedicure com gel (exemplo).', 75, 10, 8000, false, '{1,2,3}'),
  (5, 3, 'Blindagem em gel', 'Reforço da unha natural (exemplo).', 75, 5, 9000, false, '{1,2,3}'),
  (6, 3, 'Esmaltação em gel', 'Aplicação de cor em gel (exemplo).', 45, 5, 6000, false, '{1,2,3}'),
  (7, 4, 'Alongamento em gel', 'Aplicação completa (exemplo). Valor final combinado no atendimento.', 150, 10, 16000, true, '{1,2}'),
  (8, 4, 'Alongamento em fibra', 'Aplicação completa (exemplo). Valor final combinado no atendimento.', 150, 10, 17000, true, '{1,2}'),
  (9, 5, 'Manutenção de alongamento', 'Manutenção em até 21 dias (exemplo).', 90, 10, 9500, false, '{1,2}'),
  (10, 5, 'Remoção', 'Remoção de gel ou alongamento (exemplo).', 30, 5, 3500, false, '{1,2,3}'),
  (11, 6, 'Nail art simples', 'Decoração em até 4 unhas (exemplo).', 30, 0, 2500, true, '{2,3}'),
  (12, 6, 'Nail art elaborada', 'Decoração completa (exemplo). Valor final combinado no atendimento.', 60, 0, 6000, true, '{2,3}')
) t(n, cat, name, descr, dur, ba, price, from_price, pros);

insert into rn_services (id, category_id, name, description, duration_min, buffer_before_min, buffer_after_min, price_cents, price_is_from, sort, is_sample)
select md5('rn-seed:svc:' || n)::uuid, md5('rn-seed:cat:' || cat)::uuid, name, descr, dur, 0, ba, price, from_price, n, true from rn_seed_svc
on conflict (id) do update set category_id = excluded.category_id, name = excluded.name, description = excluded.description, duration_min = excluded.duration_min,
  buffer_after_min = excluded.buffer_after_min, price_cents = excluded.price_cents, price_is_from = excluded.price_is_from, sort = excluded.sort, is_sample = true;

delete from rn_professional_services where service_id in (select md5('rn-seed:svc:' || n)::uuid from rn_seed_svc);
insert into rn_professional_services (professional_id, service_id)
select md5('rn-seed:pro:' || p)::uuid, md5('rn-seed:svc:' || n)::uuid from rn_seed_svc, unnest(pros) p;

-- work rules: Tue-Sat 09-18 with a lunch break 12-13 (Clara: Tue-Fri)
delete from rn_work_rules where professional_id in (select md5('rn-seed:pro:' || g)::uuid from generate_series(1, 3) g);
insert into rn_work_rules (professional_id, weekday, starts, ends, kind, valid_from)
select md5('rn-seed:pro:' || p)::uuid, d, '09:00', '18:00', 'work', date '2000-01-01' from generate_series(1, 3) p, generate_series(2, 6) d where not (p = 3 and d = 6);
insert into rn_work_rules (professional_id, weekday, starts, ends, kind, valid_from)
select md5('rn-seed:pro:' || p)::uuid, d, '12:00', '13:00', 'break', date '2000-01-01' from generate_series(1, 3) p, generate_series(2, 6) d where not (p = 3 and d = 6);

-- one sample studio holiday, 20 days from the first run
insert into rn_schedule_exceptions (id, professional_id, kind, period, reason)
select md5('rn-seed:holiday')::uuid, null, 'holiday',
  tstzrange(((now() at time zone 'America/Sao_Paulo')::date + 20)::timestamp at time zone 'America/Sao_Paulo',
            ((now() at time zone 'America/Sao_Paulo')::date + 21)::timestamp at time zone 'America/Sao_Paulo'), 'Feriado de exemplo'
on conflict (id) do nothing;

-- gallery placeholders (hidden until real/approved images exist)
insert into rn_gallery_items (id, storage_path, alt, category, width, height, sort, visible, is_sample)
select md5('rn-seed:gal:' || n)::uuid, 'sample/' || lpad(n::text, 2, '0') || '.webp', 'Imagem de exemplo ' || n || ' da galeria (conteúdo de exemplo)',
  (array['Gel','Alongamento','Nail art'])[1 + n % 3], 1200, 1500, n, false, true from generate_series(1, 6) n
on conflict (id) do nothing;

-- 10 sample customers (fictional)
insert into rn_customers (id, name, phone_e164, is_sample)
select md5('rn-seed:cust:' || n)::uuid, 'Cliente Exemplo ' || lpad(n::text, 2, '0'), '+55119000000' || lpad(n::text, 2, '0'), true from generate_series(1, 10) n
on conflict (id) do nothing;

-- 20 sample appointments over about two weeks (past = completed/no-show/canceled, future = confirmed/pending)
do $$
declare i int; s record; v_day date; v_off int; v_start timestamptz; v_status rn_appt_status; v_today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  for i in 1 .. 20 loop
    v_off := -7 + floor((i - 1) * 0.7)::int;
    while extract(dow from v_today + v_off) in (0, 1) loop v_off := v_off + 1; end loop;          -- studio closed Sun/Mon
    v_day := v_today + v_off;
    v_start := (v_day + make_interval(hours => 9 + (((i - 1) / 3) % 3) * 3))::timestamp at time zone 'America/Sao_Paulo';
    v_status := case when v_off < 0 then (array['completed','completed','completed','no_show','canceled'])[1 + i % 5]::rn_appt_status
                     else (array['confirmed','confirmed','pending','confirmed','canceled'])[1 + i % 5]::rn_appt_status end;
    select * into s from rn_seed_svc where n = 1 + (i % 6);                                           -- services open to all three professionals
    insert into rn_appointments (id, customer_id, professional_id, service_id, service_name, duration_min, buffer_before_min, buffer_after_min,
        quoted_price_cents, price_is_from, start_at, end_at, status, source, any_professional, is_sample)
    values (md5('rn-seed:appt:' || i)::uuid, md5('rn-seed:cust:' || (1 + i % 10))::uuid, md5('rn-seed:pro:' || (1 + (i - 1) % 3))::uuid,
        md5('rn-seed:svc:' || s.n)::uuid, s.name, s.dur, 0, s.ba, s.price, s.from_price, v_start, v_start + make_interval(mins => s.dur),
        v_status, 'dashboard', false, true)
    on conflict (id) do nothing;
  end loop;
end $$;

drop table if exists pg_temp.rn_seed_svc;
