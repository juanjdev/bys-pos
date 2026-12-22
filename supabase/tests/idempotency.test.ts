import { newId } from '@bys/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { call, closeCash, createLocation, expectRpcError, line, openCash, pay, printJobs, service, type Fixture } from './fixture.ts';

let f: Fixture;

beforeAll(async () => {
  f = await createLocation();
  await openCash(f);
});

async function concurrently(fn: string, args: Record<string, unknown>, times = 4) {
  const results = await Promise.all(Array.from({ length: times }, () => f.station.rpc(fn, args)));
  for (const result of results) expect(result.error).toBeNull();
  return results.map((r) => r.data);
}

async function count(table: string, column: string, value: string) {
  const { data } = await service.from(table).select('id').eq(column, value);
  return data?.length ?? 0;
}

describe('concurrent identical submits', () => {
  it('creates one takeaway and returns it to every caller', async () => {
    const input = { orderId: newId(), roundId: newId(), lines: [line(f.menu.burger)], payments: [pay('cash', 15000)] };

    const results = await concurrently('submit_takeaway', { p_cashier_session_id: f.cashierSession, p_input: input });

    expect(new Set(results.map((r) => r.orderNumber)).size).toBe(1);
    expect(await count('payments', 'order_id', input.orderId)).toBe(1);
    expect(await printJobs(f.locationId, input.orderId)).toHaveLength(2);
  });

  it('opens one tab, adds one round and closes once', async () => {
    const orderId = newId();
    const opened = await concurrently('open_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, roundId: newId(), tableNumber: 8, lines: [line(f.menu.soda)] },
    });
    expect(new Set(opened.map((r) => r.orderNumber)).size).toBe(1);

    const roundId = newId();
    const rounds = await concurrently('add_round', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, roundId, lines: [line(f.menu.hotDog)] },
    });
    expect(rounds.map((r) => r.roundNo)).toEqual([2, 2, 2, 2]);

    await concurrently('close_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, payments: [pay('cash', 13000)] },
    });

    expect(await count('order_rounds', 'order_id', orderId)).toBe(2);
    expect(await count('payments', 'order_id', orderId)).toBe(1);
    expect((await printJobs(f.locationId, orderId)).map((j) => j.payload.kind)).toEqual([
      'kitchen_round',
      'kitchen_round',
      'receipt',
    ]);
  });

  it('voids once', async () => {
    const orderId = newId();
    await call(f.station, 'submit_takeaway', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, roundId: newId(), lines: [line(f.menu.soda)], payments: [pay('card', 4000)] },
    });

    await concurrently('void_order', {
      p_cashier_session_id: f.cashierSession,
      p_input: { voidId: newId(), orderId, reason: 'Duplicado' },
    });

    const events = await service.from('order_events').select('id').eq('order_id', orderId).eq('kind', 'voided');
    expect(events.data).toHaveLength(1);
  });

  it('rejects an id that already belongs to another order with a clear error', async () => {
    const reused = line(f.menu.soda);
    await call(f.station, 'submit_takeaway', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId: newId(), roundId: newId(), lines: [reused], payments: [pay('cash', 4000)] },
    });

    await expectRpcError(
      f.station,
      'submit_takeaway',
      {
        p_cashier_session_id: f.cashierSession,
        p_input: { orderId: newId(), roundId: newId(), lines: [reused], payments: [pay('cash', 4000)] },
      },
      'duplicate_id',
    );
  });
});

