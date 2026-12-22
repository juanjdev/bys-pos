-- PIN sessions at the SAT

create function public.verify_pin(p_cashier_id uuid, p_pin text) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_member public.members;
  v_cashier public.cashiers;
  v_last_success timestamptz;
  v_failures integer;
  v_session_id uuid;
begin
  select * into v_member from public.members where user_id = (select auth.uid()) and role = 'station';
  if not found then
    raise exception 'not_allowed';
  end if;

  select * into v_cashier
    from public.cashiers
   where id = p_cashier_id and location_id = v_member.location_id and active
     for update;
  if not found then
    raise exception 'cashier_not_found';
  end if;

  select max(created_at) into v_last_success from public.pin_attempts where cashier_id = p_cashier_id and success;
  select count(*) into v_failures
    from public.pin_attempts
   where cashier_id = p_cashier_id
     and not success
     and created_at > greatest(now() - interval '5 minutes', coalesce(v_last_success, '-infinity'));
  if v_failures >= 5 then
    raise exception 'pin_locked';
  end if;

  if v_cashier.pin_hash is distinct from extensions.crypt(coalesce(p_pin, ''), v_cashier.pin_hash) then
    insert into public.pin_attempts (cashier_id, device_user_id, success) values (p_cashier_id, v_member.user_id, false);
    return null;
  end if;

  insert into public.pin_attempts (cashier_id, device_user_id, success) values (p_cashier_id, v_member.user_id, true);
  insert into public.cashier_sessions (location_id, device_user_id, cashier_id, expires_at)
  values (v_member.location_id, v_member.user_id, p_cashier_id, now() + interval '12 hours')
  returning id into v_session_id;
  return v_session_id;
end;
$$;

create function public.end_cashier_session(p_cashier_session_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  update public.cashier_sessions
     set ended_at = now()
   where id = p_cashier_session_id
     and device_user_id = (select auth.uid())
     and ended_at is null;
$$;

-- Admin login lockout, called only by the web server with the service role. Checking and recording
-- happen under one lock per email and per IP, so concurrent attempts cannot slip past the limit.
create function public.begin_admin_login(p_email text, p_ip text, p_max_failures integer, p_window_minutes integer)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(p_email));
  v_since timestamptz := now() - make_interval(mins => p_window_minutes);
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended('admin-login-email:' || v_email, 0));
  if p_ip is not null then
    perform pg_advisory_xact_lock(hashtextextended('admin-login-ip:' || p_ip, 0));
  end if;

  if (select count(*) from public.admin_login_attempts
       where email = v_email and created_at > v_since and success is not true) >= p_max_failures
     or (p_ip is not null and (select count(*) from public.admin_login_attempts
       where ip = p_ip and created_at > v_since and success is not true) >= p_max_failures) then
    return null;
  end if;

  insert into public.admin_login_attempts (email, ip, success) values (v_email, p_ip, null) returning id into v_id;
  return v_id;
end;
$$;

create function public.finish_admin_login(p_attempt_id bigint, p_success boolean) returns void
language sql
security definer
set search_path = ''
as $$
  update public.admin_login_attempts set success = p_success where id = p_attempt_id and success is null;
$$;

-- Cashier management (admin from home). PINs are four digits, stored only as bcrypt hashes.
create function public.upsert_cashier(p_id uuid, p_name text, p_role text, p_pin text default null, p_active boolean default true)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(null, true);
  v_location_id uuid;
begin
  if v_actor.cashier_id is not null or not v_actor.is_admin then
    raise exception 'admin_required';
  end if;
  if p_pin is not null and p_pin !~ '^[0-9]{4}$' then
    raise exception 'invalid_pin_format';
  end if;

  -- Serializes concurrent saves of the same cashier; the last one wins, none is lost.
  perform pg_advisory_xact_lock(hashtextextended('cashier:' || p_id::text, 0));

  select location_id into v_location_id from public.cashiers where id = p_id;
  if found and v_location_id <> v_actor.location_id then
    raise exception 'duplicate_id';
  end if;

  if found then
    update public.cashiers
       set name = p_name,
           role = p_role,
           active = p_active,
           pin_hash = coalesce(extensions.crypt(p_pin, extensions.gen_salt('bf')), pin_hash)
     where id = p_id;
  else
    if p_pin is null then
      raise exception 'invalid_pin_format';
    end if;
    insert into public.cashiers (id, location_id, name, role, pin_hash, active)
    values (p_id, v_actor.location_id, p_name, p_role, extensions.crypt(p_pin, extensions.gen_salt('bf')), p_active);
  end if;
  return p_id;
