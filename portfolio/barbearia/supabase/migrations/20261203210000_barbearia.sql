-- Feitiva Barbershop (demo "Navalha") — schema, integrity and RPCs.
-- All objects are prefixed bb_ so they can live beside other demos in public.
-- Writes happen only through SECURITY DEFINER functions that check auth.uid();
-- tables are readable by staff through RLS and never by anon.

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- ───────────────────────── tables ─────────────────────────
CREATE TABLE public.bb_shops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,40}$'),
  name text NOT NULL,
  ref_prefix text NOT NULL DEFAULT 'NV' CHECK (ref_prefix ~ '^[A-Z]{2}$'),
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  whatsapp_number text NOT NULL,                 -- E.164, e.g. +5511912345678
  hold_minutes int NOT NULL DEFAULT 15 CHECK (hold_minutes BETWEEN 5 AND 60),
  slot_step_minutes int NOT NULL DEFAULT 15 CHECK (slot_step_minutes IN (5,10,15,20,30)),
  max_active_holds_per_phone int NOT NULL DEFAULT 2 CHECK (max_active_holds_per_phone BETWEEN 1 AND 10),
  max_requests_per_phone_hour int NOT NULL DEFAULT 6,
  booking_horizon_days int NOT NULL DEFAULT 30,
  demo_open boolean NOT NULL DEFAULT false,      -- portfolio demo: any signed-in visitor may pick a staff seat
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.bb_staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.bb_shops(id) ON DELETE RESTRICT,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner','barber')),
  takes_bookings boolean NOT NULL DEFAULT true,
  whatsapp_number text,                          -- optional: confirm through the barber's own number
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (shop_id, user_id)
);

-- which auth users act as which staff member (a demo seat can have many visitors)
CREATE TABLE public.bb_staff_logins (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_id uuid NOT NULL REFERENCES public.bb_staff(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.bb_shops(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, shop_id)
);

CREATE TABLE public.bb_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.bb_shops(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  sort int NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  UNIQUE (shop_id, name)
);

CREATE TABLE public.bb_offerings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.bb_shops(id) ON DELETE RESTRICT,
  barber_id uuid NOT NULL REFERENCES public.bb_staff(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.bb_services(id) ON DELETE RESTRICT,
  price_cents int NOT NULL CHECK (price_cents > 0 AND price_cents <= 1000000),
  duration_minutes int NOT NULL CHECK (duration_minutes BETWEEN 5 AND 480),
  active boolean NOT NULL DEFAULT true,
  version int NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (barber_id, service_id)
);

-- Working periods in minutes from local midnight, half-open [start, end).
CREATE TABLE public.bb_weekly_periods (
  id bigserial PRIMARY KEY,
  barber_id uuid NOT NULL REFERENCES public.bb_staff(id) ON DELETE RESTRICT,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),   -- 0 = domingo
  start_min int NOT NULL CHECK (start_min BETWEEN 0 AND 1439),
  end_min int NOT NULL CHECK (end_min BETWEEN 1 AND 1440),
  CHECK (start_min < end_min),
  EXCLUDE USING gist (barber_id WITH =, weekday WITH =, int4range(start_min, end_min) WITH &&)
);

-- Presence of a row = the date has its own schedule (replaces the weekly one).
CREATE TABLE public.bb_date_overrides (
  barber_id uuid NOT NULL REFERENCES public.bb_staff(id) ON DELETE RESTRICT,
  day date NOT NULL,
  note text,
  PRIMARY KEY (barber_id, day)
);
CREATE TABLE public.bb_date_periods (
  id bigserial PRIMARY KEY,
  barber_id uuid NOT NULL,
  day date NOT NULL,
  start_min int NOT NULL CHECK (start_min BETWEEN 0 AND 1439),
  end_min int NOT NULL CHECK (end_min BETWEEN 1 AND 1440),
  CHECK (start_min < end_min),
  FOREIGN KEY (barber_id, day) REFERENCES public.bb_date_overrides(barber_id, day) ON DELETE CASCADE,
  EXCLUDE USING gist (barber_id WITH =, day WITH =, int4range(start_min, end_min) WITH &&)
);

CREATE TABLE public.bb_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id uuid NOT NULL REFERENCES public.bb_staff(id) ON DELETE RESTRICT,
  during tstzrange NOT NULL CHECK (NOT isempty(during)),
  reason text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  removed_at timestamptz,
  removed_by uuid
);

CREATE TABLE public.bb_bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.bb_shops(id) ON DELETE RESTRICT,
  barber_id uuid NOT NULL REFERENCES public.bb_staff(id) ON DELETE RESTRICT,
  offering_id uuid REFERENCES public.bb_offerings(id) ON DELETE RESTRICT,
  service_id uuid NOT NULL REFERENCES public.bb_services(id) ON DELETE RESTRICT,
  -- snapshot of the agreed terms
  barber_name text NOT NULL,
  service_name text NOT NULL,
  price_cents int NOT NULL CHECK (price_cents > 0),
  duration_minutes int NOT NULL CHECK (duration_minutes > 0),
  during tstzrange NOT NULL CHECK (lower_inc(during) AND NOT upper_inc(during) AND NOT isempty(during)),
  status text NOT NULL CHECK (status IN ('pending_whatsapp','confirmed','expired','cancelled','completed','no_show','rescheduled')),
  source text NOT NULL CHECK (source IN ('public','manual','reschedule')),
  customer_name text NOT NULL,
  customer_phone text NOT NULL,                  -- E.164; unverified until the WhatsApp message is matched
  phone_verified boolean NOT NULL DEFAULT false,
  reference text NOT NULL UNIQUE,
  status_token_hash text UNIQUE,
  idempotency_key uuid UNIQUE,
  request_hash text,
  client_ip_hash text,
  hold_expires_at timestamptz,
  needs_attention boolean NOT NULL DEFAULT false,
  attention_note text,
  confirmed_at timestamptz, confirmed_by uuid, confirmed_via text,
  cancelled_at timestamptz, cancelled_by uuid, cancel_reason text,
  expired_at timestamptz,
  rescheduled_from uuid REFERENCES public.bb_bookings(id) ON DELETE RESTRICT,
  rescheduled_to uuid REFERENCES public.bb_bookings(id) ON DELETE RESTRICT,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version int NOT NULL DEFAULT 1,
  CHECK (status <> 'pending_whatsapp' OR hold_expires_at IS NOT NULL),
  -- the guarantee: one barber never has two active intervals that overlap
  CONSTRAINT bb_bookings_no_overlap EXCLUDE USING gist (barber_id WITH =, during WITH &&)
    WHERE (status IN ('pending_whatsapp','confirmed'))
);
CREATE INDEX bb_bookings_shop_time ON public.bb_bookings USING gist (shop_id, during);
CREATE INDEX bb_bookings_pending ON public.bb_bookings (barber_id, hold_expires_at) WHERE status = 'pending_whatsapp';
CREATE INDEX bb_bookings_phone ON public.bb_bookings (shop_id, customer_phone, created_at);

CREATE TABLE public.bb_booking_events (
  id bigserial PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES public.bb_bookings(id) ON DELETE RESTRICT,
  at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_kind text NOT NULL CHECK (actor_kind IN ('customer','staff','system','webhook')),
  actor_user uuid,
  actor_staff uuid,
  from_status text,
  to_status text,
  note text
);
CREATE INDEX bb_booking_events_booking ON public.bb_booking_events (booking_id, at);

