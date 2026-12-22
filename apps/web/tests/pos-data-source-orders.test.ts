import { beforeAll, describe, expect, it } from 'vitest';
import { newId } from '@bys/core';
import { SupabaseDataSource } from '../data/supabase/pos-data-source';
import { PosError } from '../data/pos-errors';
import { call, cashierSession, createLocation, seedMenu, service, type Fixture } from './fixture';

let f: Fixture;
let menu: Awaited<ReturnType<typeof seedMenu>>;
let sessionId: string;
let dataSource: SupabaseDataSource;

beforeAll(async () => {
  f = await createLocation();
  menu = await seedMenu(f.locationId);
  sessionId = await cashierSession(f);
  dataSource = new SupabaseDataSource(f.station);
  // Payments need an open cash session (submit_takeaway, close_tab).
  await dataSource.openCashSession(sessionId, newId(), 0);
});

function oneLine(overrides: Partial<{ unitPrice: number; withModifier: boolean }> = {}) {
  return {
    id: newId(),
    productId: menu.productId,
    productName: menu.productName,
    unitPrice: overrides.unitPrice ?? menu.productPrice,
    quantity: 1,
    modifiers: overrides.withModifier
      ? [{ id: newId(), modifierId: menu.modifierId, modifierName: menu.modifierName, priceDelta: menu.modifierPrice }]
      : [],
  };
}

describe('SupabaseDataSource menu', () => {
  it('lists active categories with their products and linked modifiers', async () => {
    const categories = await dataSource.listMenu();
    const category = categories.find((c) => c.id === menu.categoryId);
    expect(category?.name).toBe('Hamburguesas');
    const product = category?.products.find((p) => p.id === menu.productId);
    expect(product).toMatchObject({ name: menu.productName, price: menu.productPrice });
    expect(product?.modifiers).toEqual([{ id: menu.modifierId, name: menu.modifierName, priceDelta: menu.modifierPrice }]);
  });
});

