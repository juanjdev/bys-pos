import { describe, expect, it } from 'vitest';
import { computeCashClose } from './cash-close.ts';
import type { PaymentEntry } from './payments.ts';

const payments: PaymentEntry[] = [
  { id: 'p1', method: 'cash', amount: 20000 },
  { id: 'p2', method: 'nequi', amount: 10000 },
  { id: 'p3', method: 'card', amount: 25000 },
  { id: 'p4', method: 'daviplata', amount: 8000 },
  { id: 'p5', method: 'cash', amount: 12000 },
];

describe('cash close', () => {
  it('computes expected cash with no movements or refunds', () => {
    const close = computeCashClose({
      openingAmount: 100000,
      payments,
      refunds: [],
      movements: [],
      countedAmount: 132000,
    });

    expect(close.expectedCash).toBe(132000);
    expect(close.difference).toBe(0);
  });

  it('includes cash in and cash out movements', () => {
    const close = computeCashClose({
      openingAmount: 100000,
      payments,
      refunds: [],
      movements: [
        { direction: 'in', amount: 50000 },
        { direction: 'out', amount: 30000 },
        { direction: 'out', amount: 7000 },
      ],
      countedAmount: 140000,
    });

    expect(close.cashIn).toBe(50000);
    expect(close.cashOut).toBe(37000);
    expect(close.expectedCash).toBe(145000);
    expect(close.difference).toBe(-5000);
  });

  it('counts only the cash portion of mixed payments and reports every method', () => {
    const close = computeCashClose({ openingAmount: 0, payments, refunds: [], movements: [], countedAmount: 32000 });

    expect(close.salesByMethod).toEqual({ cash: 32000, card: 25000, nequi: 10000, daviplata: 8000 });
    expect(close.totalSales).toBe(75000);
    expect(close.expectedCash).toBe(32000);
  });

  it('lowers expected cash by cash refunds only, and reports refunds per method', () => {
    const close = computeCashClose({
      openingAmount: 100000,
      payments,
      refunds: [
        { method: 'cash', amount: 12000 },
        { method: 'nequi', amount: 10000 },
      ],
      movements: [],
      countedAmount: 120000,
    });

    expect(close.refundsByMethod).toEqual({ cash: 12000, card: 0, nequi: 10000, daviplata: 0 });
    expect(close.totalRefunds).toBe(22000);
    expect(close.netByMethod).toEqual({ cash: 20000, card: 25000, nequi: 0, daviplata: 8000 });
    expect(close.expectedCash).toBe(120000);
    expect(close.difference).toBe(0);
  });

  it('rejects zero or negative movements and refunds', () => {
    const base = { openingAmount: 0, payments: [], countedAmount: 0 };

    expect(() => computeCashClose({ ...base, refunds: [], movements: [{ direction: 'in', amount: 0 }] })).toThrow(
      expect.objectContaining({ code: 'invalid_movement' }),
    );
    expect(() =>
      computeCashClose({ ...base, refunds: [], movements: [{ direction: 'out', amount: -1000 }] }),
    ).toThrow(expect.objectContaining({ code: 'invalid_movement' }));
    expect(() => computeCashClose({ ...base, refunds: [{ method: 'cash', amount: 0 }], movements: [] })).toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
  });

  it('rejects negative opening or counted amounts', () => {
    const base = { payments: [], refunds: [], movements: [] };

    expect(() => computeCashClose({ ...base, openingAmount: -1, countedAmount: 0 })).toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
    expect(() => computeCashClose({ ...base, openingAmount: 0, countedAmount: -1 })).toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
  });
});
