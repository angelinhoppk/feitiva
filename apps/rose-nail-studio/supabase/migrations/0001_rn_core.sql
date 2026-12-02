-- Rosé Nail Studio (concept) - core schema.
-- Shared Supabase project: EVERY object created here is prefixed rn_ (bucket: rn-gallery).
-- Re-runnable: create ... if not exists / create or replace / drop ... if exists.
-- Only non-rn_ object touched: `create extension if not exists btree_gist` (additive, never dropped).

create extension if not exists btree_gist;

-- ---------------------------------------------------------------- types
do $$ begin create type rn_app_role as enum ('owner','staff'); exception when duplicate_object then null; end $$;
do $$ begin create type rn_appt_status as enum ('pending','confirmed','completed','canceled','no_show'); exception when duplicate_object then null; end $$;
do $$ begin create type rn_pay_kind as enum ('payment','refund'); exception when duplicate_object then null; end $$;
do $$ begin create type rn_pay_method as enum ('pix','dinheiro','debito','credito','outro'); exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- tables
create table if not exists rn_studio (            -- singleton
  id int primary key default 1 check (id = 1),
  name text not null, timezone text not null default 'America/Sao_Paulo',
  address text, area text, whatsapp text, instagram text, about text,
  approval_mode text not null default 'auto' check (approval_mode in ('auto','manual')),
  slot_step_min int not null default 15 check (slot_step_min in (5,10,15,30)),
  horizon_days int not null default 60 check (horizon_days between 1 and 365),
  min_lead_min int not null default 120 check (min_lead_min >= 0),
  cancel_window_h int not null default 24 check (cancel_window_h >= 0),
  reschedule_window_h int not null default 24 check (reschedule_window_h >= 0),
  policies jsonb not null default '{}',
  is_sample boolean not null default true,
  updated_at timestamptz not null default now());

create table if not exists rn_studio_hours (
  weekday smallint check (weekday between 0 and 6), opens time not null, closes time not null,
  primary key (weekday, opens), check (closes > opens));

create table if not exists rn_members (
  user_id uuid primary key references auth.users on delete cascade,
  role rn_app_role not null, display_name text not null, active boolean not null default true);

create table if not exists rn_professionals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references rn_members(user_id),
  name text not null, bio text, photo_url text, sort int not null default 0,
  active boolean not null default true, is_sample boolean not null default true);

create table if not exists rn_service_categories (
  id uuid primary key default gen_random_uuid(), name text unique not null, sort int not null default 0);

create table if not exists rn_services (
  id uuid primary key default gen_random_uuid(), category_id uuid not null references rn_service_categories,
  name text not null, description text,
  duration_min int not null check (duration_min between 5 and 480),
  buffer_before_min int not null default 0 check (buffer_before_min between 0 and 120),
  buffer_after_min int not null default 0 check (buffer_after_min between 0 and 120),
  price_cents int not null check (price_cents >= 0), price_is_from boolean not null default false,
  sort int not null default 0, archived_at timestamptz, is_sample boolean not null default true);

create table if not exists rn_professional_services (
  professional_id uuid references rn_professionals on delete cascade,
  service_id uuid references rn_services on delete cascade,
  primary key (professional_id, service_id));

create table if not exists rn_work_rules (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references rn_professionals on delete cascade,
  weekday smallint not null check (weekday between 0 and 6), starts time not null, ends time not null,
  kind text not null default 'work' check (kind in ('work','break')),
  valid_from date not null default current_date, valid_to date, check (ends > starts));

create table if not exists rn_schedule_exceptions (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid references rn_professionals on delete cascade,   -- null = whole studio
  kind text not null check (kind in ('block','time_off','holiday','extra_work')),
  period tstzrange not null check (not isempty(period)), reason text check (length(reason) <= 200),
  created_by uuid references auth.users, created_at timestamptz not null default now());

create table if not exists rn_customers (
  id uuid primary key default gen_random_uuid(), name text not null check (length(name) between 2 and 80),
  phone_e164 text not null unique check (phone_e164 ~ '^\+55\d{10,11}$'),
  email text check (email ~* '^[^@\s]+@[^@\s]+$' and length(email) <= 254),
  notes text check (length(notes) <= 1000), is_sample boolean not null default false,
  created_at timestamptz not null default now());

