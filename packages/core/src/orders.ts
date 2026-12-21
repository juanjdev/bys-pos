import { DomainError } from './errors.ts';

export const orderTypes = ['takeaway', 'dine_in'] as const;
export type OrderType = (typeof orderTypes)[number];

export const orderStates = ['open', 'closed', 'voided'] as const;
export type OrderState = (typeof orderStates)[number];

const orderTransitions: Record<OrderState, readonly OrderState[]> = {
  open: ['closed', 'voided'],
  closed: ['voided'],
  voided: [],
};

export function nextOrderState(from: OrderState, to: OrderState): OrderState {
  if (!orderTransitions[from].includes(to)) {
    throw new DomainError('invalid_transition', `Order cannot go from ${from} to ${to}`);
  }
  return to;
}

export function assertOrderTarget(type: OrderType, tableNumber: number | null): void {
  if (type === 'dine_in') {
    if (tableNumber === null || !Number.isSafeInteger(tableNumber) || tableNumber < 1) {
      throw new DomainError('table_required', 'Dine-in orders need a table number');
    }
    return;
  }
  if (tableNumber !== null) {
    throw new DomainError('table_not_allowed', 'Takeaway orders cannot have a table number');
  }
}

export function assertTabOpen(state: OrderState): void {
  if (state !== 'open') {
    throw new DomainError('tab_not_open', `The tab is ${state}`);
  }
}
