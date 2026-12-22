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

describe('drawer opens for cash access', () => {
  async function openings(locationId: string) {
    const { data } = await service
      .from('drawer_openings')
      .select('kind, cash_session_id, cash_movement_id, reason')
      .eq('location_id', locationId)
      .order('created_at');
    return data ?? [];
  }

  async function kicks(locationId: string) {
    return (await printJobs(locationId)).filter((j) => j.printer === 'cashier' && j.payload.kind === 'drawer_kick');
  }

  it('opens when a cash session is opened, once per session', async () => {
    const f = await createLocation();
    const sessionId = newId();
    const args = { p_id: sessionId, p_cashier_session_id: f.cashierSession, p_opening_amount: 50000 };

    await call(f.station, 'open_cash_session', args);
    await call(f.station, 'open_cash_session', args);

    expect(await openings(f.locationId)).toEqual([
      { kind: 'session_open', cash_session_id: sessionId, cash_movement_id: null, reason: 'Apertura de caja' },
    ]);
    expect(await kicks(f.locationId)).toHaveLength(1);
  });

  it('opens for every cash movement, linked to it', async () => {
    const f = await createLocation();
    const sessionId = await openCash(f);
    const cashIn = newId();
    const cashOut = newId();

    for (const [id, direction, reason] of [
      [cashIn, 'in', 'Base adicional'],
      [cashOut, 'out', 'Pago a proveedor'],
      [cashOut, 'out', 'Pago a proveedor'],
    ] as const) {
      await call(f.station, 'record_cash_movement', {
        p_id: id,
        p_cashier_session_id: f.cashierSession,
        p_direction: direction,
        p_amount: 10000,
        p_reason: reason,
      });
    }

    const movementOpenings = (await openings(f.locationId)).filter((o) => o.kind === 'cash_movement');
    expect(movementOpenings).toEqual([
      { kind: 'cash_movement', cash_session_id: sessionId, cash_movement_id: cashIn, reason: 'Base adicional' },
      { kind: 'cash_movement', cash_session_id: sessionId, cash_movement_id: cashOut, reason: 'Pago a proveedor' },
    ]);
    expect(await kicks(f.locationId)).toHaveLength(3);
  });

  it('opens when the cashier starts counting for the close', async () => {
    const f = await createLocation();
    await expectRpcError(f.station, 'start_cash_count', { p_id: newId(), p_cashier_session_id: f.cashierSession }, 'no_open_cash_session');

    const sessionId = await openCash(f);
    const countId = newId();
    await call(f.station, 'start_cash_count', { p_id: countId, p_cashier_session_id: f.cashierSession });
    await call(f.station, 'start_cash_count', { p_id: countId, p_cashier_session_id: f.cashierSession });

    const counts = (await openings(f.locationId)).filter((o) => o.kind === 'session_count');
    expect(counts).toEqual([{ kind: 'session_count', cash_session_id: sessionId, cash_movement_id: null, reason: 'Conteo de cierre' }]);
    expect(await kicks(f.locationId)).toHaveLength(2);
  });

  it('lets a cashier open it for a reason that moves no money', async () => {
    const f = await createLocation();
    const sessionId = await openCash(f);

    await call(f.station, 'record_drawer_opening', {
      p_id: newId(),
      p_cashier_session_id: f.cashierSession,
      p_reason: 'Emergencia',
      p_note: 'Se trabó el cajón',
    });

    expect((await openings(f.locationId)).filter((o) => o.kind === 'manual')).toEqual([
      { kind: 'manual', cash_session_id: sessionId, cash_movement_id: null, reason: 'Emergencia' },
    ]);
    expect(await kicks(f.locationId)).toHaveLength(2);
    const movements = await service.from('cash_movements').select('id').eq('location_id', f.locationId);
    expect(movements.data).toEqual([]);
  });

  it('records a linked cash movement for reasons that move money, so the close reconciles', async () => {
    const f = await createLocation();
    await openCash(f, 100000);
    const supplier = newId();
    const change = newId();

    await call(f.station, 'record_drawer_opening', {
      p_id: newId(),
      p_cashier_session_id: f.cashierSession,
      p_reason: 'Pago a proveedor',
      p_amount: 30000,
      p_direction: 'out',
      p_movement_id: supplier,
    });
    await call(f.station, 'record_drawer_opening', {
      p_id: newId(),
      p_cashier_session_id: f.adminSession,
      p_reason: 'Cambio/sencillo',
      p_amount: 20000,
      p_direction: 'in',
      p_movement_id: change,
    });

    const linked = (await openings(f.locationId)).filter((o) => o.kind === 'cash_movement');
    expect(linked.map((o) => [o.cash_movement_id, o.reason])).toEqual([
      [supplier, 'Pago a proveedor'],
      [change, 'Cambio/sencillo'],
    ]);
    const movements = await service.from('cash_movements').select('id, direction, amount, reason').eq('location_id', f.locationId).order('created_at');
    expect(movements.data).toEqual([
      { id: supplier, direction: 'out', amount: 30000, reason: 'Pago a proveedor' },
      { id: change, direction: 'in', amount: 20000, reason: 'Cambio/sencillo' },
    ]);

    const summary = await closeCash(f, 90000);
    expect(summary).toMatchObject({ cashIn: 20000, cashOut: 30000, expectedCash: 90000, difference: 0 });
  });

  it('summarizes every drawer opening of the session in the close', async () => {
    const f = await createLocation();
    await openCash(f);
    await call(f.station, 'record_drawer_opening', {
      p_id: newId(),
      p_cashier_session_id: f.cashierSession,
      p_reason: 'Compra',
      p_note: 'Bolsas',
      p_amount: 8000,
      p_direction: 'out',
      p_movement_id: newId(),
    });
    await call(f.station, 'record_drawer_opening', { p_id: newId(), p_cashier_session_id: f.adminSession, p_reason: 'Otro' });
    await call(f.station, 'start_cash_count', { p_id: newId(), p_cashier_session_id: f.cashierSession });

    const summary = await closeCash(f, 92000);

    expect(summary.drawerOpenings).toMatchObject([
      { kind: 'session_open', reason: 'Apertura de caja', user: 'Marta', amount: null, direction: null, note: null },
      { kind: 'cash_movement', reason: 'Compra', user: 'Marta', amount: 8000, direction: 'out', note: 'Bolsas' },
      { kind: 'manual', reason: 'Otro', user: 'Don Luis', amount: null, direction: null, note: null },
      { kind: 'session_count', reason: 'Conteo de cierre', user: 'Marta', amount: null, direction: null, note: null },
    ]);
  });

  it('validates the reason, the amount and the direction', async () => {
    const f = await createLocation();
    const open = (args: Record<string, unknown>) => ({ p_id: newId(), p_cashier_session_id: f.cashierSession, ...args });

    await expectRpcError(f.station, 'record_drawer_opening', open({ p_reason: 'Emergencia' }), 'no_open_cash_session');
    await openCash(f);
    await expectRpcError(f.station, 'record_drawer_opening', open({ p_reason: 'Porque sí' }), 'invalid_reason');
    await expectRpcError(f.station, 'record_drawer_opening', open({ p_reason: 'Compra' }), 'amount_required');
    await expectRpcError(
      f.station,
      'record_drawer_opening',
      open({ p_reason: 'Compra', p_amount: 5000, p_direction: 'in', p_movement_id: newId() }),
      'invalid_direction',
    );
    await expectRpcError(
      f.station,
      'record_drawer_opening',
      open({ p_reason: 'Emergencia', p_amount: 5000, p_direction: 'out', p_movement_id: newId() }),
      'amount_not_allowed',
    );
    await expectRpcError(f.owner, 'record_drawer_opening', open({ p_reason: 'Emergencia' }), 'not_allowed');
  });
});