create table if not exists rn_appointments (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references rn_customers,
  professional_id uuid not null references rn_professionals,
  service_id uuid not null references rn_services,
  -- snapshot of the catalog at booking time (immutable, see rn_appointments_guard)
  service_name text not null, duration_min int not null,
  buffer_before_min int not null, buffer_after_min int not null,
  quoted_price_cents int not null, price_is_from boolean not null,
  start_at timestamptz not null, end_at timestamptz not null,
  -- start_at/end_at padded with buffers; maintained by trigger (a generated column cannot be
  -- used: timestamptz +/- interval is not immutable)
  block_range tstzrange not null,
  status rn_appt_status not null, source text not null check (source in ('public','dashboard')),
  any_professional boolean not null default false,
  idempotency_key uuid unique, manage_token_hash bytea unique,
  customer_note text check (length(customer_note) <= 500),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (end_at > start_at),
  constraint rn_no_overlap exclude using gist (professional_id with =, block_range with &&)
    where (status in ('pending','confirmed')));
create index if not exists rn_appointments_start_idx on rn_appointments (start_at);
create index if not exists rn_appointments_pro_start_idx on rn_appointments (professional_id, start_at);
create index if not exists rn_appointments_customer_idx on rn_appointments (customer_id);

create table if not exists rn_appointment_events (
  id bigint generated always as identity primary key,
  appointment_id uuid not null references rn_appointments on delete cascade,
  at timestamptz not null default now(), actor uuid,
  actor_kind text not null check (actor_kind in ('customer','staff','owner','system')),
  event text not null check (event in ('created','status_changed','rescheduled','professional_changed','note_changed')),
  from_status rn_appt_status, to_status rn_appt_status, old_start timestamptz, new_start timestamptz, detail jsonb);
create index if not exists rn_appointment_events_appt_idx on rn_appointment_events (appointment_id, at);

create table if not exists rn_gallery_items (
  id uuid primary key default gen_random_uuid(), storage_path text not null,
  alt text not null check (length(alt) between 5 and 200), category text,
  width int not null, height int not null, sort int not null default 0,
  visible boolean not null default false, is_sample boolean not null default true,
  created_at timestamptz not null default now());

create table if not exists rn_payments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references rn_appointments,
  kind rn_pay_kind not null, amount_cents int not null check (amount_cents > 0), method rn_pay_method not null,
  received_on date not null, note text check (length(note) <= 300),
  recorded_by uuid not null references auth.users,
  created_at timestamptz not null default now(), voided_at timestamptz, void_reason text);
create index if not exists rn_payments_appt_idx on rn_payments (appointment_id);
create index if not exists rn_payments_received_idx on rn_payments (received_on);

create table if not exists rn_booking_attempts (
  phone_hash bytea not null, service_id uuid, slot_date date, at timestamptz not null default now());
create index if not exists rn_booking_attempts_phone_idx on rn_booking_attempts (phone_hash, at);
create index if not exists rn_booking_attempts_slot_idx on rn_booking_attempts (service_id, slot_date, at);

-- Result of a booking attempt keyed by idempotency key; holds the plaintext manage token for 24h
-- so a retried request after a lost response returns the SAME token. Never exposed through RLS.
create table if not exists rn_idempotency_results (
  key uuid primary key, appointment_id uuid not null references rn_appointments on delete cascade,
  token text not null, created_at timestamptz not null default now());

create table if not exists rn_audit_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(), actor uuid,
  tbl text not null, row_id text, action text not null, diff jsonb);

-- ---------------------------------------------------------------- helpers
create or replace function rn_is_owner() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from rn_members where user_id = auth.uid() and role = 'owner' and active) $$;

create or replace function rn_is_staff() returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from rn_members where user_id = auth.uid() and role = 'staff' and active) $$;

create or replace function rn_my_professional_id() returns uuid language sql stable security definer set search_path = public as
$$ select p.id from rn_professionals p join rn_members m on m.user_id = p.user_id
   where p.user_id = auth.uid() and m.active and p.active $$;

create or replace function rn_tz() returns text language sql stable set search_path = public as
$$ select timezone from rn_studio where id = 1 $$;

