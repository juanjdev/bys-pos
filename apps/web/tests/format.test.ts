import { describe, expect, it } from 'vitest';
import { formatCop, formatCopSigned, formatDateCo, formatTimeCo } from '@/lib/format';

// Intl's es-CO currency format puts a non-breaking space (U+00A0) after "$",
// same as packages/core/src/money.test.ts, so money never wraps across lines.
const NBSP = '\u00A0';
const MINUS_SIGN = '\u2212'; // real minus sign, not a hyphen

describe('formatCop', () => {
  it('formats a positive amount as "$ 55.000"', () => {
    expect(formatCop(55_000)).toBe(`$${NBSP}55.000`);
  });

  it('formats zero as "$ 0"', () => {
    expect(formatCop(0)).toBe(`$${NBSP}0`);
  });
});

describe('formatCopSigned', () => {
  it('formats a positive amount the same as formatCop', () => {
    expect(formatCopSigned(55_000)).toBe(`$${NBSP}55.000`);
  });

  it('formats zero without a sign', () => {
    expect(formatCopSigned(0)).toBe(`$${NBSP}0`);
  });

  it('formats a negative amount with a real minus sign and a space, not a hyphen', () => {
    expect(formatCopSigned(-2_000)).toBe(`${MINUS_SIGN} $${NBSP}2.000`);
  });
});

describe('formatTimeCo', () => {
  it('formats as "11:42 a. m." in America/Bogota regardless of the local time zone', () => {
    // 16:42 UTC is 11:42 in America/Bogota (UTC-5, no DST).
    expect(formatTimeCo(new Date('2026-12-22T16:42:00Z'))).toBe('11:42 a. m.');
  });

  it('formats afternoon times with "p. m."', () => {
    expect(formatTimeCo(new Date('2026-12-22T22:05:00Z'))).toBe('5:05 p. m.');
  });

  // Intl can separate the time from "a. m."/"p. m." with a regular space, a
  // non-breaking space or a narrow no-break space depending on the runtime's
  // ICU data; formatTimeCo normalizes all of them to a regular space, so this
  // holds regardless of which one the current ICU build would have produced.
  it('never contains a non-breaking or narrow no-break space', () => {
    const formatted = formatTimeCo(new Date('2026-12-22T16:42:00Z'));
    expect(formatted).not.toMatch(/[\u00a0\u202f]/);
  });
});

describe('formatDateCo', () => {
  it('formats as "Martes 22 de diciembre": capitalized weekday, no year, no comma', () => {
    expect(formatDateCo(new Date('2026-12-22T16:42:00Z'))).toBe('Martes 22 de diciembre');
  });
});