end;
$$;

-- Cash sessions

create function public.open_cash_session(p_id uuid, p_cashier_session_id uuid, p_opening_amount integer) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
begin
  perform app.lock_cash(v_actor.location_id);

  if exists (select 1 from public.cash_sessions where id = p_id and location_id = v_actor.location_id) then
    return p_id;
  end if;
  if app.open_cash_session_id(v_actor.location_id) is not null then
    raise exception 'cash_session_already_open';
  end if;

  insert into public.cash_sessions (id, location_id, opening_amount, created_by_user, cashier_id)
  values (p_id, v_actor.location_id, p_opening_amount, v_actor.user_id, v_actor.cashier_id);
  perform app.open_drawer(v_actor, 'session_open', 'Apertura de caja', p_id);
  return p_id;
exception
  when unique_violation then
    raise exception 'duplicate_id';
end;
$$;

create function public.record_cash_movement(
  p_id uuid,
  p_cashier_session_id uuid,
  p_direction text,
  p_amount integer,
  p_reason text,
  p_note text default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_cash_session_id uuid;
begin
  perform app.lock_cash(v_actor.location_id);

  if exists (select 1 from public.cash_movements where id = p_id and location_id = v_actor.location_id) then
    return p_id;
  end if;

  v_cash_session_id := app.open_cash_session_id(v_actor.location_id);
  if v_cash_session_id is null then
    raise exception 'no_open_cash_session';
  end if;

  insert into public.cash_movements (id, location_id, cash_session_id, direction, amount, reason, note, created_by_user, cashier_id)
  values (p_id, v_actor.location_id, v_cash_session_id, p_direction, p_amount, p_reason, nullif(trim(p_note), ''),
          v_actor.user_id, v_actor.cashier_id);
  perform app.open_drawer(v_actor, 'cash_movement', p_reason, v_cash_session_id, p_cash_movement_id => p_id);
  return p_id;
exception
  when unique_violation then
    raise exception 'duplicate_id';
end;
$$;

-- The cashier starts counting for the close: the drawer opens so the cash can be counted.
create function public.start_cash_count(p_id uuid, p_cashier_session_id uuid) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_cash_session_id uuid;
begin
  perform app.lock_cash(v_actor.location_id);

  if exists (select 1 from public.drawer_openings where id = p_id) then
    if exists (select 1 from public.drawer_openings
                where id = p_id and location_id = v_actor.location_id and kind = 'session_count') then
      return p_id;
    end if;
    raise exception 'duplicate_id';
  end if;

  v_cash_session_id := app.open_cash_session_id(v_actor.location_id);
  if v_cash_session_id is null then
    raise exception 'no_open_cash_session';
  end if;

  perform app.open_drawer(v_actor, 'session_count', 'Conteo de cierre', v_cash_session_id, p_id => p_id);
  return p_id;
end;
$$;

create function app.actor_label(p_cashier_id uuid, p_user_id uuid) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select name from public.cashiers where id = p_cashier_id),
    (select display_name from public.members where user_id = p_user_id),
    'desconocido');
$$;

-- Mirrors computeCashClose and summarizeVoids in packages/core; the tests compare both.
create function app.cash_close_summary(p_cash_session_id uuid, p_counted_amount integer) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_session public.cash_sessions;
  v_sales jsonb;
  v_refunds jsonb;
  v_net jsonb;
  v_cash_in integer;
  v_cash_out integer;
  v_expected integer;
  v_voids jsonb;
  v_open_tabs integer;
  v_openings jsonb;
