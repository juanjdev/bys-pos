import { describe, expect, it } from 'vitest';
import { lineTotal, orderTotal, type PricedLine } from './totals.ts';

const burger: PricedLine = {
  id: 'l1',
  quantity: 2,
  unitPrice: 15000,
  modifiers: [{ priceDelta: 3000 }, { priceDelta: 0 }],
};

describe('totals', () => {
  it('computes a line from its snapshot price and modifiers', () => {
    expect(lineTotal(burger)).toBe(36000);
  });

  it('sums a tab across rounds and excludes voided lines', () => {
    const round1: PricedLine[] = [burger, { id: 'l2', quantity: 1, unitPrice: 5000, modifiers: [] }];
    const round2: PricedLine[] = [{ id: 'l3', quantity: 3, unitPrice: 4000, modifiers: [] }];

    expect(orderTotal([...round1, ...round2])).toBe(53000);
    expect(orderTotal([...round1, ...round2], new Set(['l2']))).toBe(48000);
  });

  it('rejects invalid quantities and prices', () => {
    expect(() => lineTotal({ ...burger, quantity: 0 })).toThrow(
      expect.objectContaining({ code: 'invalid_quantity' }),
    );
    expect(() => lineTotal({ ...burger, quantity: 1.5 })).toThrow(
      expect.objectContaining({ code: 'invalid_quantity' }),
    );
    expect(() => lineTotal({ ...burger, unitPrice: -1 })).toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
    expect(() => lineTotal({ ...burger, modifiers: [{ priceDelta: -500 }] })).toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
  });
});
