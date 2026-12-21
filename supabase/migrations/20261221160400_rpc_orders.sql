create function app.order_result(p_order_id uuid) returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('orderId', o.id, 'orderNumber', app.order_number(o), 'state', app.order_state(o.id),
                            'total', app.order_total(o.id))
    from public.orders o
   where o.id = p_order_id;
$$;

-- After a unique violation: a concurrent identical submit already created the order, so return it.
-- Any other clash means the client reused an id that belongs to something else.
create function app.existing_or_duplicate(p_order_id uuid, p_location_id uuid) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.orders where id = p_order_id and location_id = p_location_id) then
    return app.order_result(p_order_id);
  end if;
  raise exception 'duplicate_id';
end;
$$;

create function app.lock_order(p_order_id uuid, p_location_id uuid) returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  select * into v_order from public.orders where id = p_order_id and location_id = p_location_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  return v_order;
end;
$$;

create function app.create_order(p_actor app.actor, p_order_id uuid, p_type text, p_table_number integer) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next record;
begin
  select * into v_next from app.next_order_seq(p_actor.location_id, '');

  insert into public.orders (id, location_id, type, table_number, series, seq, business_date, created_by_user, cashier_id)
  values (p_order_id, p_actor.location_id, p_type, p_table_number, '', v_next.seq, v_next.business_date,
          p_actor.user_id, p_actor.cashier_id);

  insert into public.order_events (id, order_id, location_id, kind, created_by_user, cashier_id)
  values (gen_random_uuid(), p_order_id, p_actor.location_id, 'opened', p_actor.user_id, p_actor.cashier_id);
end;
$$;

create function app.create_round(p_actor app.actor, p_order_id uuid, p_round_id uuid, p_lines jsonb) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_round_no integer;
begin
  select coalesce(max(round_no), 0) + 1 into v_round_no from public.order_rounds where order_id = p_order_id;

  insert into public.order_rounds (id, order_id, location_id, round_no, created_by_user, cashier_id)
  values (p_round_id, p_order_id, p_actor.location_id, v_round_no, p_actor.user_id, p_actor.cashier_id);

  perform app.insert_lines(p_order_id, p_round_id, p_actor.location_id, p_lines);
  perform app.enqueue_kitchen_round(p_round_id);
end;
$$;

create function app.close_order(p_actor app.actor, p_order_id uuid, p_cash_session_id uuid) returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.order_events (id, order_id, location_id, kind, cash_session_id, created_by_user, cashier_id)
  values (gen_random_uuid(), p_order_id, p_actor.location_id, 'closed', p_cash_session_id, p_actor.user_id, p_actor.cashier_id);
$$;

