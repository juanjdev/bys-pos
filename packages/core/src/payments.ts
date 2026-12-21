import { DomainError } from './errors.ts';
import { assertCop, formatCop, type Cop } from './money.ts';

export const paymentMethods = ['cash', 'card', 'nequi', 'daviplata'] as const;
export type PaymentMethod = (typeof paymentMethods)[number];

export interface PaymentEntry {
  id: string;
  method: PaymentMethod;
  amount: Cop;
}

export function activePayments(
  payments: readonly PaymentEntry[],
  voidedPaymentIds: ReadonlySet<string> = new Set(),
): PaymentEntry[] {
  return payments.filter((payment) => !voidedPaymentIds.has(payment.id));
}

function sumPayments(payments: readonly PaymentEntry[]): Cop {
  return payments.reduce((sum, payment) => {
    if (assertCop(payment.amount) <= 0) {
      throw new DomainError('invalid_amount', `Payment amounts must be positive, got ${payment.amount}`);
    }
    return sum + payment.amount;
  }, 0);
}

export function paymentBalance(
  total: Cop,
  payments: readonly PaymentEntry[],
  voidedPaymentIds?: ReadonlySet<string>,
): Cop {
  return total - sumPayments(activePayments(payments, voidedPaymentIds));
}

export function assertPaymentsMatchTotal(
  total: Cop,
  payments: readonly PaymentEntry[],
  voidedPaymentIds?: ReadonlySet<string>,
): void {
  const balance = paymentBalance(total, payments, voidedPaymentIds);
  if (balance !== 0) {
    const detail = balance > 0 ? `${formatCop(balance)} missing` : `${formatCop(-balance)} over`;
    throw new DomainError('payment_mismatch', `Payments must add up to ${formatCop(total)} (${detail})`);
  }
}

export function cashPortion(payments: readonly PaymentEntry[], voidedPaymentIds?: ReadonlySet<string>): Cop {
  return sumPayments(activePayments(payments, voidedPaymentIds).filter((payment) => payment.method === 'cash'));
}

export function cashChange(cashAmount: Cop, tendered: Cop): Cop {
  if (assertCop(tendered) < assertCop(cashAmount)) {
    throw new DomainError('insufficient_cash', `Tendered ${formatCop(tendered)} is less than ${formatCop(cashAmount)}`);
  }
  return tendered - cashAmount;
}
