import { describe, expect, it } from 'vitest';
import { summarizeVoids } from './voids.ts';

describe('void summary', () => {
  it('counts voids and refunded amounts, by user, keeping the reasons', () => {
    const summary = summarizeVoids([
      { orderNumber: '12', user: 'Marta', reason: 'Pedido equivocado', refunds: [{ method: 'cash', amount: 15000 }] },
      {
        orderNumber: '15',
        user: 'Marta',
        reason: 'Cliente se fue',
        refunds: [
          { method: 'cash', amount: 5000 },
          { method: 'nequi', amount: 10000 },
        ],
      },
      { orderNumber: '18', user: 'Admin', reason: 'Mesa duplicada', refunds: [] },
    ]);

    expect(summary.count).toBe(3);
    expect(summary.amount).toBe(30000);
    expect(summary.byUser).toEqual([
      { user: 'Marta', count: 2, amount: 30000 },
      { user: 'Admin', count: 1, amount: 0 },
    ]);
    expect(summary.items.map((item) => item.reason)).toEqual(['Pedido equivocado', 'Cliente se fue', 'Mesa duplicada']);
  });

  it('is empty when nothing was voided', () => {
    expect(summarizeVoids([])).toEqual({ count: 0, amount: 0, byUser: [], items: [] });
  });
});