create function public.submit_takeaway(p_cashier_session_id uuid, p_input jsonb, p_cash_tendered integer default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_order_id uuid := (p_input ->> 'orderId')::uuid;
  v_cash_session_id uuid;
begin
  perform app.lock_cash(v_actor.location_id);

  if exists (select 1 from public.orders where id = v_order_id and location_id = v_actor.location_id) then
    return app.order_result(v_order_id);
  end if;

  v_cash_session_id := app.open_cash_session_id(v_actor.location_id);
  if v_cash_session_id is null then
    raise exception 'no_open_cash_session';
  end if;
  if jsonb_typeof(p_input -> 'payments') <> 'array' or jsonb_array_length(p_input -> 'payments') = 0 then
    raise exception 'payments_required';
  end if;

  perform app.create_order(v_actor, v_order_id, 'takeaway', null);
  perform app.create_round(v_actor, v_order_id, (p_input ->> 'roundId')::uuid, p_input -> 'lines');
  perform app.insert_payments(v_order_id, v_cash_session_id, v_actor, p_input -> 'payments');
  perform app.assert_cash_tendered(v_order_id, p_cash_tendered);
  perform app.close_order(v_actor, v_order_id, v_cash_session_id);
  perform app.enqueue_receipt(v_order_id, p_cash_tendered);

  return app.order_result(v_order_id);
exception
  when unique_violation then
    return app.existing_or_duplicate(v_order_id, v_actor.location_id);
end;
$$;

create function public.open_tab(p_cashier_session_id uuid, p_input jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_order_id uuid := (p_input ->> 'orderId')::uuid;
  v_table integer := (p_input ->> 'tableNumber')::integer;
begin
  if v_table is null or v_table < 1 then
    raise exception 'table_required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('table:' || v_actor.location_id::text || ':' || v_table::text, 0));

  if exists (select 1 from public.orders where id = v_order_id and location_id = v_actor.location_id) then
    return app.order_result(v_order_id);
  end if;
  if exists (select 1 from public.orders o
              where o.location_id = v_actor.location_id and o.type = 'dine_in' and o.table_number = v_table
                and app.order_state(o.id) = 'open') then
    raise exception 'table_has_open_tab';
  end if;

  perform app.create_order(v_actor, v_order_id, 'dine_in', v_table);
  perform app.create_round(v_actor, v_order_id, (p_input ->> 'roundId')::uuid, p_input -> 'lines');

  return app.order_result(v_order_id);
exception
  when unique_violation then
    return app.existing_or_duplicate(v_order_id, v_actor.location_id);
end;
$$;

create function public.add_round(p_cashier_session_id uuid, p_input jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_order public.orders := app.lock_order((p_input ->> 'orderId')::uuid, v_actor.location_id);
  v_round_id uuid := (p_input ->> 'roundId')::uuid;
begin
  begin
    if not exists (select 1 from public.order_rounds where id = v_round_id and order_id = v_order.id) then
      if v_order.type <> 'dine_in' or app.order_state(v_order.id) <> 'open' then
        raise exception 'tab_not_open';
      end if;
      perform app.create_round(v_actor, v_order.id, v_round_id, p_input -> 'lines');
    end if;
  exception
    when unique_violation then
      if not exists (select 1 from public.order_rounds where id = v_round_id and order_id = v_order.id) then
        raise exception 'duplicate_id';
      end if;
  end;

  return app.order_result(v_order.id)
         || (select jsonb_build_object('roundId', r.id, 'roundNo', r.round_no) from public.order_rounds r where r.id = v_round_id);
end;
$$;

create function public.void_line(p_cashier_session_id uuid, p_input jsonb) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_line public.order_lines;
  v_order public.orders;
  v_reason text := trim(p_input ->> 'reason');
begin
  select * into v_line from public.order_lines where id = (p_input ->> 'lineId')::uuid and location_id = v_actor.location_id;
  if not found then
    raise exception 'line_not_found';
  end if;
  v_order := app.lock_order(v_line.order_id, v_actor.location_id);

  if not exists (select 1 from public.line_voids where line_id = v_line.id) then
    if app.order_state(v_order.id) <> 'open' then
      raise exception 'tab_not_open';
    end if;
    if coalesce(v_reason, '') = '' then
      raise exception 'reason_required';
    end if;

    begin
      insert into public.line_voids (id, line_id, order_id, location_id, reason, created_by_user, cashier_id)
      values ((p_input ->> 'voidId')::uuid, v_line.id, v_order.id, v_actor.location_id, v_reason,
              v_actor.user_id, v_actor.cashier_id);
    exception
      when unique_violation then
        raise exception 'duplicate_id';
    end;

    perform app.enqueue_print(
      v_actor.location_id, 'kitchen', v_order.id,
      jsonb_build_object(
        'kind', 'line_void',
        'orderNumber', app.order_number(v_order),
        'tableNumber', v_order.table_number,
        'roundNo', (select round_no from public.order_rounds where id = v_line.round_id),
        'reason', v_reason,
        'createdAt', app.iso(now()),
        'line', app.ticket_line(v_line.id)));
  end if;

  return app.order_result(v_order.id);
end;
$$;

create function public.close_tab(p_cashier_session_id uuid, p_input jsonb, p_cash_tendered integer default null) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_order public.orders := app.lock_order((p_input ->> 'orderId')::uuid, v_actor.location_id);
  v_state text := app.order_state(v_order.id);
  v_cash_session_id uuid;
begin
  if v_state = 'closed' then
    return app.order_result(v_order.id);
  end if;
  if v_order.type <> 'dine_in' or v_state <> 'open' then
    raise exception 'tab_not_open';
  end if;

  perform app.lock_cash(v_actor.location_id);
  v_cash_session_id := app.open_cash_session_id(v_actor.location_id);
  if v_cash_session_id is null then
    raise exception 'no_open_cash_session';
  end if;

  begin
    perform app.insert_payments(v_order.id, v_cash_session_id, v_actor, coalesce(p_input -> 'payments', '[]'::jsonb));
  exception
    when unique_violation then
      raise exception 'duplicate_id';
  end;
  perform app.assert_cash_tendered(v_order.id, p_cash_tendered);
  perform app.close_order(v_actor, v_order.id, v_cash_session_id);
  perform app.enqueue_receipt(v_order.id, p_cash_tendered);

  return app.order_result(v_order.id);
end;
$$;

-- Voids a whole order, open or closed. Refunds go to the current cash session; past closes are never touched.
create function public.void_order(p_input jsonb, p_cashier_session_id uuid default null) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id, true);
  v_order public.orders := app.lock_order((p_input ->> 'orderId')::uuid, v_actor.location_id);
  v_reason text := trim(p_input ->> 'reason');
  v_state text := app.order_state(v_order.id);
  v_paid_in uuid;
  v_cash_session_id uuid;
  v_event_id uuid := (p_input ->> 'voidId')::uuid;
  v_rounds jsonb;
begin
  if v_state = 'voided' then
    return app.order_result(v_order.id);
  end if;
  if coalesce(v_reason, '') = '' then
    raise exception 'reason_required';
  end if;

  if v_state = 'closed' and not v_actor.is_admin then
    select cash_session_id into v_paid_in from public.order_events where order_id = v_order.id and kind = 'closed';
    if v_paid_in is null or exists (select 1 from public.cash_closes where cash_session_id = v_paid_in) then
      raise exception 'admin_required';
    end if;
  end if;

  perform app.lock_cash(v_actor.location_id);
  v_cash_session_id := app.open_cash_session_id(v_actor.location_id);

  if v_cash_session_id is null and exists (
    select 1 from public.payments p
     where p.order_id = v_order.id and not exists (select 1 from public.payment_voids pv where pv.payment_id = p.id)
  ) then
    raise exception 'no_open_cash_session';
  end if;

  begin
    insert into public.order_events (id, order_id, location_id, kind, cash_session_id, reason, created_by_user, cashier_id)
    values (v_event_id, v_order.id, v_actor.location_id, 'voided', v_cash_session_id, v_reason,
            v_actor.user_id, v_actor.cashier_id);
  exception
    when unique_violation then
      raise exception 'duplicate_id';
  end;

  insert into public.payment_voids (payment_id, order_event_id, location_id, cash_session_id, method, amount, reason,
                                    created_by_user, cashier_id)
  select p.id, v_event_id, v_actor.location_id, v_cash_session_id, p.method, p.amount, v_reason,
         v_actor.user_id, v_actor.cashier_id
    from public.payments p
   where p.order_id = v_order.id
     and not exists (select 1 from public.payment_voids pv where pv.payment_id = p.id);

  -- Handing cash back opens the drawer, recorded as a drawer opening tied to this void.
  if exists (select 1 from public.payment_voids where order_event_id = v_event_id and method = 'cash') then
    insert into public.drawer_openings (id, location_id, cash_session_id, reason, order_event_id, created_by_user, cashier_id)
    values (gen_random_uuid(), v_actor.location_id, v_cash_session_id, v_reason, v_event_id,
            v_actor.user_id, v_actor.cashier_id);
    perform app.enqueue_print(v_actor.location_id, 'cashier', v_order.id,
                              jsonb_build_object('kind', 'drawer_kick', 'createdAt', app.iso(now())));
  end if;

  select jsonb_agg(jsonb_build_object('roundNo', r.round_no, 'lines', r.lines) order by r.round_no)
    into v_rounds
    from (
      select r.round_no,
             jsonb_agg(app.ticket_line(l.id) order by l.created_at, l.id) as lines
        from public.order_rounds r
        join public.order_lines l on l.round_id = r.id
       where r.order_id = v_order.id
         and not exists (select 1 from public.round_status_events s where s.round_id = r.id and s.status = 'entregado')
         and not exists (select 1 from public.line_voids v where v.line_id = l.id)
       group by r.round_no
    ) r;

  if v_rounds is not null then
    perform app.enqueue_print(
      v_actor.location_id, 'kitchen', v_order.id,
      jsonb_build_object(
        'kind', 'order_void',
        'orderNumber', app.order_number(v_order),
        'orderType', v_order.type,
        'tableNumber', v_order.table_number,
        'reason', v_reason,
        'createdAt', app.iso(now()),
        'rounds', v_rounds));
  end if;

  return app.order_result(v_order.id);
end;
$$;

create function public.mark_round_delivered(p_cashier_session_id uuid, p_round_id uuid) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
  v_round public.order_rounds;
begin
  select * into v_round from public.order_rounds where id = p_round_id and location_id = v_actor.location_id;
  if not found then
    raise exception 'round_not_found';
  end if;
  if app.order_state(v_round.order_id) = 'voided' then
    raise exception 'order_voided';
  end if;

  insert into public.round_status_events (round_id, location_id, status, created_by_user, cashier_id)
  values (p_round_id, v_actor.location_id, 'entregado', v_actor.user_id, v_actor.cashier_id)
  on conflict (round_id, status) do nothing;
end;
$$;