begin
  select * into v_session from public.cash_sessions where id = p_cash_session_id;

  select jsonb_object_agg(m.method, coalesce(s.amount, 0)), jsonb_object_agg(m.method, coalesce(r.amount, 0)),
         jsonb_object_agg(m.method, coalesce(s.amount, 0) - coalesce(r.amount, 0))
    into v_sales, v_refunds, v_net
    from unnest(array['cash', 'card', 'nequi', 'daviplata']) as m (method)
    left join (select method, sum(amount)::integer as amount from public.payments
                where cash_session_id = p_cash_session_id group by method) s on s.method = m.method
    left join (select method, sum(amount)::integer as amount from public.payment_voids
                where cash_session_id = p_cash_session_id group by method) r on r.method = m.method;

  select coalesce(sum(amount) filter (where direction = 'in'), 0)::integer,
         coalesce(sum(amount) filter (where direction = 'out'), 0)::integer
    into v_cash_in, v_cash_out
    from public.cash_movements
   where cash_session_id = p_cash_session_id;

  v_expected := v_session.opening_amount + (v_net ->> 'cash')::integer + v_cash_in - v_cash_out;

  select coalesce(jsonb_agg(jsonb_build_object(
           'orderNumber', app.order_number(o),
           'user', app.actor_label(e.cashier_id, e.created_by_user),
           'reason', e.reason,
           'refunds', coalesce((select jsonb_agg(jsonb_build_object('method', pv.method, 'amount', pv.amount)
                                                 order by pv.created_at, pv.id)
                                  from public.payment_voids pv where pv.order_event_id = e.id), '[]'::jsonb))
         order by e.created_at, e.id), '[]'::jsonb)
    into v_voids
    from public.order_events e
    join public.orders o on o.id = e.order_id
   where e.kind = 'voided' and e.cash_session_id = p_cash_session_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'kind', d.kind,
           'reason', d.reason,
           'note', d.note,
           'user', app.actor_label(d.cashier_id, d.created_by_user),
           'amount', m.amount,
           'direction', m.direction,
           'createdAt', app.iso(d.created_at))
         order by d.created_at, d.id), '[]'::jsonb)
    into v_openings
    from public.drawer_openings d
    left join public.cash_movements m on m.id = d.cash_movement_id
   where d.cash_session_id = p_cash_session_id;

  select count(*) into v_open_tabs
    from public.orders o
   where o.location_id = v_session.location_id
     and o.type = 'dine_in'
     and app.order_state(o.id) = 'open';

  return jsonb_build_object(
    'openingAmount', v_session.opening_amount,
    'salesByMethod', v_sales,
    'refundsByMethod', v_refunds,
    'netByMethod', v_net,
    'totalSales', (select sum(value::integer) from jsonb_each_text(v_sales)),
    'totalRefunds', (select sum(value::integer) from jsonb_each_text(v_refunds)),
    'cashIn', v_cash_in,
    'cashOut', v_cash_out,
    'expectedCash', v_expected,
    'countedAmount', p_counted_amount,
    'difference', p_counted_amount - v_expected,
    'voids', v_voids,
    'drawerOpenings', v_openings,
    'openTabs', v_open_tabs);
end;
$$;

create function public.close_cash_session(p_id uuid, p_cashier_session_id uuid, p_counted_amount integer) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_cash_session_id uuid;
  v_summary jsonb;
begin
  perform app.lock_cash(v_actor.location_id);

  select summary into v_summary from public.cash_closes where id = p_id and location_id = v_actor.location_id;
  if found then
    return v_summary;
  end if;

  v_cash_session_id := app.open_cash_session_id(v_actor.location_id);
  if v_cash_session_id is null then
    raise exception 'no_open_cash_session';
  end if;
  if p_counted_amount is null or p_counted_amount < 0 then
    raise exception 'invalid_amount';
  end if;

  v_summary := app.cash_close_summary(v_cash_session_id, p_counted_amount);

  insert into public.cash_closes (id, location_id, cash_session_id, counted_amount, expected_cash, difference, summary,
                                  created_by_user, cashier_id)
  values (p_id, v_actor.location_id, v_cash_session_id, p_counted_amount, (v_summary ->> 'expectedCash')::integer,
          (v_summary ->> 'difference')::integer, v_summary, v_actor.user_id, v_actor.cashier_id);
  return v_summary;
