import { newId } from '@bys/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { anonClient, createLocation, line, openCash, pay, service, takeaway, type Fixture } from './fixture.ts';

let f: Fixture;
let other: Fixture;
let orderId: string;

beforeAll(async () => {
  [f, other] = await Promise.all([createLocation(), createLocation()]);
  await openCash(f);
  ({ orderId } = await takeaway(f, [line(f.menu.burger)], [pay('cash', 15000)]));
});

describe('access', () => {
  it('denies anonymous clients everything', async () => {
    const anon = anonClient();
    const { data } = await anon.from('orders').select('id');
    expect(data ?? []).toEqual([]);
    const { error } = await anon.rpc('verify_pin', { p_cashier_id: f.cashierId, p_pin: '1234' });
    expect(error).not.toBeNull();
  });

  it('lets staff read only their own location', async () => {
    const own = await f.station.from('orders').select('id');
    expect(own.data?.map((o) => o.id)).toEqual([orderId]);

    const foreign = await other.station.from('orders').select('id');
    expect(foreign.data).toEqual([]);
    const foreignOwner = await other.owner.from('payments').select('id');
    expect(foreignOwner.data).toEqual([]);
  });

  it('keeps the print agent away from orders and payments', async () => {
    for (const table of ['orders', 'order_lines', 'payments', 'cash_sessions']) {
      const { data } = await f.agent.from(table).select('id');
      expect(data ?? [], table).toEqual([]);
    }
    const jobs = await f.agent.from('print_jobs').select('id');
    expect(jobs.data?.length).toBeGreaterThan(0);
  });

  it('never exposes PIN hashes', async () => {
    const { error } = await f.station.from('cashiers').select('pin_hash');
    expect(error).not.toBeNull();
    const names = await f.station.from('cashiers').select('name');
    expect(names.data?.map((c) => c.name).sort()).toEqual(['Don Luis', 'Marta']);
  });

  it('rejects direct writes from clients', async () => {
    const insert = await f.station.from('orders').insert({
      id: newId(),
      location_id: f.locationId,
      type: 'takeaway',
      seq: 999,
      business_date: '2026-12-21',
      created_by_user: newId(),
    });
    expect(insert.error).not.toBeNull();

    const update = await f.agent.from('print_jobs').update({ status: 'printed' }).eq('location_id', f.locationId).select();
    expect(update.data ?? []).toEqual([]);
    const jobs = await service.from('print_jobs').select('status').eq('location_id', f.locationId);
    expect(jobs.data?.every((j) => j.status === 'pending')).toBe(true);
  });

  it('rejects updates and deletes on append-only tables, even for the service role', async () => {
    const update = await service.from('payments').update({ amount: 1 }).eq('order_id', orderId);
    expect(update.error?.message).toBe('append_only');
    const remove = await service.from('order_lines').delete().eq('order_id', orderId);
    expect(remove.error?.message).toBe('append_only');
  });

  it('only lets members call the functions their role allows', async () => {
    const asAgent = await f.agent.rpc('open_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId: newId(), roundId: newId(), tableNumber: 1, lines: [line(f.menu.soda)] },
    });
    expect(asAgent.error?.message).toBe('not_allowed');

    const asStation = await f.station.rpc('claim_print_job', { p_job_id: newId() });
    expect(asStation.error?.message).toBe('not_allowed');

    const foreignSession = await other.station.rpc('open_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId: newId(), roundId: newId(), tableNumber: 1, lines: [line(f.menu.soda)] },
    });
    expect(foreignSession.error?.message).toBe('cashier_session_required');
  });
});
