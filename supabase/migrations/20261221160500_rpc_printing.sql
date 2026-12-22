create function public.request_reprint(p_id uuid, p_cashier_session_id uuid, p_job_id uuid) returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor app.actor := app.require_actor(p_cashier_session_id);
begin
  if not exists (select 1 from public.print_jobs where id = p_job_id and location_id = v_actor.location_id) then
    raise exception 'print_job_not_found';
  end if;

  insert into public.print_jobs (id, location_id, printer, order_id, payload, reprint, reprint_of)
  select p_id, j.location_id, j.printer, j.order_id, j.payload, true, j.id
    from public.print_jobs j
   where j.id = p_job_id and j.location_id = v_actor.location_id
  on conflict (id) do nothing;

  if not found and not exists (
    select 1 from public.print_jobs where id = p_id and location_id = v_actor.location_id and reprint_of = p_job_id
  ) then
    raise exception 'duplicate_id';
  end if;
  return p_id;
end;
$$;

-- Atomic claim: Realtime and polling can both deliver the same job, only one claim wins.
create function public.claim_print_job(p_job_id uuid) returns public.print_jobs
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent public.members := app.require_agent();
  v_job public.print_jobs;
begin
  update public.print_jobs
     set status = 'printing', attempts = attempts + 1, claimed_at = now(), updated_at = now()
   where id = p_job_id and location_id = v_agent.location_id and status = 'pending'
  returning * into v_job;
  return v_job;
end;
$$;

-- printed: done. failed: gave up without writing (the agent retries before reporting).
-- unknown: bytes were written, only a manual reprint sends it again.
create function public.report_print_job(p_job_id uuid, p_outcome text, p_error text default null) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent public.members := app.require_agent();
begin
  if p_outcome not in ('printed', 'failed', 'unknown') then
    raise exception 'invalid_outcome';
  end if;

  update public.print_jobs
     set status = p_outcome,
         last_error = case when p_outcome = 'printed' then null else left(p_error, 500) end,
         printed_at = case when p_outcome = 'printed' then now() else printed_at end,
         updated_at = now()
   where id = p_job_id and location_id = v_agent.location_id and status = 'printing';
  if not found then
    raise exception 'print_job_not_claimed';
  end if;
end;
$$;

create function public.record_heartbeat(p_version text, p_printers jsonb) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent public.members := app.require_agent();
begin
  insert into public.agent_heartbeats (agent_user_id, location_id, version, printers, seen_at)
  values (v_agent.user_id, v_agent.location_id, p_version, p_printers, now())
  on conflict (agent_user_id) do update
    set version = excluded.version, printers = excluded.printers, seen_at = excluded.seen_at;
end;
$$;

create function public.record_connectivity_event(p_id uuid, p_started_at timestamptz, p_ended_at timestamptz) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agent public.members := app.require_agent();
begin
  insert into public.connectivity_events (id, location_id, agent_user_id, started_at, ended_at)
  values (p_id, v_agent.location_id, v_agent.user_id, p_started_at, p_ended_at)
  on conflict (id) do nothing;

  if not found and not exists (
    select 1 from public.connectivity_events
     where id = p_id and agent_user_id = v_agent.user_id and started_at = p_started_at and ended_at = p_ended_at
  ) then
    raise exception 'duplicate_id';
  end if;
end;
$$;

-- Clients call the public functions only; internal helpers stay private.
revoke all on all functions in schema app from public;
grant execute on function app.current_location_id() to authenticated;
grant execute on function app.member_role() to authenticated;

revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.verify_pin(uuid, text),
  public.upsert_cashier(uuid, text, text, text, boolean),
  public.end_cashier_session(uuid),
  public.open_cash_session(uuid, uuid, integer),
  public.record_cash_movement(uuid, uuid, text, integer, text, text),
  public.close_cash_session(uuid, uuid, integer),
  public.review_cash_close(uuid, uuid, text, uuid),
  public.record_drawer_opening(uuid, uuid, text, text, integer, text, uuid),
  public.start_cash_count(uuid, uuid),
  public.submit_takeaway(uuid, jsonb, integer),
  public.open_tab(uuid, jsonb),
  public.add_round(uuid, jsonb),
  public.void_line(uuid, jsonb),
  public.close_tab(uuid, jsonb, integer),
  public.void_order(jsonb, uuid),
  public.mark_round_delivered(uuid, uuid),
  public.request_reprint(uuid, uuid, uuid),
  public.claim_print_job(uuid),
  public.report_print_job(uuid, text, text),
  public.record_heartbeat(text, jsonb),
  public.record_connectivity_event(uuid, timestamptz, timestamptz)
to authenticated;

grant execute on function
  public.begin_admin_login(text, text, integer, integer),
  public.finish_admin_login(bigint, boolean)
to service_role;
