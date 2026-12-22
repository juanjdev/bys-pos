import { menuChangedDetail, newId, printJobPayload } from '@bys/core';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  call,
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

let f: Fixture;

beforeAll(async () => {
  f = await createLocation();
  await openCash(f);
});

async function openTab(tableNumber: number, lines = [line(f.menu.burger)]) {
  const orderId = newId();
  await call(f.station, 'open_tab', {
    p_cashier_session_id: f.cashierSession,
    p_input: { orderId, roundId: newId(), tableNumber, lines },
  });
  return orderId;
}

async function addRound(orderId: string, lines = [line(f.menu.soda)]) {
  const roundId = newId();
  const result = await call<{ roundNo: number }>(f.station, 'add_round', {
    p_cashier_session_id: f.cashierSession,
    p_input: { orderId, roundId, lines },
  });
  return { roundId, ...result };
}

describe('takeaway', () => {
  it('creates the order, payments, kitchen ticket and receipt in one call', async () => {
    const result = await takeaway(
      f,
      [line(f.menu.burger, 1, [f.menu.extraCheese]), line(f.menu.soda)],
      [pay('cash', 12000), pay('nequi', 10000)],
      20000,
    );

    expect(result.total).toBe(22000);
    // Both jobs come from the same transaction and share created_at, so compare them by printer.
    const jobs = (await printJobs(f.locationId, result.orderId)).sort((a, b) => a.printer.localeCompare(b.printer));
    expect(jobs.map((j) => [j.printer, j.payload.kind])).toEqual([
      ['cashier', 'receipt'],
      ['kitchen', 'kitchen_round'],
    ]);
    expect(jobs[0]?.payload).toMatchObject({ total: 22000, cashTendered: 20000, openDrawer: true });
    for (const job of jobs) expect(printJobPayload.safeParse(job.payload).success).toBe(true);
  });

  it('rejects cash tendered below the cash portion', async () => {
    const orderId = newId();
    await expectRpcError(
      f.station,
      'submit_takeaway',
      {
        p_cashier_session_id: f.cashierSession,
        p_input: { orderId, roundId: newId(), lines: [line(f.menu.burger)], payments: [pay('cash', 10000), pay('card', 5000)] },
        p_cash_tendered: 8000,
      },
      'insufficient_cash',
    );
    expect(await printJobs(f.locationId, orderId)).toEqual([]);
  });

  it('leaves nothing behind when the payments do not match the total', async () => {
    const orderId = newId();
    await expectRpcError(
      f.station,
      'submit_takeaway',
      {
        p_cashier_session_id: f.cashierSession,
        p_input: { orderId, roundId: newId(), lines: [line(f.menu.burger)], payments: [pay('cash', 10000)] },
      },
      'payment_mismatch',
    );

    const orders = await service.from('orders').select('id').eq('id', orderId);
    expect(orders.data).toEqual([]);
    expect(await printJobs(f.locationId, orderId)).toEqual([]);
  });

  it('returns the same order when the same submit is retried', async () => {
    const input = { orderId: newId(), roundId: newId(), lines: [line(f.menu.hotDog)], payments: [pay('card', 9000)] };
    const args = { p_cashier_session_id: f.cashierSession, p_input: input };

    const first = await call<{ orderNumber: string }>(f.station, 'submit_takeaway', args);
    const second = await call<{ orderNumber: string }>(f.station, 'submit_takeaway', args);

    expect(second.orderNumber).toBe(first.orderNumber);
    const payments = await service.from('payments').select('id').eq('order_id', input.orderId);
    expect(payments.data).toHaveLength(1);
    expect(await printJobs(f.locationId, input.orderId)).toHaveLength(2);
  });

  it('returns the current prices of every changed item so the cashier can refresh the draft', async () => {
    const g = await createLocation();
    await openCash(g);
    await service.from('products').update({ price: 16000 }).eq('id', g.menu.burger.id);
    await service.from('modifiers').update({ active: false }).eq('id', g.menu.extraCheese.id);

    const { error } = await g.station.rpc('submit_takeaway', {
      p_cashier_session_id: g.cashierSession,
      p_input: {
        orderId: newId(),
        roundId: newId(),
        lines: [line(g.menu.burger, 1, [g.menu.extraCheese]), line(g.menu.soda)],
        payments: [pay('cash', 22000)],
      },
    });

    expect(error?.message).toBe('menu_changed');
    const detail = menuChangedDetail.parse(JSON.parse(error?.details ?? '{}'));
    expect(detail.products).toEqual([{ productId: g.menu.burger.id, name: 'Hamburguesa sencilla', price: 16000, available: true }]);
    expect(detail.modifiers).toEqual([
      { productId: g.menu.burger.id, modifierId: g.menu.extraCheese.id, name: 'Queso extra', priceDelta: 3000, available: false },
    ]);
  });

  it('rejects lines priced with a stale menu and keeps past lines unchanged', async () => {
    const { orderId } = await takeaway(f, [line(f.menu.soda)], [pay('cash', 4000)]);
    await service.from('products').update({ price: 5000 }).eq('id', f.menu.soda.id);

    await expectRpcError(
      f.station,
      'submit_takeaway',
      {
        p_cashier_session_id: f.cashierSession,
        p_input: { orderId: newId(), roundId: newId(), lines: [line(f.menu.soda)], payments: [pay('cash', 4000)] },
      },
      'menu_changed',
    );

    const past = await service.from('order_lines').select('unit_price').eq('order_id', orderId);
    expect(past.data).toEqual([{ unit_price: 4000 }]);

    const fresh = await takeaway(f, [line({ ...f.menu.soda, price: 5000 })], [pay('cash', 5000)]);
    expect(fresh.total).toBe(5000);
    await service.from('products').update({ price: 4000 }).eq('id', f.menu.soda.id);
  });

  it('needs an open cash session to take payment', async () => {
    const g = await createLocation();
    await expectRpcError(
      g.station,
      'submit_takeaway',
      {
        p_cashier_session_id: g.cashierSession,
        p_input: { orderId: newId(), roundId: newId(), lines: [line(g.menu.soda)], payments: [pay('cash', 4000)] },
      },
      'no_open_cash_session',
    );
  });
});