-- '(11) 98888-7777' / '+55 11 98888-7777' -> '+5511988887777'; null when not a valid BR number.
create or replace function rn_normalize_phone(p text) returns text language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p, ''), '\D', '', 'g');
begin
  if length(d) in (12, 13) and left(d, 2) = '55' then d := substr(d, 3); end if;
  if length(d) = 11 and d ~ '^[1-9][1-9]9\d{8}$' then return '+55' || d; end if;
  if length(d) = 10 and d ~ '^[1-9][1-9][2-5]\d{7}$' then return '+55' || d; end if;
  return null;
end $$;

-- ---------------------------------------------------------------- appointment guard / history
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
      when 'pending'   then new.status in ('confirmed','canceled')
      when 'confirmed' then new.status in ('completed','canceled','no_show')
      else new.status = 'confirmed' and coalesce(current_setting('rn.reopen', true), '') = 'on'
    end;
    if not ok then
      raise exception 'rn: invalid status transition % -> %', old.status, new.status using errcode = 'P0001';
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

drop trigger if exists rn_appointments_guard on rn_appointments;
create trigger rn_appointments_guard before insert or update on rn_appointments
  for each row execute function rn_appointments_guard();

create or replace function rn_actor_kind() returns text language sql stable security definer set search_path = public as
$$ select coalesce(nullif(current_setting('rn.actor_kind', true), ''),
     case when rn_is_owner() then 'owner' when rn_is_staff() then 'staff' else 'system' end) $$;

create or replace function rn_appointments_log() returns trigger language plpgsql security definer set search_path = public as $$
declare k text := rn_actor_kind(); a uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into rn_appointment_events (appointment_id, actor, actor_kind, event, to_status, new_start, detail)
    values (new.id, a, k, 'created', new.status, new.start_at, jsonb_build_object('source', new.source, 'professional_id', new.professional_id));
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into rn_appointment_events (appointment_id, actor, actor_kind, event, from_status, to_status)
    values (new.id, a, k, 'status_changed', old.status, new.status);
  end if;
  if new.start_at is distinct from old.start_at then
    insert into rn_appointment_events (appointment_id, actor, actor_kind, event, old_start, new_start)
    values (new.id, a, k, 'rescheduled', old.start_at, new.start_at);
  end if;
  if new.professional_id is distinct from old.professional_id then
    insert into rn_appointment_events (appointment_id, actor, actor_kind, event, detail)
    values (new.id, a, k, 'professional_changed', jsonb_build_object('from', old.professional_id, 'to', new.professional_id));
  end if;
  if new.customer_note is distinct from old.customer_note then
    insert into rn_appointment_events (appointment_id, actor, actor_kind, event) values (new.id, a, k, 'note_changed');
  end if;
  return new;
end $$;

drop trigger if exists rn_appointments_log on rn_appointments;
create trigger rn_appointments_log after insert or update on rn_appointments
  for each row execute function rn_appointments_log();

-- ---------------------------------------------------------------- audit
create or replace function rn_audit() returns trigger language plpgsql security definer set search_path = public as $$
declare r jsonb := to_jsonb(coalesce(new, old));
begin
  insert into rn_audit_log (actor, tbl, row_id, action, diff)
  values (auth.uid(), tg_table_name, coalesce(r ->> 'id', r ->> 'professional_id'), tg_op,
    case tg_op when 'INSERT' then jsonb_build_object('new', to_jsonb(new))
               when 'DELETE' then jsonb_build_object('old', to_jsonb(old))
               else jsonb_build_object('old', to_jsonb(old), 'new', to_jsonb(new)) end);
  return coalesce(new, old);
end $$;

do $$ declare t text; begin
  foreach t in array array['rn_services','rn_professionals','rn_work_rules','rn_schedule_exceptions','rn_payments','rn_studio'] loop
    execute format('drop trigger if exists rn_audit on %I', t);
    execute format('create trigger rn_audit after insert or update or delete on %I for each row execute function rn_audit()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- default singleton row
insert into rn_studio (id, name) values (1, 'Rosé Nail Studio (conceito)') on conflict (id) do nothing;

-- ---------------------------------------------------------------- secure by default
-- RLS on + no grants for anon/authenticated until 0002 adds policies and explicit per-table grants.
do $$ declare t text; begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'rn\_%' loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on table %I from anon, authenticated', t);
  end loop;
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'S' and c.relname like 'rn\_%' loop
    execute format('revoke all on sequence %I from anon, authenticated', t);
  end loop;
end $$;
