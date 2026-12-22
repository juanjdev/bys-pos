-- Internal helpers for the rpc functions. Not callable by clients.

create type app.actor as (
  user_id uuid,
  location_id uuid,
  cashier_id uuid,
  is_admin boolean,
  label text
);

-- Resolves who is acting. The SAT acts as a station device plus a PIN cashier session;
-- the owner acts as an admin member from anywhere. Remote admins are allowed only where a function says so.
create function app.require_actor(p_cashier_session_id uuid, p_allow_remote_admin boolean default false)
returns app.actor
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member public.members;
  v_actor app.actor;
begin
  select * into v_member from public.members where user_id = (select auth.uid());
  if not found then
    raise exception 'not_allowed';
  end if;

  if v_member.role = 'station' then
    select v_member.user_id, v_member.location_id, c.id, c.role = 'admin', c.name
      into v_actor
      from public.cashier_sessions s
      join public.cashiers c on c.id = s.cashier_id
     where s.id = p_cashier_session_id
       and s.device_user_id = v_member.user_id
       and s.ended_at is null
       and s.expires_at > now()
       and c.active;
    if not found then
      raise exception 'cashier_session_required';
    end if;
    return v_actor;
  end if;

  if v_member.role = 'admin' and p_allow_remote_admin then
    return row(v_member.user_id, v_member.location_id, null::uuid, true, v_member.display_name)::app.actor;
  end if;

  raise exception 'not_allowed';
end;
$$;

create function app.require_agent() returns public.members
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member public.members;
begin
  select * into v_member from public.members where user_id = (select auth.uid()) and role = 'print_agent';
  if not found then
    raise exception 'not_allowed';
  end if;
  return v_member;
end;
$$;

create function app.open_cash_session_id(p_location_id uuid) returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
    from public.cash_sessions s
   where s.location_id = p_location_id
     and not exists (select 1 from public.cash_closes c where c.cash_session_id = s.id)
   order by s.created_at desc
   limit 1;
$$;

create function app.lock_cash(p_location_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('cash:' || p_location_id::text, 0));
$$;

create function app.order_state(p_order_id uuid) returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from public.order_events where order_id = p_order_id and kind = 'voided') then 'voided'
    when exists (select 1 from public.order_events where order_id = p_order_id and kind = 'closed') then 'closed'
    else 'open'
  end;
$$;

create function app.iso(p_at timestamptz) returns text
language sql
immutable
set search_path = ''
as $$
  select to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
$$;

create function app.line_total(p_line_id uuid) returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (l.unit_price + coalesce((select sum(m.price_delta) from public.order_line_modifiers m where m.line_id = l.id), 0))::integer
         * l.quantity
    from public.order_lines l
   where l.id = p_line_id;
$$;

create function app.order_total(p_order_id uuid) returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(app.line_total(l.id)), 0)::integer
    from public.order_lines l
   where l.order_id = p_order_id
     and not exists (select 1 from public.line_voids v where v.line_id = l.id);
$$;

create function app.order_number(p_order public.orders) returns text
language sql
immutable
set search_path = ''
as $$
  select p_order.series || p_order.seq::text;
$$;

create function app.next_order_seq(p_location_id uuid, p_series text) returns table (business_date date, seq integer)
language sql
security definer
set search_path = ''
as $$
  insert into public.order_counters as c (location_id, business_date, series, last_seq)
  values (p_location_id, (now() at time zone 'America/Bogota')::date, p_series, 1)
  on conflict (location_id, business_date, series) do update set last_seq = c.last_seq + 1
  returning c.business_date, c.last_seq;
$$;

create function app.ticket_line(p_line_id uuid) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'quantity', l.quantity,
           'productName', l.product_name,
           'modifiers', coalesce(
             (select jsonb_agg(m.modifier_name order by m.created_at, m.id)
                from public.order_line_modifiers m where m.line_id = l.id),
             '[]'::jsonb))
    from public.order_lines l
   where l.id = p_line_id;
$$;

