import { describe, expect, it } from 'vitest';
import { assertOrderTarget, assertTabOpen, nextOrderState } from './orders.ts';

describe('order target', () => {
  it('requires a table number for dine-in', () => {
    expect(() => assertOrderTarget('dine_in', 4)).not.toThrow();
    expect(() => assertOrderTarget('dine_in', null)).toThrow(
      expect.objectContaining({ code: 'table_required' }),
    );
    expect(() => assertOrderTarget('dine_in', 0)).toThrow(
      expect.objectContaining({ code: 'table_required' }),
    );
    expect(() => assertOrderTarget('dine_in', 2.5)).toThrow(
      expect.objectContaining({ code: 'table_required' }),
    );
  });

  it('rejects a table number for takeaway', () => {
    expect(() => assertOrderTarget('takeaway', null)).not.toThrow();
    expect(() => assertOrderTarget('takeaway', 3)).toThrow(
      expect.objectContaining({ code: 'table_not_allowed' }),
    );
  });
});

describe('tab state', () => {
  it('moves from open to closed or voided, and from closed to voided', () => {
    expect(nextOrderState('open', 'closed')).toBe('closed');
    expect(nextOrderState('open', 'voided')).toBe('voided');
    expect(nextOrderState('closed', 'voided')).toBe('voided');
  });

  it('never reopens or un-voids an order', () => {
    expect(() => nextOrderState('closed', 'open')).toThrow(
      expect.objectContaining({ code: 'invalid_transition' }),
    );
    expect(() => nextOrderState('voided', 'closed')).toThrow(
      expect.objectContaining({ code: 'invalid_transition' }),
    );
    expect(() => nextOrderState('voided', 'voided')).toThrow(
      expect.objectContaining({ code: 'invalid_transition' }),
    );
  });

  it('rejects adding rounds or voiding lines on a tab that is not open', () => {
    expect(() => assertTabOpen('open')).not.toThrow();
    expect(() => assertTabOpen('closed')).toThrow(expect.objectContaining({ code: 'tab_not_open' }));
    expect(() => assertTabOpen('voided')).toThrow(expect.objectContaining({ code: 'tab_not_open' }));
  });
});
