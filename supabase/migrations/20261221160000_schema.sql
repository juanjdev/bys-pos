create schema if not exists app;

-- Functions are not callable by clients unless a migration grants it explicitly.
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;
alter default privileges in schema app revoke execute on functions from public, anon, authenticated;

create table public.locations (
  id uuid primary key,
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default now()
);

create table public.members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  location_id uuid not null references public.locations (id),
  role text not null check (role in ('station', 'print_agent', 'admin')),
  display_name text not null check (length(trim(display_name)) > 0),
  created_at timestamptz not null default now()
);

create table public.cashiers (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  name text not null check (length(trim(name)) > 0),
  role text not null check (role in ('cashier', 'admin')),
  pin_hash text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.cashier_sessions (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  device_user_id uuid not null,
  cashier_id uuid not null references public.cashiers (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ended_at timestamptz
);

create table public.pin_attempts (
  id bigint generated always as identity primary key,
  cashier_id uuid not null references public.cashiers (id),
  device_user_id uuid not null,
  success boolean not null,
  created_at timestamptz not null default now()
);

create index pin_attempts_cashier_idx on public.pin_attempts (cashier_id, created_at desc);

-- success is null while the sign-in is in flight; it counts as a failure until it resolves.
create table public.admin_login_attempts (
  id bigint generated always as identity primary key,
  email text not null,
  ip text,
  success boolean,
  created_at timestamptz not null default now()
);

create index admin_login_attempts_email_idx on public.admin_login_attempts (email, created_at desc);
create index admin_login_attempts_ip_idx on public.admin_login_attempts (ip, created_at desc);

-- Menu (configuration, editable by admins)

create table public.categories (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  name text not null check (length(trim(name)) > 0),
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  category_id uuid not null references public.categories (id),
  name text not null check (length(trim(name)) > 0),
  price integer not null check (price >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.modifiers (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  name text not null check (length(trim(name)) > 0),
  price_delta integer not null check (price_delta >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_modifiers (
  product_id uuid not null references public.products (id),
  modifier_id uuid not null references public.modifiers (id),
  location_id uuid not null references public.locations (id),
  primary key (product_id, modifier_id)
);

-- Cash

create table public.cash_sessions (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  opening_amount integer not null check (opening_amount >= 0),
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now()
);

create table public.cash_closes (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  cash_session_id uuid not null unique references public.cash_sessions (id),
  counted_amount integer not null check (counted_amount >= 0),
  expected_cash integer not null,
  difference integer not null,
  summary jsonb not null,
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now()
);

create table public.cash_movements (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  cash_session_id uuid not null references public.cash_sessions (id),
  direction text not null check (direction in ('in', 'out')),
  amount integer not null check (amount > 0),
  reason text not null check (length(trim(reason)) > 0),
  note text,
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now()
);

create table public.cash_close_reviews (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  cash_close_id uuid not null references public.cash_closes (id),
  note text,
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now()
);

-- Orders

create table public.order_counters (
  location_id uuid not null references public.locations (id),
  business_date date not null,
  series text not null,
  last_seq integer not null,
  primary key (location_id, business_date, series)
);

create table public.orders (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  type text not null check (type in ('takeaway', 'dine_in')),
  table_number integer,
  series text not null default '' check (series in ('', 'L')),
  seq integer not null check (seq > 0),
  business_date date not null,
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now(),
  unique (location_id, business_date, series, seq),
  check (
    (type = 'dine_in' and table_number is not null and table_number > 0)
    or (type = 'takeaway' and table_number is null)
  )
);

create index orders_location_created_idx on public.orders (location_id, created_at desc);

create table public.order_events (
  id uuid primary key,
  order_id uuid not null references public.orders (id),
  location_id uuid not null references public.locations (id),
  kind text not null check (kind in ('opened', 'closed', 'voided')),
  cash_session_id uuid references public.cash_sessions (id),
  reason text,
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now(),
  unique (order_id, kind),
  check (kind <> 'voided' or length(trim(coalesce(reason, ''))) > 0)
);

create table public.drawer_openings (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  cash_session_id uuid references public.cash_sessions (id),
  kind text not null default 'manual'
    check (kind in ('manual', 'refund', 'cash_movement', 'session_open', 'session_count')),
  reason text not null check (length(trim(reason)) > 0),
  note text,
  order_event_id uuid unique references public.order_events (id),
  cash_movement_id uuid unique references public.cash_movements (id),
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now(),
  check ((kind = 'refund') = (order_event_id is not null)),
  check ((kind = 'cash_movement') = (cash_movement_id is not null)),
  check (kind not in ('cash_movement', 'session_open', 'session_count') or cash_session_id is not null)
);

create unique index drawer_openings_one_per_session_open on public.drawer_openings (cash_session_id) where kind = 'session_open';

create table public.order_rounds (
  id uuid primary key,
  order_id uuid not null references public.orders (id),
  location_id uuid not null references public.locations (id),
  round_no integer not null check (round_no > 0),
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now(),
  unique (order_id, round_no)
);

create table public.order_lines (
  id uuid primary key,
  order_id uuid not null references public.orders (id),
  round_id uuid not null references public.order_rounds (id),
  location_id uuid not null references public.locations (id),
  product_id uuid not null references public.products (id),
  product_name text not null,
  unit_price integer not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now()
);

create index order_lines_order_idx on public.order_lines (order_id);

create table public.order_line_modifiers (
  id uuid primary key,
  line_id uuid not null references public.order_lines (id),
  location_id uuid not null references public.locations (id),
  modifier_id uuid not null references public.modifiers (id),
  modifier_name text not null,
  price_delta integer not null check (price_delta >= 0),
  created_at timestamptz not null default now()
);

create index order_line_modifiers_line_idx on public.order_line_modifiers (line_id);

create table public.line_voids (
  id uuid primary key,
  line_id uuid not null unique references public.order_lines (id),
  order_id uuid not null references public.orders (id),
  location_id uuid not null references public.locations (id),
  reason text not null check (length(trim(reason)) > 0),
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now()
);

create table public.round_status_events (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.order_rounds (id),
  location_id uuid not null references public.locations (id),
  status text not null,
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now(),
  unique (round_id, status)
);

create table public.payments (
  id uuid primary key,
  order_id uuid not null references public.orders (id),
  location_id uuid not null references public.locations (id),
  cash_session_id uuid not null references public.cash_sessions (id),
  method text not null check (method in ('cash', 'card', 'nequi', 'daviplata')),
  amount integer not null check (amount > 0),
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now()
);

create index payments_order_idx on public.payments (order_id);
create index payments_session_idx on public.payments (cash_session_id);

create table public.payment_voids (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.payments (id),
  order_event_id uuid not null references public.order_events (id),
  location_id uuid not null references public.locations (id),
  cash_session_id uuid not null references public.cash_sessions (id),
  method text not null check (method in ('cash', 'card', 'nequi', 'daviplata')),
  amount integer not null check (amount > 0),
  reason text not null check (length(trim(reason)) > 0),
  created_by_user uuid not null,
  cashier_id uuid references public.cashiers (id),
  created_at timestamptz not null default now()
);

create index payment_voids_session_idx on public.payment_voids (cash_session_id);

-- Printing and the print agent

create table public.print_jobs (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id),
  printer text not null check (printer in ('kitchen', 'cashier')),
  payload jsonb not null,
  order_id uuid references public.orders (id),
  reprint boolean not null default false,
  reprint_of uuid references public.print_jobs (id),
  status text not null default 'pending'
    check (status in ('pending', 'printing', 'printed', 'failed', 'unknown')),
  attempts integer not null default 0,
  last_error text,
  claimed_at timestamptz,
  printed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index print_jobs_location_status_idx on public.print_jobs (location_id, status, created_at);

create table public.agent_heartbeats (
  agent_user_id uuid primary key,
  location_id uuid not null references public.locations (id),
  version text not null,
  printers jsonb not null,
  seen_at timestamptz not null default now()
);

create table public.connectivity_events (
  id uuid primary key,
  location_id uuid not null references public.locations (id),
  agent_user_id uuid not null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_seconds integer generated always as (extract(epoch from ended_at - started_at)::integer) stored,
  created_at timestamptz not null default now(),
  check (ended_at >= started_at)
);

-- Append-only enforcement

create function app.forbid_mutation() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'append_only' using detail = format('%s is append-only', tg_table_name);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'cash_sessions', 'cash_closes', 'cash_movements', 'cash_close_reviews', 'drawer_openings',
    'orders', 'order_events', 'order_rounds', 'order_lines', 'order_line_modifiers', 'line_voids',
    'round_status_events', 'payments', 'payment_voids', 'connectivity_events'
  ] loop
    execute format(
      'create trigger %I before update or delete on public.%I for each row execute function app.forbid_mutation()',
      t || '_append_only', t
    );
    execute format(
      'create trigger %I before truncate on public.%I for each statement execute function app.forbid_mutation()',
      t || '_no_truncate', t
    );
  end loop;
end;
$$;