-- Validates each line against the current menu and stores its snapshot.
-- A client with a stale menu gets menu_changed instead of selling at an old price.
create function app.insert_lines(p_order_id uuid, p_round_id uuid, p_location_id uuid, p_lines jsonb) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
  v_modifier jsonb;
  v_quantity integer;
  v_product public.products;
  v_menu_modifier public.modifiers;
  v_linked boolean;
  v_changed_products jsonb := '[]'::jsonb;
  v_changed_modifiers jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'lines_required';
  end if;

  -- First pass: compare every line and modifier with the current menu and collect what changed,
  -- so the cashier sees all new prices at once.
  for v_line in select * from jsonb_array_elements(p_lines) loop
    v_quantity := (v_line ->> 'quantity')::integer;
    if v_quantity is null or v_quantity < 1 then
      raise exception 'invalid_quantity';
    end if;

    select * into v_product
      from public.products
     where id = (v_line ->> 'productId')::uuid and location_id = p_location_id;
    if not found
       or not v_product.active
       or v_product.name is distinct from v_line ->> 'productName'
       or v_product.price is distinct from (v_line ->> 'unitPrice')::integer then
      v_changed_products := v_changed_products || jsonb_build_array(jsonb_build_object(
        'productId', v_line ->> 'productId',
        'name', coalesce(v_product.name, v_line ->> 'productName'),
        'price', coalesce(v_product.price, (v_line ->> 'unitPrice')::integer),
        'available', coalesce(v_product.active, false)));
    end if;

    for v_modifier in select * from jsonb_array_elements(coalesce(v_line -> 'modifiers', '[]'::jsonb)) loop
      select * into v_menu_modifier
        from public.modifiers
       where id = (v_modifier ->> 'modifierId')::uuid and location_id = p_location_id;
      v_linked := exists (select 1 from public.product_modifiers
                           where product_id = (v_line ->> 'productId')::uuid
                             and modifier_id = (v_modifier ->> 'modifierId')::uuid);
      if v_menu_modifier.id is null
         or not v_menu_modifier.active
         or not v_linked
         or v_menu_modifier.name is distinct from v_modifier ->> 'modifierName'
         or v_menu_modifier.price_delta is distinct from (v_modifier ->> 'priceDelta')::integer then
        v_changed_modifiers := v_changed_modifiers || jsonb_build_array(jsonb_build_object(
          'productId', v_line ->> 'productId',
          'modifierId', v_modifier ->> 'modifierId',
          'name', coalesce(v_menu_modifier.name, v_modifier ->> 'modifierName'),
          'priceDelta', coalesce(v_menu_modifier.price_delta, (v_modifier ->> 'priceDelta')::integer),
          'available', coalesce(v_menu_modifier.active and v_linked, false)));
      end if;
    end loop;
  end loop;

  if jsonb_array_length(v_changed_products) > 0 or jsonb_array_length(v_changed_modifiers) > 0 then
    raise exception 'menu_changed'
      using detail = jsonb_build_object('products', v_changed_products, 'modifiers', v_changed_modifiers)::text;
  end if;

  -- Second pass: store the snapshot. Everything matched the current menu.
  for v_line in select * from jsonb_array_elements(p_lines) loop
    insert into public.order_lines (id, order_id, round_id, location_id, product_id, product_name, unit_price, quantity)
    values ((v_line ->> 'id')::uuid, p_order_id, p_round_id, p_location_id, (v_line ->> 'productId')::uuid,
            v_line ->> 'productName', (v_line ->> 'unitPrice')::integer, (v_line ->> 'quantity')::integer);

    insert into public.order_line_modifiers (id, line_id, location_id, modifier_id, modifier_name, price_delta)
    select (m ->> 'id')::uuid, (v_line ->> 'id')::uuid, p_location_id, (m ->> 'modifierId')::uuid,
           m ->> 'modifierName', (m ->> 'priceDelta')::integer
      from jsonb_array_elements(coalesce(v_line -> 'modifiers', '[]'::jsonb)) m;
  end loop;
end;
$$;

-- Payments must add up exactly to the order total; inserts them in the given cash session.
create function app.insert_payments(p_order_id uuid, p_cash_session_id uuid, p_actor app.actor, p_payments jsonb) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment jsonb;
  v_sum integer := 0;
  v_amount integer;
