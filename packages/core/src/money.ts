import { DomainError } from './errors.ts';

export type Cop = number;

const copFormat = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function assertCop(value: number): Cop {
  if (!Number.isSafeInteger(value)) {
    throw new DomainError('invalid_amount', `Amount must be a whole number of pesos, got ${value}`);
  }
  return value;
}

export function assertNonNegativeCop(value: number): Cop {
  if (assertCop(value) < 0) {
    throw new DomainError('invalid_amount', `Amount cannot be negative, got ${value}`);
  }
  return value;
}

export function formatCop(amount: Cop): string {
  return copFormat.format(amount);
}
