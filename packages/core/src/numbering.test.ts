import { describe, expect, it } from 'vitest';
import { businessDate, formatOrderNumber, orderNumberKey } from './numbering.ts';

describe('order numbering', () => {
  it('formats cloud and offline numbers', () => {
    expect(formatOrderNumber('', 42)).toBe('42');
    expect(formatOrderNumber('L', 42)).toBe('L42');
  });

  it('never lets an offline number collide with a cloud number', () => {
    const cloud = new Set<string>();
    const offline = new Set<string>();
    for (let seq = 1; seq <= 2000; seq++) {
      cloud.add(formatOrderNumber('', seq));
      offline.add(formatOrderNumber('L', seq));
    }
    expect([...offline].filter((n) => cloud.has(n))).toEqual([]);

    const key = { locationId: 'loc', businessDate: '2026-12-21', seq: 7 };
    expect(orderNumberKey({ ...key, series: '' })).not.toBe(orderNumberKey({ ...key, series: 'L' }));
  });

  it('rejects non-positive sequence numbers', () => {
    expect(() => formatOrderNumber('', 0)).toThrow(expect.objectContaining({ code: 'invalid_seq' }));
    expect(() => formatOrderNumber('L', 1.5)).toThrow(expect.objectContaining({ code: 'invalid_seq' }));
  });

  it('uses the Bogota calendar date as the business date', () => {
    expect(businessDate(new Date('2026-12-22T03:30:00Z'))).toBe('2026-12-21');
    expect(businessDate(new Date('2026-12-22T05:00:00Z'))).toBe('2026-12-22');
  });
});