begin
  if jsonb_typeof(p_payments) <> 'array' then
    raise exception 'invalid_payments';
  end if;

  for v_payment in select * from jsonb_array_elements(p_payments) loop
    v_amount := (v_payment ->> 'amount')::integer;
    if v_amount is null or v_amount <= 0 then
      raise exception 'invalid_amount';
    end if;
    v_sum := v_sum + v_amount;

    insert into public.payments (id, order_id, location_id, cash_session_id, method, amount, created_by_user, cashier_id)
    values ((v_payment ->> 'id')::uuid, p_order_id, p_actor.location_id, p_cash_session_id,
            v_payment ->> 'method', v_amount, p_actor.user_id, p_actor.cashier_id);
  end loop;

  if v_sum <> app.order_total(p_order_id) then
    raise exception 'payment_mismatch'
      using detail = format('payments %s, total %s', v_sum, app.order_total(p_order_id));
  end if;
end;
$$;

create function app.enqueue_print(p_location_id uuid, p_printer text, p_order_id uuid, p_payload jsonb) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.print_jobs (location_id, printer, order_id, payload)
  values (p_location_id, p_printer, p_order_id, p_payload);
$$;

-- Every automatic drawer opening is recorded and tied to the record that needed the cash drawer.
create function app.open_drawer(
  p_actor app.actor,
  p_kind text,
  p_reason text,
  p_cash_session_id uuid,
  p_order_event_id uuid default null,
  p_cash_movement_id uuid default null,
  p_id uuid default gen_random_uuid(),
  p_note text default null
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.drawer_openings (id, location_id, cash_session_id, kind, reason, note, order_event_id, cash_movement_id,
                                      created_by_user, cashier_id)
  values (p_id, p_actor.location_id, p_cash_session_id, p_kind, p_reason, p_note, p_order_event_id, p_cash_movement_id,
          p_actor.user_id, p_actor.cashier_id);

  perform app.enqueue_print(p_actor.location_id, 'cashier',
                            (select order_id from public.order_events where id = p_order_event_id),
                            jsonb_build_object('kind', 'drawer_kick', 'createdAt', app.iso(now())));
end;
$$;

create function app.enqueue_kitchen_round(p_round_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  select app.enqueue_print(
    r.location_id, 'kitchen', o.id,
    jsonb_build_object(
      'kind', 'kitchen_round',
      'orderNumber', app.order_number(o),
      'orderType', o.type,
      'tableNumber', o.table_number,
      'roundNo', r.round_no,
      'createdAt', app.iso(r.created_at),
      'lines', (select jsonb_agg(app.ticket_line(l.id) order by l.created_at, l.id)
                  from public.order_lines l where l.round_id = r.id)))
    from public.order_rounds r
    join public.orders o on o.id = r.order_id
   where r.id = p_round_id;
$$;

create function app.enqueue_receipt(p_order_id uuid, p_cash_tendered integer) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_lines jsonb;
  v_payments jsonb;
begin
  select * into v_order from public.orders where id = p_order_id;

  select jsonb_agg(app.ticket_line(l.id) || jsonb_build_object('lineTotal', app.line_total(l.id))
                   order by l.created_at, l.id)
    into v_lines
    from public.order_lines l
   where l.order_id = p_order_id
     and not exists (select 1 from public.line_voids v where v.line_id = l.id);

  if v_lines is null then
    return;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('method', p.method, 'amount', p.amount) order by p.created_at, p.id), '[]'::jsonb)
    into v_payments
    from public.payments p
   where p.order_id = p_order_id
     and not exists (select 1 from public.payment_voids pv where pv.payment_id = p.id);

  perform app.enqueue_print(
    v_order.location_id, 'cashier', p_order_id,
    jsonb_build_object(
      'kind', 'receipt',
      'orderNumber', app.order_number(v_order),
      'orderType', v_order.type,
      'tableNumber', v_order.table_number,
      'createdAt', app.iso(now()),
      'lines', v_lines,
      'total', app.order_total(p_order_id),
      'payments', v_payments,
      'cashTendered', p_cash_tendered,
      'openDrawer', v_payments @> '[{"method": "cash"}]'::jsonb));
end;
$$;

create function app.assert_cash_tendered(p_order_id uuid, p_cash_tendered integer) returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cash integer;
begin
  if p_cash_tendered is null then
    return;
  end if;
  select coalesce(sum(amount), 0) into v_cash from public.payments where order_id = p_order_id and method = 'cash';
  if p_cash_tendered < v_cash then
    raise exception 'insufficient_cash';
  end if;
end;
$$;

revoke all on all functions in schema app from public;
grant execute on function app.current_location_id() to authenticated;
grant execute on function app.member_role() to authenticated;
