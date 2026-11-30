-- Maison Rosé — FEI-002-A: modelo de dados (catálogo, custos, fichas técnicas, simulações, encomendas, capacidade)
-- Postgres 15+/Supabase. Dinheiro em centavos (integer) nas colunas persistidas; custo unitário de ingrediente em numeric.

create extension if not exists pgcrypto;

-- ---------- Administração ----------
create table public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- ---------- Unidades ----------
create table public.units (
  code text primary key,
  dimension text not null check (dimension in ('massa', 'volume', 'unidade')),
  to_base numeric not null check (to_base > 0)
);
insert into public.units (code, dimension, to_base) values
  ('g', 'massa', 1), ('kg', 'massa', 1000), ('ml', 'volume', 1), ('l', 'volume', 1000), ('un', 'unidade', 1);

-- ---------- Catálogo ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (char_length(btrim(name)) between 2 and 80),
  description text check (description is null or char_length(description) <= 600),
  image_path text check (image_path is null or image_path ~ '^img/[a-z0-9._-]+$'),
  serves text check (serves is null or char_length(serves) <= 60),
  capacity_units integer not null default 1 check (capacity_units between 1 and 20), -- quanto ocupa da capacidade diária
  published boolean not null default false,
  published_price_cents integer check (published_price_cents is null or published_price_cents >= 0),
  published_at timestamptz,
  sort integer not null default 0,
  is_demo boolean not null default true,  -- dado demonstrativo explícito
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint published_needs_price check (not published or published_price_cents is not null)
);

create table public.product_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  kind text not null check (kind in ('tamanho', 'recheio', 'cobertura', 'decoracao', 'outro')),
  label text not null check (char_length(btrim(label)) between 1 and 80),
  extra_cents integer not null default 0 check (extra_cents >= 0),
  capacity_extra integer not null default 0 check (capacity_extra between 0 and 20),
  active boolean not null default true,
  sort integer not null default 0
);

-- ---------- Ingredientes (custo de aquisição) ----------
create table public.ingredients (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 2 and 80),
  purchase_qty numeric not null check (purchase_qty > 0),
  purchase_unit text not null references public.units (code),
  purchase_cost_cents integer not null check (purchase_cost_cents >= 0),
  is_demo boolean not null default true,
  updated_at timestamptz not null default now()
);

-- custo por unidade-base (g, ml, un), em reais
create or replace function public.ingredient_cost_per_base(i public.ingredients)
returns numeric language sql stable as $$
  select (i.purchase_cost_cents / 100.0) / (i.purchase_qty * u.to_base)
  from public.units u where u.code = i.purchase_unit
$$;

-- ---------- Fichas técnicas (versionadas) ----------
create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  version integer not null check (version >= 1),
  yield_units numeric not null check (yield_units > 0),
  loss_pct numeric not null default 0 check (loss_pct >= 0 and loss_pct < 1), -- perda única sobre o total
  packaging_cents integer not null default 0 check (packaging_cents >= 0),     -- por unidade produzida
  labor_minutes numeric not null default 0 check (labor_minutes >= 0),         -- por unidade produzida
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  unique (product_id, version)
);

create table public.recipe_items (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id),
  qty numeric not null check (qty > 0),           -- quantidade LÍQUIDA
  unit text not null references public.units (code),
  unique (recipe_id, ingredient_id)
);

-- ---------- Parâmetros de custo (linha única) ----------
create table public.cost_settings (
  id boolean primary key default true check (id),
  labor_hour_cents integer not null default 2500 check (labor_hour_cents >= 0),
  overhead_monthly_cents integer not null default 150000 check (overhead_monthly_cents >= 0),
  units_monthly integer not null default 120 check (units_monthly > 0),
  fixed_fee_cents integer not null default 0 check (fixed_fee_cents >= 0),
  pct_fees numeric not null default 0.05 check (pct_fees >= 0 and pct_fees < 1),
  default_margin numeric not null default 0.30 check (default_margin >= 0 and default_margin < 1),
  updated_at timestamptz not null default now()
);
insert into public.cost_settings default values;

-- ---------- Simulações de preço (histórico, nunca alteram o catálogo) ----------
create table public.price_simulations (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id),
  recipe_version integer not null,
  inputs jsonb not null,          -- parâmetros usados (margem, taxas, desconto…)
  cost_snapshot jsonb not null,   -- custos dos ingredientes e da receita no momento
  result jsonb not null,          -- preço, custo total, margem, markup…
  price_cents integer not null check (price_cents >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);

-- ---------- Capacidade diária ----------
create table public.capacity_days (
  day date primary key,
  capacity_units integer not null check (capacity_units between 0 and 200),
  used_units integer not null default 0 check (used_units >= 0),
  constraint not_overbooked check (used_units <= capacity_units)
);

-- ---------- Encomendas ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  phone text not null check (phone ~ '^[0-9]{10,13}$'),
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  is_demo boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  public_code text not null unique,
  tracking_token uuid not null default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  event_date date not null,
  fulfillment text not null check (fulfillment in ('retirada', 'entrega')),
  address text check (address is null or char_length(address) <= 300),
  notes text check (notes is null or char_length(notes) <= 1000),
  status text not null default 'solicitado'
    check (status in ('solicitado', 'orcado', 'confirmado', 'em_producao', 'pronto', 'entregue', 'cancelado')),
  capacity_units integer not null check (capacity_units > 0),
  quoted_total_cents integer check (quoted_total_cents is null or quoted_total_cents >= 0),
  source text not null default 'site' check (source in ('site', 'painel')),
  is_demo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_needs_address check (fulfillment <> 'entrega' or address is not null)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  option_ids uuid[] not null default '{}',
  qty integer not null check (qty between 1 and 5),
  unit_price_cents integer,   -- preço de referência publicado no momento do pedido (não é cobrança)
  capacity_units integer not null check (capacity_units > 0)
);

create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  from_status text,
  to_status text not null,
  note text check (note is null or char_length(note) <= 300),
  actor uuid default auth.uid(),
  created_at timestamptz not null default now()
);

create index orders_event_date_idx on public.orders (event_date);
create index orders_status_idx on public.orders (status);
create index order_items_order_idx on public.order_items (order_id);
create index recipe_items_recipe_idx on public.recipe_items (recipe_id);
