import { describe, expect, it } from 'vitest';
import { assertPaymentsMatchTotal, cashChange, cashPortion, paymentBalance, type PaymentEntry } from './payments.ts';

const cash = (id: string, amount: number): PaymentEntry => ({ id, method: 'cash', amount });
const nequi = (id: string, amount: number): PaymentEntry => ({ id, method: 'nequi', amount });

describe('payments', () => {
  it('accepts an exact mix of cash and Nequi', () => {
    expect(() => assertPaymentsMatchTotal(30000, [cash('p1', 20000), nequi('p2', 10000)])).not.toThrow();
  });

  it('rejects payments that add up to less or more than the total', () => {
    expect(() => assertPaymentsMatchTotal(30000, [cash('p1', 20000)])).toThrow(
      expect.objectContaining({ code: 'payment_mismatch' }),
    );
    expect(() => assertPaymentsMatchTotal(30000, [cash('p1', 20000), nequi('p2', 15000)])).toThrow(
      expect.objectContaining({ code: 'payment_mismatch' }),
    );
  });

  it('ignores voided payments when matching the total', () => {
    const payments = [cash('p1', 30000), nequi('p2', 30000)];
    expect(() => assertPaymentsMatchTotal(30000, payments, new Set(['p1']))).not.toThrow();
  });

  it('rejects zero or negative payment amounts', () => {
    expect(() => assertPaymentsMatchTotal(0, [cash('p1', 0)])).toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
    expect(() => assertPaymentsMatchTotal(10000, [cash('p1', 15000), nequi('p2', -5000)])).toThrow(
      expect.objectContaining({ code: 'invalid_amount' }),
    );
  });

  it('reports what is still owed', () => {
    expect(paymentBalance(30000, [cash('p1', 20000)])).toBe(10000);
    expect(paymentBalance(30000, [cash('p1', 35000)])).toBe(-5000);
  });

  it('computes change on the cash portion only', () => {
    const payments = [cash('p1', 20000), nequi('p2', 10000)];
    expect(cashPortion(payments)).toBe(20000);
    expect(cashChange(cashPortion(payments), 50000)).toBe(30000);
  });

  it('rejects tendered cash below the cash portion', () => {
    expect(() => cashChange(20000, 10000)).toThrow(expect.objectContaining({ code: 'insufficient_cash' }));
  });
});
