import { describe, expect, it } from 'vitest';
import { assertCop, formatCop } from './money.ts';
import { DomainError } from './errors.ts';

describe('money', () => {
  it('formats COP for es-CO without decimals', () => {
    expect(formatCop(12500)).toBe('$ 12.500');
    expect(formatCop(1234567)).toBe('$ 1.234.567');
    expect(formatCop(0)).toBe('$ 0');
  });

  it('accepts safe integers only', () => {
    expect(assertCop(1500)).toBe(1500);
    expect(() => assertCop(10.5)).toThrow(DomainError);
    expect(() => assertCop(Number.NaN)).toThrow(DomainError);
    expect(() => assertCop(Number.MAX_SAFE_INTEGER + 1)).toThrow(DomainError);
  });
});