describe('SupabaseDataSource takeaway', () => {
  it('submits a takeaway order with an exact cash payment and enqueues kitchen + receipt jobs', async () => {
    const orderId = newId();
    const roundId = newId();
    const line = oneLine({ withModifier: true });
    const total = menu.productPrice + menu.modifierPrice;

    const result = await dataSource.submitTakeaway(sessionId, {
      orderId,
      roundId,
      lines: [line],
      payments: [{ id: newId(), method: 'cash', amount: total }],
    });

    expect(result).toMatchObject({ orderId, state: 'closed', total });

    const jobs = await dataSource.listPrintJobs([orderId]);
    expect(jobs.map((j) => j.kind).sort()).toEqual(['kitchen_round', 'receipt']);
  });

  it('retrying the same order id after a dropped response returns the existing order, not a duplicate', async () => {
    const orderId = newId();
    const roundId = newId();
    const line = oneLine();
    const input = { orderId, roundId, lines: [line], payments: [{ id: newId(), method: 'cash' as const, amount: menu.productPrice }] };

    const first = await dataSource.submitTakeaway(sessionId, input);
    const retry = await dataSource.submitTakeaway(sessionId, input);
    expect(retry).toEqual(first);

    const jobs = await dataSource.listPrintJobs([orderId]);
    expect(jobs.map((j) => j.kind).sort()).toEqual(['kitchen_round', 'receipt']);
  });

  it('maps a payment mismatch to a clear Spanish message', async () => {
    const orderId = newId();
    const line = oneLine();

    await expect(
      dataSource.submitTakeaway(sessionId, {
        orderId,
        roundId: newId(),
        lines: [line],
        payments: [{ id: newId(), method: 'cash', amount: 1000 }],
      }),
    ).rejects.toMatchObject({ code: 'payment_mismatch', message: expect.stringContaining('no suman') });
  });

  it('maps a stale menu price to menu_changed with the current price in the detail', async () => {
    const orderId = newId();
    const staleLine = oneLine({ unitPrice: menu.productPrice + 1 });

    let caught: unknown;
    try {
      await dataSource.submitTakeaway(sessionId, {
        orderId,
        roundId: newId(),
        lines: [staleLine],
        payments: [{ id: newId(), method: 'cash', amount: menu.productPrice + 1 }],
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(PosError);
    const error = caught as PosError;
    expect(error.code).toBe('menu_changed');
    expect(error.menuChanged?.products[0]).toMatchObject({ productId: menu.productId, price: menu.productPrice });
  });
});

describe('SupabaseDataSource dine-in tabs', () => {
  it('opens a tab, adds a round, voids a line, and excludes the void from the total', async () => {
    const orderId = newId();
    const tableNumber = Math.floor(Math.random() * 100000) + 1;

    const opened = await dataSource.openTab(sessionId, {
      orderId,
      roundId: newId(),
      tableNumber,
      lines: [oneLine()],
    });
    expect(opened).toMatchObject({ orderId, state: 'open', total: menu.productPrice });

    const secondLine = oneLine({ withModifier: true });
    const added = await dataSource.addRound(sessionId, { orderId, roundId: newId(), lines: [secondLine] });
    expect(added.roundNo).toBe(2);

    const tabsBeforeVoid = await dataSource.listOpenTabs();
    const tabBeforeVoid = tabsBeforeVoid.find((t) => t.orderId === orderId);
    expect(tabBeforeVoid?.total).toBe(menu.productPrice + menu.productPrice + menu.modifierPrice);
    expect(tabBeforeVoid?.rounds).toHaveLength(2);

    await dataSource.voidLine(sessionId, { voidId: newId(), lineId: secondLine.id, reason: 'Cliente canceló' });

    const tabsAfterVoid = await dataSource.listOpenTabs();
    const tabAfterVoid = tabsAfterVoid.find((t) => t.orderId === orderId);
    expect(tabAfterVoid?.total).toBe(menu.productPrice);
    expect(tabAfterVoid?.lines.find((l) => l.id === secondLine.id)?.voided).toBe(true);

    const jobs = await dataSource.listPrintJobs([orderId]);
    expect(jobs.map((j) => j.kind).sort()).toEqual(['kitchen_round', 'kitchen_round', 'line_void']);
  });

  it('rejects voiding without a reason', async () => {
    const orderId = newId();
    const line = oneLine();
    await dataSource.openTab(sessionId, { orderId, roundId: newId(), tableNumber: Math.floor(Math.random() * 100000) + 1, lines: [line] });

    await expect(dataSource.voidLine(sessionId, { voidId: newId(), lineId: line.id, reason: '' })).rejects.toThrow();
  });

  // closeTab is part of the port (S10: "every operation the cashier UI uses"), but step 6 does
  // not build its UI (step 7 does, reusing the payment screen as-is); covered here so the
  // implementation itself is not shipped untested.
  it('closes a tab with an exact payment', async () => {
    const orderId = newId();
    await dataSource.openTab(sessionId, {
      orderId,
      roundId: newId(),
      tableNumber: Math.floor(Math.random() * 100000) + 1,
      lines: [oneLine()],
    });

    const closed = await dataSource.closeTab(sessionId, {
      orderId,
      payments: [{ id: newId(), method: 'cash', amount: menu.productPrice }],
    });
    expect(closed).toMatchObject({ orderId, state: 'closed', total: menu.productPrice });

    const jobs = await dataSource.listPrintJobs([orderId]);
    expect(jobs.map((j) => j.kind).sort()).toEqual(['kitchen_round', 'receipt']);
  });
});

describe('SupabaseDataSource kitchen queue', () => {
  it('lists rounds not yet delivered and removes them once marked delivered', async () => {
    const orderId = newId();
    const roundId = newId();
    await dataSource.openTab(sessionId, {
      orderId,
      roundId,
      tableNumber: Math.floor(Math.random() * 100000) + 1,
      lines: [oneLine()],
    });

    const queueBefore = await dataSource.listKitchenQueue();
    expect(queueBefore.some((r) => r.roundId === roundId)).toBe(true);

    await dataSource.markRoundDelivered(sessionId, roundId);

    const queueAfter = await dataSource.listKitchenQueue();
    expect(queueAfter.some((r) => r.roundId === roundId)).toBe(false);
  });
});

describe('SupabaseDataSource printing', () => {
  it('creates a reprint job linked to the original', async () => {
    const orderId = newId();
    const total = menu.productPrice;
    await dataSource.submitTakeaway(sessionId, {
      orderId,
      roundId: newId(),
      lines: [oneLine()],
      payments: [{ id: newId(), method: 'cash', amount: total }],
    });

    const jobs = await dataSource.listPrintJobs([orderId]);
    const receipt = jobs.find((j) => j.kind === 'receipt');
    if (!receipt) throw new Error('expected a receipt job');

    const reprintId = newId();
    await dataSource.requestReprint(sessionId, reprintId, receipt.id);

    const jobsAfter = await dataSource.listPrintJobs([orderId]);
    const reprintJob = jobsAfter.find((j) => j.id === reprintId);
    expect(reprintJob).toMatchObject({ reprint: true, reprintOf: receipt.id, kind: 'receipt' });
  });
});

describe('SupabaseDataSource cash session gate', () => {
  it('reports no open cash session for a fresh location, then true once one opens', async () => {
    const location = await createLocation();
    const source = new SupabaseDataSource(location.station);
    expect(await source.hasOpenCashSession()).toBe(false);

    const session = await cashierSession(location);
    await source.openCashSession(session, newId(), 50000);
    expect(await source.hasOpenCashSession()).toBe(true);
  });

  it('maps no_open_cash_session to "Abre la caja para cobrar."', async () => {
    const location = await createLocation();
    const localMenu = await seedMenu(location.locationId);
    const session = await cashierSession(location);
    const source = new SupabaseDataSource(location.station);

    await expect(
      source.submitTakeaway(session, {
        orderId: newId(),
        roundId: newId(),
        lines: [
          {
            id: newId(),
            productId: localMenu.productId,
            productName: localMenu.productName,
            unitPrice: localMenu.productPrice,
            quantity: 1,
            modifiers: [],
          },
        ],
        payments: [{ id: newId(), method: 'cash', amount: localMenu.productPrice }],
      }),
    ).rejects.toMatchObject({ code: 'no_open_cash_session', message: 'Abre la caja para cobrar.' });
  });
});

// Sanity check that call()/service from the shared fixture still work for a direct RPC check.
describe('fixture plumbing', () => {
  it('can read the seeded location back with the service client', async () => {
    const { data } = await service.from('locations').select('id').eq('id', f.locationId).maybeSingle();
    expect(data?.id).toBe(f.locationId);
  });

  it('call() still proxies RPC errors', async () => {
    await expect(call(f.station, 'verify_pin', { p_cashier_id: f.cashierId, p_pin: 'nope' })).resolves.toBeNull();
  });
});
