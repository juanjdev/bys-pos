import { describe, expect, it } from 'vitest';
import { initialRoundStatus, nextRoundStatus } from './rounds.ts';

describe('round status', () => {
  it('starts in the kitchen', () => {
    expect(initialRoundStatus).toBe('en_cocina');
  });

  it('allows en_cocina -> entregado', () => {
    expect(nextRoundStatus('en_cocina', 'entregado')).toBe('entregado');
  });

  it('rejects backwards and repeated transitions', () => {
    expect(() => nextRoundStatus('entregado', 'en_cocina')).toThrow(
      expect.objectContaining({ code: 'invalid_transition' }),
    );
    expect(() => nextRoundStatus('en_cocina', 'en_cocina')).toThrow(
      expect.objectContaining({ code: 'invalid_transition' }),
    );
  });

  it('rejects statuses that are not part of M1', () => {
    expect(() => nextRoundStatus('en_cocina', 'preparing')).toThrow(
      expect.objectContaining({ code: 'unknown_status' }),
    );
    expect(() => nextRoundStatus('ready', 'entregado')).toThrow(
      expect.objectContaining({ code: 'unknown_status' }),
    );
  });
});