describe('ids reused for something else', () => {
  it('reprints once per request id and rejects an id that belongs to another job', async () => {
    const { orderId } = await call<{ orderId: string }>(f.station, 'submit_takeaway', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId: newId(), roundId: newId(), lines: [line(f.menu.soda)], payments: [pay('card', 4000)] },
    });
    const [kitchen, receipt] = await printJobs(f.locationId, orderId);
    const reprintId = newId();

    await concurrently('request_reprint', { p_id: reprintId, p_cashier_session_id: f.cashierSession, p_job_id: kitchen?.id });
    expect((await printJobs(f.locationId, orderId)).filter((j) => j.reprint)).toHaveLength(1);

    await expectRpcError(
      f.station,
      'request_reprint',
      { p_id: reprintId, p_cashier_session_id: f.cashierSession, p_job_id: receipt?.id },
      'duplicate_id',
    );
    await expectRpcError(
      f.station,
      'request_reprint',
      { p_id: receipt?.id, p_cashier_session_id: f.cashierSession, p_job_id: kitchen?.id },
      'duplicate_id',
    );
  });

  it('records a drawer opening once and rejects the same id with a different reason', async () => {
    const id = newId();
    const movementId = newId();
    await concurrently('record_drawer_opening', {
      p_id: id,
      p_cashier_session_id: f.cashierSession,
      p_reason: 'Cambio/sencillo',
      p_amount: 10000,
      p_direction: 'in',
      p_movement_id: movementId,
    });

    expect(await count('drawer_openings', 'id', id)).toBe(1);
    expect(await count('cash_movements', 'id', movementId)).toBe(1);
    await expectRpcError(
      f.station,
      'record_drawer_opening',
      { p_id: id, p_cashier_session_id: f.cashierSession, p_reason: 'Otro' },
      'duplicate_id',
    );
  });

  it('applies concurrent cashier upserts without errors and rejects an id from another location', async () => {
    const id = newId();
    const results = await Promise.all(
      ['Ana', 'Beatriz'].map((name) => f.owner.rpc('upsert_cashier', { p_id: id, p_name: name, p_role: 'cashier', p_pin: '4321' })),
    );
    for (const result of results) expect(result.error).toBeNull();
    const { data } = await service.from('cashiers').select('name').eq('id', id);
    expect(data).toHaveLength(1);

    const other = await createLocation();
    await expectRpcError(
      other.owner,
      'upsert_cashier',
      { p_id: id, p_name: 'Intruso', p_role: 'admin', p_pin: '0000' },
      'duplicate_id',
    );
    const after = await service.from('cashiers').select('location_id').eq('id', id).single();
    expect(after.data?.location_id).toBe(f.locationId);
  });

  it('rejects cash records whose id belongs to another location', async () => {
    const other = await createLocation();
    const sessionId = newId();
    await call(other.station, 'open_cash_session', {
      p_id: sessionId,
      p_cashier_session_id: other.cashierSession,
      p_opening_amount: 0,
    });
    const g = await createLocation();

    await expectRpcError(
      g.station,
      'open_cash_session',
      { p_id: sessionId, p_cashier_session_id: g.cashierSession, p_opening_amount: 0 },
      'duplicate_id',
    );

    const movementId = newId();
    await call(other.station, 'record_cash_movement', {
      p_id: movementId,
      p_cashier_session_id: other.cashierSession,
      p_direction: 'in',
      p_amount: 1000,
      p_reason: 'Base',
    });
    await openCash(g);
    await expectRpcError(
      g.station,
      'record_cash_movement',
      { p_id: movementId, p_cashier_session_id: g.cashierSession, p_direction: 'in', p_amount: 1000, p_reason: 'Base' },
      'duplicate_id',
    );
  });

  it('reviews a close once per id and rejects the id for a different close', async () => {
    const g = await createLocation();
    await openCash(g, 0);
    await closeCash(g, 0);
    await openCash(g, 0);
    await closeCash(g, 0);
    const closes = await service.from('cash_closes').select('id').eq('location_id', g.locationId).order('created_at');
    const [first, second] = (closes.data ?? []).map((c) => c.id as string);
    const reviewId = newId();

    await call(g.owner, 'review_cash_close', { p_id: reviewId, p_cash_close_id: first, p_note: 'Bien' });
    await call(g.owner, 'review_cash_close', { p_id: reviewId, p_cash_close_id: first, p_note: 'Bien' });
    await expectRpcError(g.owner, 'review_cash_close', { p_id: reviewId, p_cash_close_id: second, p_note: 'Bien' }, 'duplicate_id');
  });
});