CREATE TABLE public.bb_webhook_messages (
  provider_message_id text PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  from_phone text, to_phone text, body text,
  outcome text, booking_id uuid
);

-- ───────────────────────── helpers (not callable by clients) ─────────────────────────
CREATE OR REPLACE FUNCTION public.bb_norm_phone(p text) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE d text := regexp_replace(coalesce(p,''), '\D', '', 'g');
BEGIN
  IF length(d) IN (10,11) THEN d := '55' || d; END IF;
  -- Brazilian mobile: 55 + DDD (11-99) + 9 + 8 digits
  IF d ~ '^55[1-9][1-9]9[0-9]{8}$' THEN RETURN '+' || d; END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.bb_hhmm(m int) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT lpad((m/60)::text,2,'0') || ':' || lpad((m%60)::text,2,'0') $$;

CREATE OR REPLACE FUNCTION public.bb_effective_periods(p_barber uuid, p_day date)
RETURNS TABLE(start_min int, end_min int) LANGUAGE sql STABLE AS $$
  SELECT dp.start_min, dp.end_min FROM public.bb_date_periods dp
   WHERE dp.barber_id = p_barber AND dp.day = p_day
     AND EXISTS (SELECT 1 FROM public.bb_date_overrides o WHERE o.barber_id = p_barber AND o.day = p_day)
  UNION ALL
  SELECT wp.start_min, wp.end_min FROM public.bb_weekly_periods wp
   WHERE wp.barber_id = p_barber AND wp.weekday = extract(dow FROM p_day)::int
     AND NOT EXISTS (SELECT 1 FROM public.bb_date_overrides o WHERE o.barber_id = p_barber AND o.day = p_day)
$$;

-- NULL = the interval is a valid start for that barber now; otherwise a reason code.
CREATE OR REPLACE FUNCTION public.bb_slot_problem(p_barber uuid, p_start timestamptz, p_minutes int)
RETURNS text LANGUAGE plpgsql STABLE AS $$
DECLARE s public.bb_shops; local_ts timestamp; d date; m int; e timestamptz;
BEGIN
  SELECT sh.* INTO s FROM public.bb_shops sh JOIN public.bb_staff st ON st.shop_id = sh.id WHERE st.id = p_barber;
  local_ts := p_start AT TIME ZONE s.timezone;
  d := local_ts::date;
  m := extract(hour FROM local_ts)::int * 60 + extract(minute FROM local_ts)::int;
  e := p_start + make_interval(mins => p_minutes);
  IF extract(second FROM local_ts) <> 0 OR m % s.slot_step_minutes <> 0 THEN RETURN 'off_grid'; END IF;
  IF p_start <= clock_timestamp() THEN RETURN 'past'; END IF;
  IF d > (clock_timestamp() AT TIME ZONE s.timezone)::date + s.booking_horizon_days THEN RETURN 'too_far'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.bb_effective_periods(p_barber, d) p
                  WHERE m >= p.start_min AND m + p_minutes <= p.end_min) THEN
    RETURN 'outside_hours';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bb_blocks b WHERE b.barber_id = p_barber AND b.removed_at IS NULL
              AND b.during && tstzrange(p_start, e, '[)')) THEN
    RETURN 'blocked';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.bb_expire_stale(p_barber uuid) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  WITH x AS (
    UPDATE public.bb_bookings SET status = 'expired', expired_at = clock_timestamp(),
           updated_at = clock_timestamp(), version = version + 1
     WHERE barber_id = p_barber AND status = 'pending_whatsapp' AND hold_expires_at <= clock_timestamp()
     RETURNING id)
  INSERT INTO public.bb_booking_events(booking_id, actor_kind, from_status, to_status, note)
  SELECT id, 'system', 'pending_whatsapp', 'expired', 'prazo do WhatsApp acabou' FROM x;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.bb_log(p_booking uuid, p_kind text, p_from text, p_to text, p_note text, p_staff uuid DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO public.bb_booking_events(booking_id, actor_kind, actor_user, actor_staff, from_status, to_status, note)
  VALUES (p_booking, p_kind, auth.uid(), p_staff, p_from, p_to, p_note)
$$;

CREATE OR REPLACE FUNCTION public.bb_new_reference(p_prefix text) RETURNS text
LANGUAGE plpgsql VOLATILE AS $$
DECLARE alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; r text; i int;
BEGIN
  LOOP
    r := p_prefix || '-';
    FOR i IN 1..4 LOOP r := r || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1); END LOOP;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.bb_bookings WHERE reference = r);
  END LOOP;
  RETURN r;
END $$;

-- Staff row of the caller in that shop, or NULL.
CREATE OR REPLACE FUNCTION public.bb_me(p_shop uuid) RETURNS public.bb_staff
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT st.* FROM public.bb_staff st JOIN public.bb_staff_logins l ON l.staff_id = st.id
   WHERE l.shop_id = p_shop AND l.user_id = auth.uid() AND st.active LIMIT 1
$$;

-- Caller may act on that barber's calendar: the barber themself or an owner of the shop.
CREATE OR REPLACE FUNCTION public.bb_actor_for_barber(p_barber uuid) RETURNS public.bb_staff
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b public.bb_staff; me public.bb_staff;
BEGIN
  SELECT * INTO b FROM public.bb_staff WHERE id = p_barber;
  IF NOT FOUND OR auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  me := public.bb_me(b.shop_id);
  IF me.id IS NULL OR NOT (me.id = b.id OR me.role = 'owner') THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN me;
END $$;

CREATE OR REPLACE FUNCTION public.bb_booking_json(b public.bb_bookings) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('id', b.id, 'reference', b.reference, 'status', b.status, 'barber_id', b.barber_id,
    'barber_name', b.barber_name, 'service_name', b.service_name, 'price_cents', b.price_cents,
    'duration_minutes', b.duration_minutes, 'start_at', lower(b.during), 'end_at', upper(b.during),
    'hold_expires_at', b.hold_expires_at, 'version', b.version, 'needs_attention', b.needs_attention)
$$;

-- ───────────────────────── public API (anon) ─────────────────────────
CREATE OR REPLACE FUNCTION public.bb_public_catalog(p_shop text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'shop', jsonb_build_object('name', s.name, 'timezone', s.timezone, 'slot_step_minutes', s.slot_step_minutes,
                               'hold_minutes', s.hold_minutes, 'now', clock_timestamp(),
                               'today', (clock_timestamp() AT TIME ZONE s.timezone)::date,
                               'horizon_days', s.booking_horizon_days),
    'services', coalesce((SELECT jsonb_agg(jsonb_build_object('id', sv.id, 'name', sv.name) ORDER BY sv.sort, sv.name)
                 FROM public.bb_services sv WHERE sv.shop_id = s.id AND sv.active
                  AND EXISTS (SELECT 1 FROM public.bb_offerings o JOIN public.bb_staff st ON st.id = o.barber_id
                               WHERE o.service_id = sv.id AND o.active AND st.active AND st.takes_bookings)), '[]'),
    'barbers', coalesce((SELECT jsonb_agg(jsonb_build_object('id', st.id, 'name', st.name) ORDER BY st.name, st.id)
                 FROM public.bb_staff st WHERE st.shop_id = s.id AND st.active AND st.takes_bookings), '[]'),
    'offerings', coalesce((SELECT jsonb_agg(jsonb_build_object('id', o.id, 'barber_id', o.barber_id, 'service_id', o.service_id,
                   'price_cents', o.price_cents, 'duration_minutes', o.duration_minutes))
                 FROM public.bb_offerings o JOIN public.bb_staff st ON st.id = o.barber_id JOIN public.bb_services sv ON sv.id = o.service_id
                 WHERE o.shop_id = s.id AND o.active AND st.active AND st.takes_bookings AND sv.active), '[]'))
  FROM public.bb_shops s WHERE s.slug = p_shop
