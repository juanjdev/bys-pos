import { DomainError } from './errors.ts';
import { assertNonNegativeCop, type Cop } from './money.ts';
import { paymentMethods, type PaymentMethod } from './payments.ts';

export const cashMovementDirections = ['in', 'out'] as const;
export type CashMovementDirection = (typeof cashMovementDirections)[number];

export interface CashMovement {
  direction: CashMovementDirection;
  amount: Cop;
}

export interface MethodAmount {
  method: PaymentMethod;
  amount: Cop;
}

export interface CashCloseInput {
  openingAmount: Cop;
  payments: readonly MethodAmount[];
  refunds: readonly MethodAmount[];
  movements: readonly CashMovement[];
  countedAmount: Cop;
}

export type AmountsByMethod = Record<PaymentMethod, Cop>;

export interface CashCloseSummary {
  openingAmount: Cop;
  salesByMethod: AmountsByMethod;
  refundsByMethod: AmountsByMethod;
  netByMethod: AmountsByMethod;
  totalSales: Cop;
  totalRefunds: Cop;
  cashIn: Cop;
  cashOut: Cop;
  expectedCash: Cop;
  countedAmount: Cop;
  difference: Cop;
}

export function assertCashMovement(movement: CashMovement): void {
  if (!(cashMovementDirections as readonly string[]).includes(movement.direction)) {
    throw new DomainError('invalid_movement', `Unknown movement direction: ${movement.direction}`);
  }
  if (!Number.isSafeInteger(movement.amount) || movement.amount <= 0) {
    throw new DomainError('invalid_movement', `Movement amounts must be positive, got ${movement.amount}`);
  }
}

function emptyByMethod(): AmountsByMethod {
  return Object.fromEntries(paymentMethods.map((method) => [method, 0])) as AmountsByMethod;
}

function totalsByMethod(entries: readonly MethodAmount[]): AmountsByMethod {
  const totals = emptyByMethod();
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.amount) || entry.amount <= 0) {
      throw new DomainError('invalid_amount', `Amounts must be positive, got ${entry.amount}`);
    }
    totals[entry.method] += entry.amount;
  }
  return totals;
}

function sumByMethod(totals: AmountsByMethod): Cop {
  return paymentMethods.reduce((sum, method) => sum + totals[method], 0);
}

export function computeCashClose(input: CashCloseInput): CashCloseSummary {
  const openingAmount = assertNonNegativeCop(input.openingAmount);
  const countedAmount = assertNonNegativeCop(input.countedAmount);
  const salesByMethod = totalsByMethod(input.payments);
  const refundsByMethod = totalsByMethod(input.refunds);

  const netByMethod = emptyByMethod();
  for (const method of paymentMethods) netByMethod[method] = salesByMethod[method] - refundsByMethod[method];

  let cashIn = 0;
  let cashOut = 0;
  for (const movement of input.movements) {
    assertCashMovement(movement);
    if (movement.direction === 'in') cashIn += movement.amount;
    else cashOut += movement.amount;
  }

  const expectedCash = openingAmount + netByMethod.cash + cashIn - cashOut;

  return {
    openingAmount,
    salesByMethod,
    refundsByMethod,
    netByMethod,
    totalSales: sumByMethod(salesByMethod),
    totalRefunds: sumByMethod(refundsByMethod),
    cashIn,
    cashOut,
    expectedCash,
    countedAmount,
    difference: countedAmount - expectedCash,
  };
}