exception
  when unique_violation then
    raise exception 'duplicate_id';
end;
$$;

create function public.review_cash_close(p_id uuid, p_cash_close_id uuid, p_note text default null, p_cashier_session_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id, true);
begin
  if not v_actor.is_admin then
    raise exception 'admin_required';
  end if;
  if not exists (select 1 from public.cash_closes where id = p_cash_close_id and location_id = v_actor.location_id) then
    raise exception 'cash_close_not_found';
  end if;

  insert into public.cash_close_reviews (id, location_id, cash_close_id, note, created_by_user, cashier_id)
  values (p_id, v_actor.location_id, p_cash_close_id, nullif(trim(p_note), ''), v_actor.user_id, v_actor.cashier_id)
  on conflict (id) do nothing;

  if not found and not exists (
    select 1 from public.cash_close_reviews
     where id = p_id and location_id = v_actor.location_id and cash_close_id = p_cash_close_id
  ) then
    raise exception 'duplicate_id';
  end if;
  return p_id;
end;
$$;

-- The cashier's "Abrir cajón" while a cash session is open. Reasons that move money record a
-- linked cash movement so the close still reconciles; the presets mirror drawerOpeningReasons in packages/core.
create function public.record_drawer_opening(
  p_id uuid,
  p_cashier_session_id uuid,
  p_reason text,
  p_note text default null,
  p_amount integer default null,
  p_direction text default null,
  p_movement_id uuid default null
) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_cash_session_id uuid;
  v_moves_money boolean;
  v_note text := nullif(trim(p_note), '');
begin
  perform app.lock_cash(v_actor.location_id);

  if exists (select 1 from public.drawer_openings where id = p_id) then
    if exists (select 1 from public.drawer_openings
                where id = p_id and location_id = v_actor.location_id and reason = p_reason
                  and kind in ('manual', 'cash_movement')) then
      return p_id;
    end if;
    raise exception 'duplicate_id';
  end if;

  v_cash_session_id := app.open_cash_session_id(v_actor.location_id);
  if v_cash_session_id is null then
    raise exception 'no_open_cash_session';
  end if;

  v_moves_money := case p_reason
    when 'Pago a proveedor' then true
    when 'Compra' then true
    when 'Cambio/sencillo' then true
    when 'Emergencia' then false
    when 'Otro' then false
  end;
  if v_moves_money is null then
    raise exception 'invalid_reason';
  end if;

  if not v_moves_money then
    if p_amount is not null or p_movement_id is not null then
      raise exception 'amount_not_allowed';
    end if;
    perform app.open_drawer(v_actor, 'manual', p_reason, v_cash_session_id, p_id => p_id, p_note => v_note);
    return p_id;
  end if;

  if p_amount is null or p_amount <= 0 or p_movement_id is null then
    raise exception 'amount_required';
  end if;
  if p_direction is null or p_direction not in ('in', 'out') or (p_reason <> 'Cambio/sencillo' and p_direction <> 'out') then
    raise exception 'invalid_direction';
  end if;

  insert into public.cash_movements (id, location_id, cash_session_id, direction, amount, reason, note, created_by_user, cashier_id)
  values (p_movement_id, v_actor.location_id, v_cash_session_id, p_direction, p_amount, p_reason, v_note,
          v_actor.user_id, v_actor.cashier_id);
  perform app.open_drawer(v_actor, 'cash_movement', p_reason, v_cash_session_id,
                          p_cash_movement_id => p_movement_id, p_id => p_id, p_note => v_note);
  return p_id;
exception
  when unique_violation then
    raise exception 'duplicate_id';
end;
$$;