$$;

CREATE OR REPLACE FUNCTION public.bb_available_slots(p_shop text, p_service uuid, p_day date, p_barber uuid DEFAULT NULL)
RETURNS TABLE(barber_id uuid, barber_name text, offering_id uuid, start_at timestamptz, end_at timestamptz,
              price_cents int, duration_minutes int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  WITH s AS (SELECT * FROM public.bb_shops WHERE slug = p_shop),
  o AS (
    SELECT o.*, st.name AS bname FROM public.bb_offerings o
      JOIN public.bb_staff st ON st.id = o.barber_id JOIN public.bb_services sv ON sv.id = o.service_id
      JOIN s ON s.id = o.shop_id
     WHERE o.service_id = p_service AND o.active AND st.active AND st.takes_bookings AND sv.active
       AND (p_barber IS NULL OR o.barber_id = p_barber)
       AND p_day BETWEEN (clock_timestamp() AT TIME ZONE s.timezone)::date
                     AND (clock_timestamp() AT TIME ZONE s.timezone)::date + s.booking_horizon_days),
  c AS (
    SELECT o.barber_id, o.bname, o.id AS offering_id, o.price_cents, o.duration_minutes,
           ((p_day + make_interval(mins => m)) AT TIME ZONE s.timezone) AS st
      FROM o CROSS JOIN s
      CROSS JOIN LATERAL public.bb_effective_periods(o.barber_id, p_day) p
      CROSS JOIN LATERAL generate_series(((p.start_min + s.slot_step_minutes - 1) / s.slot_step_minutes) * s.slot_step_minutes,
                                         p.end_min - o.duration_minutes, s.slot_step_minutes) AS m)
  SELECT c.barber_id, c.bname, c.offering_id, c.st, c.st + make_interval(mins => c.duration_minutes),
         c.price_cents, c.duration_minutes
    FROM c
   WHERE c.st > clock_timestamp()
     AND NOT EXISTS (SELECT 1 FROM public.bb_blocks b WHERE b.barber_id = c.barber_id AND b.removed_at IS NULL
                       AND b.during && tstzrange(c.st, c.st + make_interval(mins => c.duration_minutes), '[)'))
     AND NOT EXISTS (SELECT 1 FROM public.bb_bookings k WHERE k.barber_id = c.barber_id
                       AND (k.status = 'confirmed' OR (k.status = 'pending_whatsapp' AND k.hold_expires_at > clock_timestamp()))
                       AND k.during && tstzrange(c.st, c.st + make_interval(mins => c.duration_minutes), '[)'))
   ORDER BY c.st, c.bname, c.barber_id
$$;

-- p_status_token is generated by the browser (>= 32 url-safe chars) and only its hash is stored,
-- so a retry with the same idempotency key can recover the booking without the server re-sending a secret.
CREATE OR REPLACE FUNCTION public.bb_request_booking(
  p_shop text, p_offering uuid, p_start timestamptz, p_name text, p_phone text,
  p_expected_price_cents int, p_expected_duration_minutes int,
  p_idempotency_key uuid, p_status_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE
  s public.bb_shops; o public.bb_offerings; st public.bb_staff; sv public.bb_services; b public.bb_bookings;
  phone text := public.bb_norm_phone(p_phone);
  nm text := btrim(regexp_replace(coalesce(p_name,''), '\s+', ' ', 'g'));
  tok_hash text; req_hash text; problem text; ip text; ip_hash text; n int;
BEGIN
  SELECT * INTO s FROM public.bb_shops WHERE slug = p_shop;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid','field','shop'); END IF;
  IF length(nm) < 2 OR length(nm) > 80 THEN RETURN jsonb_build_object('status','invalid','field','name'); END IF;
  IF phone IS NULL THEN RETURN jsonb_build_object('status','invalid','field','phone'); END IF;
  IF p_idempotency_key IS NULL THEN RETURN jsonb_build_object('status','invalid','field','idempotency_key'); END IF;
  IF p_status_token IS NULL OR p_status_token !~ '^[A-Za-z0-9_-]{32,128}$' THEN
    RETURN jsonb_build_object('status','invalid','field','status_token');
  END IF;
  tok_hash := encode(digest(p_status_token, 'sha256'), 'hex');
  req_hash := md5(concat_ws('|', p_shop, p_offering, p_start, nm, phone, p_expected_price_cents, p_expected_duration_minutes, tok_hash));

  -- same key ⇒ serialize, then replay
  PERFORM pg_advisory_xact_lock(hashtextextended('bb-idem:' || p_idempotency_key::text, 0));
  SELECT * INTO b FROM public.bb_bookings WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF b.request_hash IS DISTINCT FROM req_hash THEN
      RETURN jsonb_build_object('status','idempotency_mismatch');
    END IF;
    PERFORM public.bb_expire_stale(b.barber_id);
    SELECT * INTO b FROM public.bb_bookings WHERE id = b.id;
    RETURN jsonb_build_object('status','existing','booking', public.bb_booking_json(b),
                              'whatsapp_number', coalesce((SELECT whatsapp_number FROM public.bb_staff WHERE id = b.barber_id), s.whatsapp_number));
  END IF;

  SELECT * INTO o FROM public.bb_offerings WHERE id = p_offering AND shop_id = s.id;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid','field','offering'); END IF;

  -- per-barber lock: serializes with schedule edits, manual bookings and other holds
  SELECT * INTO st FROM public.bb_staff WHERE id = o.barber_id FOR UPDATE;
  SELECT * INTO o FROM public.bb_offerings WHERE id = p_offering;          -- re-read after the lock
  SELECT * INTO sv FROM public.bb_services WHERE id = o.service_id;
  IF NOT (o.active AND st.active AND st.takes_bookings AND sv.active) THEN
    RETURN jsonb_build_object('status','offering_unavailable');
  END IF;
  IF o.price_cents <> p_expected_price_cents OR o.duration_minutes <> p_expected_duration_minutes THEN
    RETURN jsonb_build_object('status','terms_changed','offering', jsonb_build_object(
      'id', o.id, 'price_cents', o.price_cents, 'duration_minutes', o.duration_minutes,
      'end_at', p_start + make_interval(mins => o.duration_minutes)));
  END IF;

  -- anti-abuse
  ip := split_part(coalesce(current_setting('request.headers', true)::json ->> 'x-forwarded-for', ''), ',', 1);
  ip_hash := CASE WHEN ip <> '' THEN md5('bb' || ip) END;
  PERFORM pg_advisory_xact_lock(hashtextextended('bb-phone:' || s.id::text || phone, 0));
  SELECT count(*) INTO n FROM public.bb_bookings
   WHERE shop_id = s.id AND source = 'public' AND created_at > clock_timestamp() - interval '1 hour'
     AND (customer_phone = phone OR (ip_hash IS NOT NULL AND client_ip_hash = ip_hash));
  IF n >= s.max_requests_per_phone_hour THEN RETURN jsonb_build_object('status','rate_limited'); END IF;
  SELECT count(*) INTO n FROM public.bb_bookings
   WHERE shop_id = s.id AND customer_phone = phone AND status = 'pending_whatsapp' AND hold_expires_at > clock_timestamp();
  IF n >= s.max_active_holds_per_phone THEN RETURN jsonb_build_object('status','too_many_holds'); END IF;

  PERFORM public.bb_expire_stale(st.id);
  problem := public.bb_slot_problem(st.id, p_start, o.duration_minutes);
  IF problem IS NOT NULL THEN RETURN jsonb_build_object('status','slot_unavailable','reason',problem); END IF;

  BEGIN
    INSERT INTO public.bb_bookings(shop_id, barber_id, offering_id, service_id, barber_name, service_name,
        price_cents, duration_minutes, during, status, source, customer_name, customer_phone, reference,
        status_token_hash, idempotency_key, request_hash, client_ip_hash, hold_expires_at)
    VALUES (s.id, st.id, o.id, sv.id, st.name, sv.name, o.price_cents, o.duration_minutes,
        tstzrange(p_start, p_start + make_interval(mins => o.duration_minutes), '[)'),
        'pending_whatsapp', 'public', nm, phone, public.bb_new_reference(s.ref_prefix),
        tok_hash, p_idempotency_key, req_hash, ip_hash, clock_timestamp() + make_interval(mins => s.hold_minutes))
    RETURNING * INTO b;
  EXCEPTION WHEN exclusion_violation THEN
    RETURN jsonb_build_object('status','slot_unavailable','reason','taken');
  END;
  PERFORM public.bb_log(b.id, 'customer', NULL, 'pending_whatsapp', 'pedido pelo site');
  RETURN jsonb_build_object('status','created','booking', public.bb_booking_json(b),
                            'whatsapp_number', coalesce(st.whatsapp_number, s.whatsapp_number));
END $$;

CREATE OR REPLACE FUNCTION public.bb_booking_status(p_status_token text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, pg_temp AS $$
DECLARE b public.bb_bookings; nb public.bb_bookings; s public.bb_shops;
BEGIN
  IF p_status_token IS NULL OR p_status_token !~ '^[A-Za-z0-9_-]{32,128}$' THEN RETURN jsonb_build_object('status','not_found'); END IF;
  SELECT * INTO b FROM public.bb_bookings WHERE status_token_hash = encode(digest(p_status_token,'sha256'),'hex');
  IF NOT FOUND THEN RETURN jsonb_build_object('status','not_found'); END IF;
  SELECT * INTO s FROM public.bb_shops WHERE id = b.shop_id;
  -- informational only: a lapsed hold reads as expired even before anyone writes it
  IF b.rescheduled_to IS NOT NULL THEN SELECT * INTO nb FROM public.bb_bookings WHERE id = b.rescheduled_to; END IF;
  RETURN jsonb_build_object('status','ok',
    'booking', public.bb_booking_json(b) || jsonb_build_object(
        'status', CASE WHEN b.status = 'pending_whatsapp' AND b.hold_expires_at <= clock_timestamp() THEN 'expired' ELSE b.status END,
        'first_name', split_part(b.customer_name,' ',1)),
    'moved_to', CASE WHEN nb.id IS NOT NULL THEN jsonb_build_object('reference', nb.reference, 'status', nb.status,
                   'start_at', lower(nb.during), 'end_at', upper(nb.during), 'barber_name', nb.barber_name) END,
    'shop', jsonb_build_object('name', s.name, 'timezone', s.timezone),
    'whatsapp_number', coalesce((SELECT whatsapp_number FROM public.bb_staff WHERE id = b.barber_id), s.whatsapp_number),
    'now', clock_timestamp());
END $$;

-- ───────────────────────── staff API (authenticated) ─────────────────────────
CREATE OR REPLACE FUNCTION public.bb_transition(p_booking uuid, p_to text, p_expected_version int DEFAULT NULL, p_reason text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b public.bb_bookings; me public.bb_staff; from_s text;
BEGIN
  SELECT * INTO b FROM public.bb_bookings WHERE id = p_booking FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','not_found'); END IF;
  me := public.bb_actor_for_barber(b.barber_id);
  IF p_expected_version IS NOT NULL AND p_expected_version <> b.version THEN
    RETURN jsonb_build_object('status','stale','booking', public.bb_booking_json(b));
  END IF;
  from_s := b.status;
  IF p_to = 'confirmed' THEN
    IF b.status = 'pending_whatsapp' AND b.hold_expires_at <= clock_timestamp() THEN
      UPDATE public.bb_bookings SET status='expired', expired_at=clock_timestamp(), updated_at=clock_timestamp(), version=version+1
       WHERE id = b.id RETURNING * INTO b;
      PERFORM public.bb_log(b.id, 'system', from_s, 'expired', 'prazo acabou antes da confirmação');
      RETURN jsonb_build_object('status','expired','booking', public.bb_booking_json(b));
    END IF;
    IF b.status <> 'pending_whatsapp' THEN RETURN jsonb_build_object('status','invalid_transition','booking', public.bb_booking_json(b)); END IF;
    UPDATE public.bb_bookings SET status='confirmed', confirmed_at=clock_timestamp(), confirmed_by=auth.uid(), confirmed_via='staff',
           phone_verified=true, updated_at=clock_timestamp(), version=version+1 WHERE id = b.id RETURNING * INTO b;
  ELSIF p_to = 'cancelled' THEN
    IF b.status NOT IN ('pending_whatsapp','confirmed') THEN RETURN jsonb_build_object('status','invalid_transition','booking', public.bb_booking_json(b)); END IF;
    UPDATE public.bb_bookings SET status='cancelled', cancelled_at=clock_timestamp(), cancelled_by=auth.uid(), cancel_reason=p_reason,
           updated_at=clock_timestamp(), version=version+1 WHERE id = b.id RETURNING * INTO b;
  ELSIF p_to IN ('completed','no_show') THEN
    IF b.status <> 'confirmed' OR lower(b.during) > clock_timestamp() THEN
      RETURN jsonb_build_object('status','invalid_transition','booking', public.bb_booking_json(b));
    END IF;
    UPDATE public.bb_bookings SET status=p_to, updated_at=clock_timestamp(), version=version+1 WHERE id = b.id RETURNING * INTO b;
  ELSE
    RETURN jsonb_build_object('status','invalid_transition');
  END IF;
  PERFORM public.bb_log(b.id, 'staff', from_s, b.status, coalesce(p_reason, CASE WHEN me.id <> b.barber_id THEN 'feito pelo dono' END), me.id);
  RETURN jsonb_build_object('status','ok','booking', public.bb_booking_json(b));
END $$;

CREATE OR REPLACE FUNCTION public.bb_manual_booking(p_offering uuid, p_start timestamptz, p_name text, p_phone text, p_idempotency_key uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE o public.bb_offerings; st public.bb_staff; sv public.bb_services; s public.bb_shops; me public.bb_staff; b public.bb_bookings;
  phone text := public.bb_norm_phone(p_phone); nm text := btrim(coalesce(p_name,'')); problem text; req_hash text;
BEGIN
  SELECT * INTO o FROM public.bb_offerings WHERE id = p_offering;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','invalid','field','offering'); END IF;
  me := public.bb_actor_for_barber(o.barber_id);
  IF length(nm) < 2 THEN RETURN jsonb_build_object('status','invalid','field','name'); END IF;
  IF phone IS NULL THEN RETURN jsonb_build_object('status','invalid','field','phone'); END IF;
  IF p_idempotency_key IS NULL THEN RETURN jsonb_build_object('status','invalid','field','idempotency_key'); END IF;
  req_hash := md5(concat_ws('|', 'manual', p_offering, p_start, nm, phone));
  PERFORM pg_advisory_xact_lock(hashtextextended('bb-idem:' || p_idempotency_key::text, 0));
  SELECT * INTO b FROM public.bb_bookings WHERE idempotency_key = p_idempotency_key;
  IF FOUND THEN
    IF b.request_hash IS DISTINCT FROM req_hash THEN RETURN jsonb_build_object('status','idempotency_mismatch'); END IF;
    RETURN jsonb_build_object('status','existing','booking', public.bb_booking_json(b));
  END IF;
  SELECT * INTO st FROM public.bb_staff WHERE id = o.barber_id FOR UPDATE;
  SELECT * INTO o FROM public.bb_offerings WHERE id = p_offering;
  SELECT * INTO sv FROM public.bb_services WHERE id = o.service_id;
  SELECT * INTO s FROM public.bb_shops WHERE id = st.shop_id;
  IF NOT (o.active AND st.active AND sv.active) THEN RETURN jsonb_build_object('status','offering_unavailable'); END IF;
  PERFORM public.bb_expire_stale(st.id);
  problem := public.bb_slot_problem(st.id, p_start, o.duration_minutes);
  IF problem IS NOT NULL THEN RETURN jsonb_build_object('status','slot_unavailable','reason',problem); END IF;
  BEGIN
    INSERT INTO public.bb_bookings(shop_id, barber_id, offering_id, service_id, barber_name, service_name, price_cents,
        duration_minutes, during, status, source, customer_name, customer_phone, reference, idempotency_key, request_hash,
        confirmed_at, confirmed_by, confirmed_via, created_by)
    VALUES (s.id, st.id, o.id, sv.id, st.name, sv.name, o.price_cents, o.duration_minutes,
        tstzrange(p_start, p_start + make_interval(mins => o.duration_minutes), '[)'), 'confirmed', 'manual', nm, phone,
        public.bb_new_reference(s.ref_prefix), p_idempotency_key, req_hash, clock_timestamp(), auth.uid(), 'manual', auth.uid())
    RETURNING * INTO b;
  EXCEPTION WHEN exclusion_violation THEN
    RETURN jsonb_build_object('status','slot_unavailable','reason','taken');
  END;
  PERFORM public.bb_log(b.id, 'staff', NULL, 'confirmed', 'agendamento manual', me.id);
  RETURN jsonb_build_object('status','created','booking', public.bb_booking_json(b));
END $$;

-- Secures the replacement and transitions the original in one transaction.
CREATE OR REPLACE FUNCTION public.bb_reschedule(p_booking uuid, p_new_start timestamptz, p_new_barber uuid DEFAULT NULL, p_expected_version int DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b public.bb_bookings; nb public.bb_bookings; me public.bb_staff; tgt public.bb_staff; o public.bb_offerings;
  price int; dur int; problem text; a uuid; z uuid;
BEGIN
  SELECT * INTO b FROM public.bb_bookings WHERE id = p_booking;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','not_found'); END IF;
  me := public.bb_actor_for_barber(b.barber_id);
  p_new_barber := coalesce(p_new_barber, b.barber_id);
  PERFORM public.bb_actor_for_barber(p_new_barber);
  -- consistent lock order across the two barbers
  a := LEAST(b.barber_id, p_new_barber); z := GREATEST(b.barber_id, p_new_barber);
  PERFORM 1 FROM public.bb_staff WHERE id = a FOR UPDATE;
  PERFORM 1 FROM public.bb_staff WHERE id = z FOR UPDATE;
  SELECT * INTO b FROM public.bb_bookings WHERE id = p_booking FOR UPDATE;
  IF p_expected_version IS NOT NULL AND p_expected_version <> b.version THEN
    RETURN jsonb_build_object('status','stale','booking', public.bb_booking_json(b));
  END IF;
  IF b.status <> 'confirmed' THEN RETURN jsonb_build_object('status','invalid_transition','booking', public.bb_booking_json(b)); END IF;
  SELECT * INTO tgt FROM public.bb_staff WHERE id = p_new_barber;
  IF tgt.shop_id <> b.shop_id OR NOT tgt.active THEN RETURN jsonb_build_object('status','invalid','field','barber'); END IF;
  IF p_new_barber = b.barber_id THEN
    price := b.price_cents; dur := b.duration_minutes; o.id := b.offering_id;
  ELSE
    SELECT * INTO o FROM public.bb_offerings WHERE barber_id = p_new_barber AND service_id = b.service_id AND active;
    IF NOT FOUND THEN RETURN jsonb_build_object('status','offering_unavailable'); END IF;
    price := o.price_cents; dur := o.duration_minutes;
  END IF;
  PERFORM public.bb_expire_stale(a); PERFORM public.bb_expire_stale(z);
  problem := public.bb_slot_problem(p_new_barber, p_new_start, dur);
  IF problem IS NOT NULL THEN RETURN jsonb_build_object('status','slot_unavailable','reason',problem); END IF;
  BEGIN
    UPDATE public.bb_bookings SET status='rescheduled', updated_at=clock_timestamp(), version=version+1 WHERE id = b.id;
    INSERT INTO public.bb_bookings(shop_id, barber_id, offering_id, service_id, barber_name, service_name, price_cents, duration_minutes,
        during, status, source, customer_name, customer_phone, phone_verified, reference, rescheduled_from,
        confirmed_at, confirmed_by, confirmed_via, created_by)
    VALUES (b.shop_id, tgt.id, o.id, b.service_id, tgt.name, b.service_name, price, dur,
        tstzrange(p_new_start, p_new_start + make_interval(mins => dur), '[)'), 'confirmed', 'reschedule', b.customer_name,
        b.customer_phone, b.phone_verified, public.bb_new_reference((SELECT ref_prefix FROM public.bb_shops WHERE id = b.shop_id)),
        b.id, clock_timestamp(), auth.uid(), 'reschedule', auth.uid())
    RETURNING * INTO nb;
    UPDATE public.bb_bookings SET rescheduled_to = nb.id WHERE id = b.id RETURNING * INTO b;
  EXCEPTION WHEN exclusion_violation THEN
    RETURN jsonb_build_object('status','slot_unavailable','reason','taken');
  END;
  PERFORM public.bb_log(b.id, 'staff', 'confirmed', 'rescheduled', 'remarcado para ' || nb.reference, me.id);
  PERFORM public.bb_log(nb.id, 'staff', NULL, 'confirmed', 'remarcação de ' || b.reference, me.id);
  RETURN jsonb_build_object('status','ok','booking', public.bb_booking_json(nb), 'original', public.bb_booking_json(b));
END $$;

-- Parses [{"start":"11:00","end":"12:30"}, …] into sorted, merged minute ranges; raises on bad input.
CREATE OR REPLACE FUNCTION public.bb_parse_periods(p jsonb) RETURNS TABLE(start_min int, end_min int)
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE r record; cur_s int; cur_e int; first boolean := true;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'array' THEN RAISE EXCEPTION 'periods_must_be_array' USING ERRCODE = '22023'; END IF;
  FOR r IN
    SELECT (split_part(e->>'start',':',1)::int*60 + split_part(e->>'start',':',2)::int) s,
           (split_part(e->>'end',':',1)::int*60 + split_part(e->>'end',':',2)::int) f
      FROM jsonb_array_elements(p) e ORDER BY 1, 2
  LOOP
    IF r.s IS NULL OR r.f IS NULL OR r.s < 0 OR r.f > 1440 OR r.s % 5 <> 0 OR r.f % 5 <> 0 THEN
      RAISE EXCEPTION 'invalid_time' USING ERRCODE = '22023'; END IF;
    IF r.s >= r.f THEN RAISE EXCEPTION 'reversed_or_empty_period' USING ERRCODE = '22023'; END IF;
    IF first THEN cur_s := r.s; cur_e := r.f; first := false;
    ELSIF r.s < cur_e THEN RAISE EXCEPTION 'overlapping_periods' USING ERRCODE = '22023';  -- duplicates land here too
    ELSIF r.s = cur_e THEN cur_e := r.f;                                                   -- adjacent: merged
    ELSE start_min := cur_s; end_min := cur_e; RETURN NEXT; cur_s := r.s; cur_e := r.f; END IF;
  END LOOP;
  IF NOT first THEN start_min := cur_s; end_min := cur_e; RETURN NEXT; END IF;
END $$;

-- Active future bookings of a barber that would not fit a proposed rule.
CREATE OR REPLACE FUNCTION public.bb_impacts(p_barber uuid) RETURNS SETOF public.bb_bookings
LANGUAGE sql STABLE AS $$
  SELECT k.* FROM public.bb_bookings k JOIN public.bb_shops s ON s.id = k.shop_id
   WHERE k.barber_id = p_barber AND upper(k.during) > clock_timestamp()
     AND (k.status = 'confirmed' OR (k.status = 'pending_whatsapp' AND k.hold_expires_at > clock_timestamp()))
     AND (
       NOT EXISTS (SELECT 1 FROM public.bb_effective_periods(p_barber, (lower(k.during) AT TIME ZONE s.timezone)::date) p
                    WHERE extract(epoch FROM (lower(k.during) AT TIME ZONE s.timezone)::time)/60 >= p.start_min
                      AND extract(epoch FROM (lower(k.during) AT TIME ZONE s.timezone)::time)/60 + k.duration_minutes <= p.end_min)
       OR EXISTS (SELECT 1 FROM public.bb_blocks bl WHERE bl.barber_id = p_barber AND bl.removed_at IS NULL AND bl.during && k.during))
$$;

-- Applies a schedule change inside a savepoint, measures the impact, and keeps it only when acknowledged.
CREATE OR REPLACE FUNCTION public.bb_finish_schedule_change(p_barber uuid, p_ack uuid[], p_note text, me public.bb_staff)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE imp jsonb; ids uuid[];
BEGIN
  -- everything affected is reported; only ones not already flagged need a fresh acknowledgement
  SELECT coalesce(jsonb_agg(public.bb_booking_json(i) ORDER BY lower(i.during)), '[]'),
         coalesce(array_agg(i.id) FILTER (WHERE NOT i.needs_attention), '{}')
    INTO imp, ids FROM public.bb_impacts(p_barber) i;
  IF NOT (ids <@ coalesce(p_ack, '{}')) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'bb_preview', DETAIL = imp::text;
  END IF;
  UPDATE public.bb_bookings SET needs_attention = true, attention_note = p_note, updated_at = clock_timestamp()
   WHERE id = ANY(ids) AND NOT needs_attention;
  RETURN jsonb_build_object('status','saved','impacts', imp);
END $$;

CREATE OR REPLACE FUNCTION public.bb_save_weekly(p_barber uuid, p_weekday int, p_periods jsonb, p_ack uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me public.bb_staff; res jsonb;
BEGIN
  me := public.bb_actor_for_barber(p_barber);
  PERFORM 1 FROM public.bb_staff WHERE id = p_barber FOR UPDATE;
  BEGIN
    DELETE FROM public.bb_weekly_periods WHERE barber_id = p_barber AND weekday = p_weekday;
    INSERT INTO public.bb_weekly_periods(barber_id, weekday, start_min, end_min)
      SELECT p_barber, p_weekday, x.start_min, x.end_min FROM public.bb_parse_periods(p_periods) x;
    res := public.bb_finish_schedule_change(p_barber, p_ack, 'fora do horário semanal novo', me);
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM = 'bb_preview' THEN
        DECLARE d text; BEGIN GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
          RETURN jsonb_build_object('status','preview','impacts', d::jsonb); END;
      END IF; RAISE;
    WHEN invalid_parameter_value THEN RETURN jsonb_build_object('status','invalid','reason',SQLERRM);
  END;
  RETURN res;
END $$;

-- p_periods NULL removes the date rule (weekly schedule returns); [] marks a day off.
CREATE OR REPLACE FUNCTION public.bb_save_date(p_barber uuid, p_day date, p_periods jsonb, p_ack uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me public.bb_staff; res jsonb;
BEGIN
  me := public.bb_actor_for_barber(p_barber);
  PERFORM 1 FROM public.bb_staff WHERE id = p_barber FOR UPDATE;
  BEGIN
    DELETE FROM public.bb_date_overrides WHERE barber_id = p_barber AND day = p_day;
    IF p_periods IS NOT NULL THEN
      INSERT INTO public.bb_date_overrides(barber_id, day) VALUES (p_barber, p_day);
      INSERT INTO public.bb_date_periods(barber_id, day, start_min, end_min)
        SELECT p_barber, p_day, x.start_min, x.end_min FROM public.bb_parse_periods(p_periods) x;
    END IF;
    res := public.bb_finish_schedule_change(p_barber, p_ack, 'fora do horário do dia ' || to_char(p_day,'DD/MM'), me);
  EXCEPTION
    WHEN raise_exception THEN
      IF SQLERRM = 'bb_preview' THEN
        DECLARE d text; BEGIN GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
          RETURN jsonb_build_object('status','preview','impacts', d::jsonb); END;
      END IF; RAISE;
    WHEN invalid_parameter_value THEN RETURN jsonb_build_object('status','invalid','reason',SQLERRM);
  END;
  RETURN res;
END $$;

CREATE OR REPLACE FUNCTION public.bb_add_block(p_barber uuid, p_start timestamptz, p_end timestamptz, p_reason text, p_ack uuid[] DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me public.bb_staff; res jsonb;
BEGIN
  me := public.bb_actor_for_barber(p_barber);
  IF p_end <= p_start THEN RETURN jsonb_build_object('status','invalid','reason','reversed_or_empty_period'); END IF;
  PERFORM 1 FROM public.bb_staff WHERE id = p_barber FOR UPDATE;
  BEGIN
    INSERT INTO public.bb_blocks(barber_id, during, reason, created_by) VALUES (p_barber, tstzrange(p_start, p_end, '[)'), p_reason, auth.uid());
    res := public.bb_finish_schedule_change(p_barber, p_ack, 'bloqueio: ' || coalesce(p_reason,''), me);
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM = 'bb_preview' THEN
      DECLARE d text; BEGIN GET STACKED DIAGNOSTICS d = PG_EXCEPTION_DETAIL;
        RETURN jsonb_build_object('status','preview','impacts', d::jsonb); END;
    END IF; RAISE;
  END;
  RETURN res;
END $$;

CREATE OR REPLACE FUNCTION public.bb_remove_block(p_block uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE bl public.bb_blocks;
BEGIN
  SELECT * INTO bl FROM public.bb_blocks WHERE id = p_block;
  IF NOT FOUND THEN RETURN jsonb_build_object('status','not_found'); END IF;
  PERFORM public.bb_actor_for_barber(bl.barber_id);
  UPDATE public.bb_blocks SET removed_at = clock_timestamp(), removed_by = auth.uid() WHERE id = p_block AND removed_at IS NULL;
  RETURN jsonb_build_object('status','ok');
END $$;

CREATE OR REPLACE FUNCTION public.bb_save_offering(p_barber uuid, p_service uuid, p_price_cents int, p_duration_minutes int, p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me public.bb_staff; st public.bb_staff; o public.bb_offerings;
BEGIN
  me := public.bb_actor_for_barber(p_barber);
  SELECT * INTO st FROM public.bb_staff WHERE id = p_barber;
  IF NOT EXISTS (SELECT 1 FROM public.bb_services WHERE id = p_service AND shop_id = st.shop_id) THEN
    RETURN jsonb_build_object('status','invalid','field','service'); END IF;
  IF p_price_cents IS NULL OR p_price_cents <= 0 OR p_duration_minutes IS NULL OR p_duration_minutes < 5 OR p_duration_minutes > 480 THEN
    RETURN jsonb_build_object('status','invalid','field','terms'); END IF;
  INSERT INTO public.bb_offerings(shop_id, barber_id, service_id, price_cents, duration_minutes, active)
  VALUES (st.shop_id, p_barber, p_service, p_price_cents, p_duration_minutes, coalesce(p_active, true))
  ON CONFLICT (barber_id, service_id) DO UPDATE SET price_cents = EXCLUDED.price_cents, duration_minutes = EXCLUDED.duration_minutes,
     active = EXCLUDED.active, version = bb_offerings.version + 1, updated_at = clock_timestamp()
  RETURNING * INTO o;
  RETURN jsonb_build_object('status','ok','offering', to_jsonb(o));
END $$;

CREATE OR REPLACE FUNCTION public.bb_save_service(p_shop uuid, p_service uuid, p_name text, p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE me public.bb_staff := public.bb_me(p_shop); sv public.bb_services;
BEGIN
  IF me.id IS NULL OR me.role <> 'owner' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF p_service IS NULL THEN
    INSERT INTO public.bb_services(shop_id, name, active) VALUES (p_shop, btrim(p_name), coalesce(p_active,true)) RETURNING * INTO sv;
  ELSE
    UPDATE public.bb_services SET name = coalesce(btrim(p_name), name), active = coalesce(p_active, active)
     WHERE id = p_service AND shop_id = p_shop RETURNING * INTO sv;
  END IF;
  RETURN jsonb_build_object('status','ok','service', to_jsonb(sv));
END $$;

CREATE OR REPLACE FUNCTION public.bb_set_staff_active(p_staff uuid, p_active boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE st public.bb_staff; me public.bb_staff;
BEGIN
  SELECT * INTO st FROM public.bb_staff WHERE id = p_staff;
  me := public.bb_me(st.shop_id);
  IF me.id IS NULL OR me.role <> 'owner' THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  UPDATE public.bb_staff SET active = p_active WHERE id = p_staff;   -- bookings are kept; snapshots hold the names
  RETURN jsonb_build_object('status','ok');
END $$;

-- Demo only: a signed-in visitor takes a seat (barber or owner) in a shop marked demo_open.
CREATE OR REPLACE FUNCTION public.bb_demo_enter(p_staff uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE st public.bb_staff;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  SELECT st2.* INTO st FROM public.bb_staff st2 JOIN public.bb_shops sh ON sh.id = st2.shop_id
   WHERE st2.id = p_staff AND sh.demo_open AND st2.active;
  IF NOT FOUND THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.bb_staff_logins(user_id, staff_id, shop_id) VALUES (auth.uid(), st.id, st.shop_id)
  ON CONFLICT (user_id, shop_id) DO UPDATE SET staff_id = EXCLUDED.staff_id, created_at = now();
  RETURN jsonb_build_object('status','ok','staff', jsonb_build_object('id', st.id, 'name', st.name, 'role', st.role));
END $$;

CREATE OR REPLACE FUNCTION public.bb_whoami(p_shop text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object('shop', jsonb_build_object('id', s.id, 'name', s.name, 'timezone', s.timezone, 'demo_open', s.demo_open,
           'whatsapp_number', s.whatsapp_number),
         'me', (SELECT jsonb_build_object('id', me.id, 'name', me.name, 'role', me.role) FROM public.bb_me(s.id) me WHERE me.id IS NOT NULL),
         'seats', CASE WHEN s.demo_open THEN (SELECT jsonb_agg(jsonb_build_object('id', st.id, 'name', st.name, 'role', st.role) ORDER BY st.role DESC, st.name)
                   FROM public.bb_staff st WHERE st.shop_id = s.id AND st.active) END)
  FROM public.bb_shops s WHERE s.slug = p_shop
$$;

-- Tidy-up only; correctness never depends on it.
CREATE OR REPLACE FUNCTION public.bb_expire_all() RETURNS int
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r record; n int := 0;
BEGIN
  FOR r IN SELECT DISTINCT barber_id FROM public.bb_bookings WHERE status='pending_whatsapp' AND hold_expires_at <= clock_timestamp() LOOP
    PERFORM 1 FROM public.bb_staff WHERE id = r.barber_id FOR UPDATE;
    n := n + public.bb_expire_stale(r.barber_id);
  END LOOP;
  RETURN n;
END $$;

-- ───────────────────────── official WhatsApp webhook (service_role only) ─────────────────────────
-- Signature verification happens in the edge function before this is called.
CREATE OR REPLACE FUNCTION public.bb_whatsapp_inbound(p_provider_message_id text, p_from text, p_to text, p_body text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE ref text; b public.bb_bookings; s public.bb_shops; v_outcome text; from_n text := public.bb_norm_phone(p_from);
  to_n text := '+' || regexp_replace(coalesce(p_to,''), '\D', '', 'g'); inserted int;
BEGIN
  INSERT INTO public.bb_webhook_messages(provider_message_id, from_phone, to_phone, body)
  VALUES (p_provider_message_id, p_from, p_to, left(p_body, 500)) ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted = 0 THEN RETURN jsonb_build_object('status','duplicate'); END IF;
  ref := upper(substring(coalesce(p_body,'') FROM '(?i)\m([A-Z]{2}-[A-HJ-KM-NP-Z2-9]{4})\M'));
  IF ref IS NULL THEN v_outcome := 'no_reference';
  ELSE
    SELECT * INTO b FROM public.bb_bookings WHERE reference = ref FOR UPDATE;
    IF NOT FOUND THEN v_outcome := 'unknown_reference';
    ELSE
      SELECT * INTO s FROM public.bb_shops WHERE id = b.shop_id;
      IF to_n NOT IN (s.whatsapp_number, coalesce((SELECT whatsapp_number FROM public.bb_staff WHERE id = b.barber_id), '')) THEN
        v_outcome := 'wrong_destination';
      ELSIF from_n IS DISTINCT FROM b.customer_phone THEN v_outcome := 'wrong_sender';
      ELSIF b.status = 'confirmed' THEN v_outcome := 'already_confirmed';
      ELSIF b.status <> 'pending_whatsapp' OR b.hold_expires_at <= clock_timestamp() THEN
        IF b.status = 'pending_whatsapp' THEN
          UPDATE public.bb_bookings SET status='expired', expired_at=clock_timestamp(), updated_at=clock_timestamp(), version=version+1 WHERE id=b.id;
          PERFORM public.bb_log(b.id, 'system', 'pending_whatsapp', 'expired', 'mensagem chegou depois do prazo');
        END IF;
        v_outcome := 'expired';
      ELSE
        UPDATE public.bb_bookings SET status='confirmed', confirmed_at=clock_timestamp(), confirmed_via='whatsapp_webhook',
               phone_verified=true, updated_at=clock_timestamp(), version=version+1 WHERE id=b.id;
        PERFORM public.bb_log(b.id, 'webhook', 'pending_whatsapp', 'confirmed', 'mensagem ' || p_provider_message_id);
        v_outcome := 'confirmed';
      END IF;
    END IF;
  END IF;
  UPDATE public.bb_webhook_messages SET outcome = v_outcome, booking_id = b.id WHERE provider_message_id = p_provider_message_id;
  RETURN jsonb_build_object('status', v_outcome, 'reference', ref);
END $$;

-- ───────────────────────── RLS and grants ─────────────────────────
ALTER TABLE public.bb_shops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_offerings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_weekly_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_date_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_date_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_booking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_webhook_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bb_staff_logins ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.bb_is_staff(p_shop uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS $$ SELECT (public.bb_me(p_shop)).id IS NOT NULL $$;
CREATE OR REPLACE FUNCTION public.bb_can_see_barber(p_barber uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.bb_staff b JOIN public.bb_staff_logins l ON l.shop_id = b.shop_id
                  JOIN public.bb_staff me ON me.id = l.staff_id
                  WHERE b.id = p_barber AND l.user_id = auth.uid() AND me.active AND (me.id = b.id OR me.role = 'owner'))
$$;

CREATE POLICY bb_shops_staff ON public.bb_shops FOR SELECT TO authenticated USING (public.bb_is_staff(id));
CREATE POLICY bb_staff_staff ON public.bb_staff FOR SELECT TO authenticated USING (public.bb_is_staff(shop_id));
CREATE POLICY bb_services_staff ON public.bb_services FOR SELECT TO authenticated USING (public.bb_is_staff(shop_id));
CREATE POLICY bb_offerings_staff ON public.bb_offerings FOR SELECT TO authenticated USING (public.bb_is_staff(shop_id));
CREATE POLICY bb_weekly_staff ON public.bb_weekly_periods FOR SELECT TO authenticated USING (public.bb_can_see_barber(barber_id));
CREATE POLICY bb_dov_staff ON public.bb_date_overrides FOR SELECT TO authenticated USING (public.bb_can_see_barber(barber_id));
CREATE POLICY bb_dp_staff ON public.bb_date_periods FOR SELECT TO authenticated USING (public.bb_can_see_barber(barber_id));
CREATE POLICY bb_blocks_staff ON public.bb_blocks FOR SELECT TO authenticated USING (public.bb_can_see_barber(barber_id));
CREATE POLICY bb_bookings_staff ON public.bb_bookings FOR SELECT TO authenticated USING (public.bb_can_see_barber(barber_id));
CREATE POLICY bb_events_staff ON public.bb_booking_events FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.bb_bookings k WHERE k.id = booking_id AND public.bb_can_see_barber(k.barber_id)));

REVOKE ALL ON public.bb_shops, public.bb_staff, public.bb_services, public.bb_offerings, public.bb_weekly_periods,
  public.bb_date_overrides, public.bb_date_periods, public.bb_blocks, public.bb_bookings, public.bb_booking_events,
  public.bb_webhook_messages, public.bb_staff_logins FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.bb_shops, public.bb_staff, public.bb_services, public.bb_offerings, public.bb_weekly_periods,
  public.bb_date_overrides, public.bb_date_periods, public.bb_blocks, public.bb_bookings, public.bb_booking_events TO authenticated;
-- the token hash, request hash and ip hash are not for the dashboard either
REVOKE SELECT ON public.bb_bookings FROM authenticated;
GRANT SELECT (id, shop_id, barber_id, offering_id, service_id, barber_name, service_name, price_cents, duration_minutes, during,
  status, source, customer_name, customer_phone, phone_verified, reference, hold_expires_at, needs_attention, attention_note,
  confirmed_at, confirmed_by, confirmed_via, cancelled_at, cancelled_by, cancel_reason, expired_at, rescheduled_from, rescheduled_to,
  created_by, created_at, updated_at, version) ON public.bb_bookings TO authenticated;

DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'bb\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
  END LOOP;
END $$;
GRANT EXECUTE ON FUNCTION public.bb_public_catalog(text), public.bb_available_slots(text, uuid, date, uuid),
  public.bb_request_booking(text, uuid, timestamptz, text, text, int, int, uuid, text),
  public.bb_booking_status(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bb_whoami(text) TO anon;
GRANT EXECUTE ON FUNCTION public.bb_transition(uuid, text, int, text), public.bb_manual_booking(uuid, timestamptz, text, text, uuid),
  public.bb_reschedule(uuid, timestamptz, uuid, int), public.bb_save_weekly(uuid, int, jsonb, uuid[]),
  public.bb_save_date(uuid, date, jsonb, uuid[]), public.bb_add_block(uuid, timestamptz, timestamptz, text, uuid[]),
  public.bb_remove_block(uuid), public.bb_save_offering(uuid, uuid, int, int, boolean),
  public.bb_save_service(uuid, uuid, text, boolean), public.bb_set_staff_active(uuid, boolean),
  public.bb_is_staff(uuid), public.bb_can_see_barber(uuid), public.bb_demo_enter(uuid), public.bb_whoami(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bb_whatsapp_inbound(text, text, text, text), public.bb_expire_all() TO service_role;

-- pin search_path on the internal helpers too
ALTER FUNCTION public.bb_norm_phone(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_hhmm(int) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_effective_periods(uuid, date) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_slot_problem(uuid, timestamptz, int) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_expire_stale(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_log(uuid, text, text, text, text, uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_new_reference(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_booking_json(public.bb_bookings) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_parse_periods(jsonb) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_impacts(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.bb_finish_schedule_change(uuid, uuid[], text, public.bb_staff) SET search_path = public, pg_temp;
