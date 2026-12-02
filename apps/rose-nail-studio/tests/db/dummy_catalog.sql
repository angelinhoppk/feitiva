-- Stand-ins for objects owned by the other demos in the shared Supabase project.
create table if not exists appointments (id uuid primary key default gen_random_uuid(), starts_at timestamptz);
create table if not exists professionals (id uuid primary key default gen_random_uuid(), name text);
create table if not exists nc_orders (id bigint generated always as identity primary key, total_cents int);
create or replace function nc_total(p int) returns int language sql immutable as $$ select p $$;
do $$ begin create type nc_status as enum ('open','closed'); exception when duplicate_object then null; end $$;
