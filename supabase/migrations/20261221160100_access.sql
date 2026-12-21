-- Every write goes through the functions in the rpc migrations. Clients only read, and only their location.

create function app.current_location_id() returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.location_id from public.members m where m.user_id = (select auth.uid());
$$;

create function app.member_role() returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.members m where m.user_id = (select auth.uid());
$$;

revoke all on schema app from public;
grant usage on schema app to authenticated;
revoke all on all functions in schema app from public;
grant execute on function app.current_location_id() to authenticated;
grant execute on function app.member_role() to authenticated;

do $$
declare
  t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end;
$$;

-- Staff screens (station at the restaurant, admin from home) read their location's data.
do $$
declare
  t text;
begin
  foreach t in array array[
    'categories', 'products', 'modifiers', 'product_modifiers',
    'cash_sessions', 'cash_closes', 'cash_movements', 'cash_close_reviews', 'drawer_openings',
    'orders', 'order_events', 'order_rounds', 'order_lines', 'order_line_modifiers', 'line_voids',
    'round_status_events', 'payments', 'payment_voids', 'connectivity_events'
  ] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      $p$create policy staff_read on public.%I for select to authenticated
         using (location_id = (select app.current_location_id())
                and (select app.member_role()) in ('station', 'admin'))$p$,
      t
    );
  end loop;
end;
$$;

-- Printing status is visible to staff and to the print agent of the same location.
grant select on public.print_jobs, public.agent_heartbeats to authenticated;

create policy location_read on public.print_jobs for select to authenticated
  using (location_id = (select app.current_location_id()));

create policy location_read on public.agent_heartbeats for select to authenticated
  using (location_id = (select app.current_location_id()));

grant select on public.locations to authenticated;

create policy member_read on public.locations for select to authenticated
  using (id = (select app.current_location_id()));

grant select on public.members to authenticated;

create policy self_read on public.members for select to authenticated
  using (user_id = (select auth.uid()));

-- Cashier names for the PIN screen; the hash never leaves the database.
grant select (id, location_id, name, role, active, created_at) on public.cashiers to authenticated;

create policy staff_read on public.cashiers for select to authenticated
  using (location_id = (select app.current_location_id())
         and (select app.member_role()) in ('station', 'admin'));

alter publication supabase_realtime add table
  public.print_jobs,
  public.order_events,
  public.order_rounds,
  public.round_status_events,
  public.agent_heartbeats;
