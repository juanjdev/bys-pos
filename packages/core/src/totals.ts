import { DomainError } from './errors.ts';
import { assertNonNegativeCop, type Cop } from './money.ts';

export interface PricedModifier {
  priceDelta: Cop;
}

export interface PricedLine {
  id: string;
  quantity: number;
  unitPrice: Cop;
  modifiers: readonly PricedModifier[];
}

export function lineTotal(line: PricedLine): Cop {
  if (!Number.isSafeInteger(line.quantity) || line.quantity < 1) {
    throw new DomainError('invalid_quantity', `Quantity must be a positive whole number, got ${line.quantity}`);
  }
  const unit = line.modifiers.reduce(
    (sum, modifier) => sum + assertNonNegativeCop(modifier.priceDelta),
    assertNonNegativeCop(line.unitPrice),
  );
  return unit * line.quantity;
}

export function orderTotal(lines: readonly PricedLine[], voidedLineIds: ReadonlySet<string> = new Set()): Cop {
  return lines
    .filter((line) => !voidedLineIds.has(line.id))
    .reduce((sum, line) => sum + lineTotal(line), 0);
}