describe('dine-in tabs', () => {
  it('allows only one open tab per table', async () => {
    await openTab(1);
    await expectRpcError(
      f.station,
      'open_tab',
      {
        p_cashier_session_id: f.cashierSession,
        p_input: { orderId: newId(), roundId: newId(), tableNumber: 1, lines: [line(f.menu.soda)] },
      },
      'table_has_open_tab',
    );
  });

  it('prints each round with only its own items', async () => {
    const orderId = await openTab(2, [line(f.menu.burger, 2)]);
    const round2 = await addRound(orderId, [line(f.menu.soda, 3)]);
    const again = await call<{ roundNo: number }>(f.station, 'add_round', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, roundId: round2.roundId, lines: [line(f.menu.soda, 3)] },
    });

    expect(round2.roundNo).toBe(2);
    expect(again.roundNo).toBe(2);
    const jobs = await printJobs(f.locationId, orderId);
    expect(jobs.map((j) => [j.payload.roundNo, j.payload.lines])).toEqual([
      [1, [{ quantity: 2, productName: 'Hamburguesa sencilla', modifiers: [] }]],
      [2, [{ quantity: 3, productName: 'Gaseosa', modifiers: [] }]],
    ]);
  });

  it('voids a line: excluded from the total, ANULADO ticket for that line only', async () => {
    const burger = line(f.menu.burger, 1, [f.menu.noOnion]);
    const orderId = await openTab(3, [burger, line(f.menu.soda)]);

    const result = await call<{ total: number }>(f.station, 'void_line', {
      p_cashier_session_id: f.cashierSession,
      p_input: { voidId: newId(), lineId: burger.id, reason: 'Se equivocó de pedido' },
    });

    expect(result.total).toBe(4000);
    const voidJob = (await printJobs(f.locationId, orderId)).find((j) => j.payload.kind === 'line_void');
    expect(voidJob?.payload).toMatchObject({
      tableNumber: 3,
      roundNo: 1,
      line: { quantity: 1, productName: 'Hamburguesa sencilla', modifiers: ['Sin cebolla'] },
    });
    expect(printJobPayload.safeParse(voidJob?.payload).success).toBe(true);
  });

  it('closes with an exact mixed payment and rejects any other sum', async () => {
    const orderId = await openTab(4, [line(f.menu.burger), line(f.menu.hotDog)]);
    const close = (payments: unknown[]) => ({
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, payments },
    });

    await expectRpcError(f.station, 'close_tab', close([pay('cash', 20000)]), 'payment_mismatch');
    await expectRpcError(f.station, 'close_tab', close([pay('cash', 20000), pay('nequi', 5000)]), 'payment_mismatch');

    const result = await call<{ state: string }>(f.station, 'close_tab', close([pay('cash', 14000), pay('daviplata', 10000)]));
    expect(result.state).toBe('closed');

    const receipt = (await printJobs(f.locationId, orderId)).find((j) => j.payload.kind === 'receipt');
    expect(receipt?.payload).toMatchObject({ total: 24000, openDrawer: true, tableNumber: 4 });
  });

  it('rejects new rounds and line voids once the tab is closed', async () => {
    const soda = line(f.menu.soda);
    const orderId = await openTab(5, [soda]);
    await call(f.station, 'close_tab', {
      p_cashier_session_id: f.cashierSession,
      p_input: { orderId, payments: [pay('card', 4000)] },
    });

    await expectRpcError(
      f.station,
      'add_round',
      { p_cashier_session_id: f.cashierSession, p_input: { orderId, roundId: newId(), lines: [line(f.menu.soda)] } },
      'tab_not_open',
    );
    await expectRpcError(
      f.station,
      'void_line',
      { p_cashier_session_id: f.cashierSession, p_input: { voidId: newId(), lineId: soda.id, reason: 'Error' } },
      'tab_not_open',
    );
  });

  it('marks a round delivered once', async () => {
    const orderId = await openTab(6);
    const rounds = await service.from('order_rounds').select('id').eq('order_id', orderId);
    const roundId = rounds.data?.[0]?.id as string;

    await call(f.station, 'mark_round_delivered', { p_cashier_session_id: f.cashierSession, p_round_id: roundId });
    await call(f.station, 'mark_round_delivered', { p_cashier_session_id: f.cashierSession, p_round_id: roundId });

    const events = await service.from('round_status_events').select('status').eq('round_id', roundId);
    expect(events.data).toEqual([{ status: 'entregado' }]);
  });
});
