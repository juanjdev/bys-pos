import { describe, expect, it } from 'vitest';
import { newId } from './ids.ts';
import {
  closeTabInput,
  menuChangedDetail,
  openTabInput,
  printJobPayload,
  submitTakeawayInput,
  voidLineInput,
} from './contracts.ts';

const line = (unitPrice = 15000) => ({
  id: newId(),
  productId: newId(),
  productName: 'Hamburguesa sencilla',
  unitPrice,
  quantity: 1,
  modifiers: [{ id: newId(), modifierId: newId(), modifierName: 'Sin cebolla', priceDelta: 0 }],
});

describe('contracts', () => {
  it('accepts a takeaway paid with an exact mix of methods', () => {
    const result = submitTakeawayInput.safeParse({
      orderId: newId(),
      roundId: newId(),
      lines: [line(15000), line(5000)],
      payments: [
        { id: newId(), method: 'cash', amount: 10000 },
        { id: newId(), method: 'nequi', amount: 10000 },
      ],
    });

    expect(result.success).toBe(true);
  });

  it('rejects a takeaway whose payments do not match the total', () => {
    const result = submitTakeawayInput.safeParse({
      orderId: newId(),
      roundId: newId(),
      lines: [line(15000)],
      payments: [{ id: newId(), method: 'cash', amount: 10000 }],
    });

    expect(result.success).toBe(false);
  });

  it('rejects a table number on a takeaway', () => {
    const result = submitTakeawayInput.safeParse({
      orderId: newId(),
      roundId: newId(),
      tableNumber: 3,
      lines: [line(15000)],
      payments: [{ id: newId(), method: 'cash', amount: 15000 }],
    });

    expect(result.success).toBe(false);
  });

  it('requires a table number to open a tab', () => {
    const base = { orderId: newId(), roundId: newId(), lines: [line()] };

    expect(openTabInput.safeParse({ ...base, tableNumber: 5 }).success).toBe(true);
    expect(openTabInput.safeParse(base).success).toBe(false);
  });

  it('requires client-generated UUIDv7 ids', () => {
    const result = voidLineInput.safeParse({
      voidId: '3f1c2b9e-8d4a-4f6b-9a2e-1c5d7e8f9a0b',
      lineId: newId(),
      reason: 'Pedido equivocado',
    });

    expect(result.success).toBe(false);
  });

  it('requires a reason to void a line', () => {
    expect(voidLineInput.safeParse({ voidId: newId(), lineId: newId(), reason: '  ' }).success).toBe(false);
  });

  it('allows closing a tab with an empty payment list when everything was voided', () => {
    expect(closeTabInput.safeParse({ orderId: newId(), payments: [] }).success).toBe(true);
  });

  it('validates print job payloads by kind', () => {
    const kitchen = {
      kind: 'kitchen_round',
      orderNumber: '42',
      orderType: 'dine_in',
      tableNumber: 5,
      roundNo: 2,
      createdAt: '2026-12-21T18:30:00Z',
      lines: [{ quantity: 2, productName: 'Perro caliente', modifiers: ['Sin cebolla'] }],
    };

    const orderVoid = {
      kind: 'order_void',
      orderNumber: '42',
      orderType: 'dine_in',
      tableNumber: 5,
      reason: 'Cliente se fue',
      createdAt: '2026-12-21T19:00:00Z',
      rounds: [{ roundNo: 2, lines: [{ quantity: 1, productName: 'Salchipapa', modifiers: [] }] }],
    };

    expect(printJobPayload.safeParse(kitchen).success).toBe(true);
    expect(printJobPayload.safeParse(orderVoid).success).toBe(true);
    expect(printJobPayload.safeParse({ ...orderVoid, rounds: [] }).success).toBe(false);
    expect(printJobPayload.safeParse({ kind: 'drawer_kick', createdAt: '2026-12-21T19:00:00Z' }).success).toBe(true);
    expect(printJobPayload.safeParse({ ...kitchen, kind: 'kds_update' }).success).toBe(false);
    expect(printJobPayload.safeParse({ ...kitchen, lines: [] }).success).toBe(false);
  });
});

describe('menu changed detail', () => {
  it('describes the current price and availability of each affected item', () => {
    const detail = {
      products: [{ productId: newId(), name: 'Gaseosa', price: 5000, available: true }],
      modifiers: [{ productId: newId(), modifierId: newId(), name: 'Queso extra', priceDelta: 3500, available: false }],
    };

    expect(menuChangedDetail.safeParse(detail).success).toBe(true);
    expect(menuChangedDetail.safeParse({ products: [{ productId: newId(), name: 'Gaseosa', price: -1, available: true }], modifiers: [] }).success).toBe(false);
  });
});
