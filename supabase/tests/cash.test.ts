import { computeCashClose, newId, summarizeVoids, type MethodAmount } from '@bys/core';
import { describe, expect, it } from 'vitest';
import {
  call,
  closeCash,
  createLocation,
  expectRpcError,
  holdCashLock,
  line,
  openCash,
  pay,
  printJobs,
  service,
  takeaway,
} from './fixture.ts';

describe('cash session and close', () => {
  it('matches the core cash close and void summary for a full day', async () => {
    const f = await createLocation();
    await openCash(f, 100000);

    await takeaway(f, [line(f.menu.burger), line(f.menu.soda)], [pay('cash', 9000), pay('nequi', 10000)]);
    await takeaway(f, [line(f.menu.hotDog)], [pay('card', 9000)]);
    const voided = await takeaway(f, [line(f.menu.burger)], [pay('cash', 5000), pay('daviplata', 10000)]);
    await call(f.station, 'void_order', {
      p_input: { voidId: newId(), orderId: voided.orderId, reason: 'Cobro duplicado' },
      p_cashier_session_id: f.cashierSession,
    });
    for (const [direction, amount, reason] of [
      ['in', 50000, 'Base adicional'],
      ['out', 30000, 'Pago a proveedor'],
    ] as const) {
      await call(f.station, 'record_cash_movement', {
        p_id: newId(),
        p_cashier_session_id: f.cashierSession,
        p_direction: direction,
        p_amount: amount,
        p_reason: reason,
      });
    }
    await call(f.station, 'open_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId: newId(), roundId: newId(), tableNumber: 9, lines: [line(f.menu.soda)] },
    });

    const summary = await closeCash(f, 130000);

    const payments: MethodAmount[] = [
      { method: 'cash', amount: 9000 },
      { method: 'nequi', amount: 10000 },
      { method: 'card', amount: 9000 },
      { method: 'cash', amount: 5000 },
      { method: 'daviplata', amount: 10000 },
    ];
    const refunds: MethodAmount[] = [
      { method: 'cash', amount: 5000 },
      { method: 'daviplata', amount: 10000 },
    ];
    const expected = computeCashClose({
      openingAmount: 100000,
      payments,
      refunds,
      movements: [
        { direction: 'in', amount: 50000 },
        { direction: 'out', amount: 30000 },
      ],
      countedAmount: 130000,
    });

    expect(summary).toMatchObject(expected);
    expect(summary).toMatchObject({ expectedCash: 129000, difference: 1000, openTabs: 1 });

    const voids = summarizeVoids(summary.voids as Parameters<typeof summarizeVoids>[0]);
    expect(voids).toMatchObject({ count: 1, amount: 15000, byUser: [{ user: 'Marta', count: 1, amount: 15000 }] });
    expect(voids.items[0]?.reason).toBe('Cobro duplicado');
  });

  it('allows only one open session per location', async () => {
    const f = await createLocation();
    await openCash(f);
    await expectRpcError(
      f.station,
      'open_cash_session',
      { p_id: newId(), p_cashier_session_id: f.cashierSession, p_opening_amount: 0 },
      'cash_session_already_open',
    );
  });

  it('stores reviews as new records and leaves the close untouched', async () => {
    const f = await createLocation();
    await openCash(f, 20000);
    const summary = await closeCash(f, 20000);
    const close = await service.from('cash_closes').select('id').eq('location_id', f.locationId).single();
    const closeId = close.data?.id as string;

    await expectRpcError(
      f.station,
      'review_cash_close',
      { p_id: newId(), p_cash_close_id: closeId, p_note: null, p_cashier_session_id: f.cashierSession },
      'admin_required',
    );
    await call(f.owner, 'review_cash_close', { p_id: newId(), p_cash_close_id: closeId, p_note: 'Todo bien' });

    const reviews = await service.from('cash_close_reviews').select('note').eq('cash_close_id', closeId);
    expect(reviews.data).toEqual([{ note: 'Todo bien' }]);
    const after = await service.from('cash_closes').select('summary').eq('id', closeId).single();
    expect(after.data?.summary).toEqual(summary);
  });

  it('lets only an admin open the drawer without a sale', async () => {
    const f = await createLocation();
    await expectRpcError(
      f.station,
      'record_drawer_opening',
      { p_id: newId(), p_cashier_session_id: f.cashierSession, p_reason: 'Cambio' },
      'admin_required',
    );

    await call(f.station, 'record_drawer_opening', { p_id: newId(), p_cashier_session_id: f.adminSession, p_reason: 'Cambio' });

    const openings = await service.from('drawer_openings').select('reason').eq('location_id', f.locationId);
    expect(openings.data).toEqual([{ reason: 'Cambio' }]);
    const jobs = await printJobs(f.locationId);
    expect(jobs.map((j) => [j.printer, j.payload.kind])).toEqual([['cashier', 'drawer_kick']]);
  });
});

describe('cash lock', () => {
  it('makes payments wait while the cash session is being closed', async () => {
    const f = await createLocation();
    await openCash(f);
    const tabId = newId();
    await call(f.station, 'open_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId: tabId, roundId: newId(), tableNumber: 1, lines: [line(f.menu.soda)] },
    });

    for (const submit of [
      () => takeaway(f, [line(f.menu.soda)], [pay('cash', 4000)]),
      () => call(f.station, 'close_tab', { p_cashier_session_id: f.cashierSession, p_input: { orderId: tabId, payments: [pay('cash', 4000)] } }),
    ]) {
      const held = holdCashLock(f.locationId, 2);
      await new Promise((resolve) => setTimeout(resolve, 500));
      const started = Date.now();
      await submit();
      expect(Date.now() - started).toBeGreaterThan(1000);
      await held;
    }
  });
});
