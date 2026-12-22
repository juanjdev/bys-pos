import { newId, printJobPayload } from '@bys/core';
import { describe, expect, it } from 'vitest';
import {
  call,
  closeCash,
  createLocation,
  expectRpcError,
  line,
  openCash,
  pay,
  printJobs,
  service,
  takeaway,
  type Fixture,
} from './fixture.ts';

function voidOrder(f: Fixture, orderId: string, session: string | null, reason = 'Pedido equivocado', voidId = newId()) {
  return { p_input: { voidId, orderId, reason }, p_cashier_session_id: session };
}

async function refunds(orderId: string) {
  const payments = await service.from('payments').select('id').eq('order_id', orderId);
  const ids = (payments.data ?? []).map((p) => p.id);
  const voids = await service.from('payment_voids').select('method, amount, cash_session_id').in('payment_id', ids);
  return voids.data ?? [];
}

describe('order void', () => {
  it('lets a cashier void a paid order while its cash session is still open', async () => {
    const f = await createLocation();
    const sessionId = await openCash(f);
    const { orderId } = await takeaway(f, [line(f.menu.burger)], [pay('cash', 10000), pay('nequi', 5000)]);

    const result = await call<{ state: string }>(f.station, 'void_order', voidOrder(f, orderId, f.cashierSession));

    expect(result.state).toBe('voided');
    expect(await refunds(orderId)).toEqual(
      expect.arrayContaining([
        { method: 'cash', amount: 10000, cash_session_id: sessionId },
        { method: 'nequi', amount: 5000, cash_session_id: sessionId },
      ]),
    );
  });

  it('requires an admin once the session that took the payment is closed', async () => {
    const f = await createLocation();
    await openCash(f);
    const first = await takeaway(f, [line(f.menu.soda)], [pay('cash', 4000)]);
    const second = await takeaway(f, [line(f.menu.soda)], [pay('card', 4000)]);
    await closeCash(f, 104000);
    await openCash(f, 50000);

    await expectRpcError(f.station, 'void_order', voidOrder(f, first.orderId, f.cashierSession), 'admin_required');
    const byAdminPin = await call<{ state: string }>(f.station, 'void_order', voidOrder(f, first.orderId, f.adminSession));
    const byOwner = await call<{ state: string }>(f.owner, 'void_order', voidOrder(f, second.orderId, null));

    expect(byAdminPin.state).toBe('voided');
    expect(byOwner.state).toBe('voided');
  });

  it('records the refund in the current session and never alters a past close', async () => {
    const f = await createLocation();
    await openCash(f, 100000);
    const { orderId } = await takeaway(f, [line(f.menu.burger)], [pay('cash', 15000)]);
    const pastClose = await closeCash(f, 115000);
    const todaySession = await openCash(f, 80000);

    await call(f.owner, 'void_order', voidOrder(f, orderId, null, 'Cliente devolvió el pedido'));
    const todayClose = await closeCash(f, 65000);

    expect(pastClose).toMatchObject({ expectedCash: 115000, difference: 0 });
    const stored = await service.from('cash_closes').select('summary').neq('cash_session_id', todaySession).eq('location_id', f.locationId);
    expect(stored.data?.[0]?.summary).toEqual(pastClose);

    expect(todayClose).toMatchObject({
      expectedCash: 65000,
      difference: 0,
      refundsByMethod: { cash: 15000, card: 0, nequi: 0, daviplata: 0 },
      salesByMethod: { cash: 0, card: 0, nequi: 0, daviplata: 0 },
    });
    expect(todayClose.voids).toEqual([
      { orderNumber: '1', user: 'Papá', reason: 'Cliente devolvió el pedido', refunds: [{ method: 'cash', amount: 15000 }] },
    ]);
  });

  it('opens the drawer when it refunds cash, recorded as a drawer opening linked to the void', async () => {
    const f = await createLocation();
    await openCash(f);
    const cash = await takeaway(f, [line(f.menu.burger)], [pay('cash', 10000), pay('card', 5000)]);
    const card = await takeaway(f, [line(f.menu.soda)], [pay('card', 4000)]);
    const voidId = newId();

    await call(f.station, 'void_order', voidOrder(f, cash.orderId, f.cashierSession, 'Pedido equivocado', voidId));
    await call(f.station, 'void_order', voidOrder(f, card.orderId, f.cashierSession));

    const openings = await service
      .from('drawer_openings')
      .select('kind, order_event_id, reason')
      .eq('location_id', f.locationId)
      .eq('kind', 'refund');
    expect(openings.data).toEqual([{ kind: 'refund', order_event_id: voidId, reason: 'Pedido equivocado' }]);
    const kicks = (await printJobs(f.locationId, cash.orderId)).filter((j) => j.payload.kind === 'drawer_kick');
    expect(kicks).toHaveLength(1);
    expect(kicks[0]?.printer).toBe('cashier');
    expect((await printJobs(f.locationId, card.orderId)).filter((j) => j.payload.kind === 'drawer_kick')).toEqual([]);
  });

  it('is idempotent', async () => {
    const f = await createLocation();
    await openCash(f);
    const { orderId } = await takeaway(f, [line(f.menu.burger)], [pay('cash', 15000)]);
    const args = voidOrder(f, orderId, f.cashierSession);

    await call(f.station, 'void_order', args);
    await call(f.station, 'void_order', args);
    await call(f.station, 'void_order', voidOrder(f, orderId, f.cashierSession, 'Otra razón'));

    const events = await service.from('order_events').select('id').eq('order_id', orderId).eq('kind', 'voided');
    expect(events.data).toHaveLength(1);
    expect(await refunds(orderId)).toHaveLength(1);
    expect((await printJobs(f.locationId, orderId)).filter((j) => j.payload.kind === 'order_void')).toHaveLength(1);
  });

  it('prints ANULADO only for rounds not yet delivered', async () => {
    const f = await createLocation();
    const orderId = newId();
    const round1 = newId();
    const round2 = newId();
    const soda = line(f.menu.soda, 2);
    const voidedBurger = line(f.menu.burger);
    await call(f.station, 'open_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, roundId: round1, tableNumber: 7, lines: [line(f.menu.hotDog)] },
    });
    await call(f.station, 'add_round', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, roundId: round2, lines: [soda, voidedBurger] },
    });
    await call(f.station, 'void_line', {
      p_cashier_session_id: f.cashierSession,
      p_input: { voidId: newId(), lineId: voidedBurger.id, reason: 'No había' },
    });
    await call(f.station, 'mark_round_delivered', { p_cashier_session_id: f.cashierSession, p_round_id: round1 });

    await call(f.station, 'void_order', voidOrder(f, orderId, f.cashierSession, 'Cliente se fue'));

    const job = (await printJobs(f.locationId, orderId)).find((j) => j.payload.kind === 'order_void');
    expect(job?.payload).toMatchObject({
      tableNumber: 7,
      reason: 'Cliente se fue',
      rounds: [{ roundNo: 2, lines: [{ quantity: 2, productName: 'Gaseosa', modifiers: [] }] }],
    });
    expect(printJobPayload.safeParse(job?.payload).success).toBe(true);
  });

  it('voids an open tab with no payments even without a cash session', async () => {
    const f = await createLocation();
    const orderId = newId();
    await call(f.station, 'open_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, roundId: newId(), tableNumber: 2, lines: [line(f.menu.soda)] },
    });

    const result = await call<{ state: string }>(f.station, 'void_order', voidOrder(f, orderId, f.cashierSession));
    expect(result.state).toBe('voided');
  });

  it('needs an open cash session to refund payments', async () => {
    const f = await createLocation();
    await openCash(f);
    const { orderId } = await takeaway(f, [line(f.menu.soda)], [pay('cash', 4000)]);
    await closeCash(f, 104000);

    await expectRpcError(f.owner, 'void_order', voidOrder(f, orderId, null), 'no_open_cash_session');
  });

  it('requires a reason', async () => {
    const f = await createLocation();
    await openCash(f);
    const { orderId } = await takeaway(f, [line(f.menu.soda)], [pay('cash', 4000)]);

    await expectRpcError(f.station, 'void_order', voidOrder(f, orderId, f.cashierSession, '   '), 'reason_required');
  });
});
