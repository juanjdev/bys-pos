import { describe, expect, it } from 'vitest';
import { isQuickCashOptionSelected } from '@/components/pos/quick-cash-selection';

describe('isQuickCashOptionSelected', () => {
  it('selects nothing when selectedAmountCop is undefined', () => {
    expect(isQuickCashOptionSelected(40_000, undefined)).toBe(false);
    expect(isQuickCashOptionSelected(null, undefined)).toBe(false);
  });

  it('selects "Exacto" (null) only when selectedAmountCop is null, not undefined', () => {
    expect(isQuickCashOptionSelected(null, null)).toBe(true);
    expect(isQuickCashOptionSelected(null, undefined)).toBe(false);
  });

  it('selects the matching amount', () => {
    expect(isQuickCashOptionSelected(50_000, 50_000)).toBe(true);
    expect(isQuickCashOptionSelected(50_000, 40_000)).toBe(false);
  });
});
