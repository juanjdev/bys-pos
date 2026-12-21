import type { MethodAmount } from './cash-close.ts';
import type { Cop } from './money.ts';

export interface VoidRecord {
  orderNumber: string;
  user: string;
  reason: string;
  refunds: readonly MethodAmount[];
}

export interface VoidSummary {
  count: number;
  amount: Cop;
  byUser: { user: string; count: number; amount: Cop }[];
  items: (VoidRecord & { amount: Cop })[];
}

export function summarizeVoids(voids: readonly VoidRecord[]): VoidSummary {
  const items = voids.map((record) => ({
    ...record,
    amount: record.refunds.reduce((sum, refund) => sum + refund.amount, 0),
  }));

  const byUser = new Map<string, { user: string; count: number; amount: Cop }>();
  for (const item of items) {
    const entry = byUser.get(item.user) ?? { user: item.user, count: 0, amount: 0 };
    entry.count += 1;
    entry.amount += item.amount;
    byUser.set(item.user, entry);
  }

  return {
    count: items.length,
    amount: items.reduce((sum, item) => sum + item.amount, 0),
    byUser: [...byUser.values()],
    items,
  };
}
