import { describe, expect, it } from 'vitest';
import { decideFailure, isValidStatusByte, parseStatusFlags } from './printer-status.ts';

const healthy = { n1: 0x12, n2: 0x12, n4: 0x12 };

describe('isValidStatusByte', () => {
  it('accepts a byte with bit1 and bit4 set and bit0/bit7 clear', () => {
    expect(isValidStatusByte(0x12)).toBe(true);
    expect(isValidStatusByte(0x1a)).toBe(true);
  });

  it('rejects a byte missing the fixed bits', () => {
    expect(isValidStatusByte(0x00)).toBe(false);
    expect(isValidStatusByte(0xff)).toBe(false);
    expect(isValidStatusByte(0x13)).toBe(false);
    expect(isValidStatusByte(0x92)).toBe(false);
  });
});

describe('parseStatusFlags', () => {
  it('reads a fully healthy status as no flags', () => {
    expect(parseStatusFlags(healthy)).toEqual({
      offline: false,
      coverOpen: false,
      paperEnd: false,
      paperNearEnd: false,
      printerError: false,
    });
  });

  it('reads n1 bit3 as offline', () => {
    expect(parseStatusFlags({ ...healthy, n1: healthy.n1 | 0x08 }).offline).toBe(true);
  });

  it('reads n2 bit2 as cover open', () => {
    expect(parseStatusFlags({ ...healthy, n2: healthy.n2 | 0x04 }).coverOpen).toBe(true);
  });

  it('reads n2 bit5 (stopped by paper end) as paper end', () => {
    expect(parseStatusFlags({ ...healthy, n2: healthy.n2 | 0x20 }).paperEnd).toBe(true);
  });

  it('reads n2 bit6 as a printer error', () => {
    expect(parseStatusFlags({ ...healthy, n2: healthy.n2 | 0x40 }).printerError).toBe(true);
  });

  it('reads n4 bits 5-6 both set as paper end', () => {
    expect(parseStatusFlags({ ...healthy, n4: healthy.n4 | 0x60 }).paperEnd).toBe(true);
  });

  it('does not report paper end from only one of n4 bits 5-6', () => {
    expect(parseStatusFlags({ ...healthy, n4: healthy.n4 | 0x20 }).paperEnd).toBe(false);
    expect(parseStatusFlags({ ...healthy, n4: healthy.n4 | 0x40 }).paperEnd).toBe(false);
  });

  it('reads n4 bits 2-3 both set as paper near end', () => {
    expect(parseStatusFlags({ ...healthy, n4: healthy.n4 | 0x0c }).paperNearEnd).toBe(true);
  });

  it('does not report paper near end from only one of n4 bits 2-3', () => {
    expect(parseStatusFlags({ ...healthy, n4: healthy.n4 | 0x04 }).paperNearEnd).toBe(false);
    expect(parseStatusFlags({ ...healthy, n4: healthy.n4 | 0x08 }).paperNearEnd).toBe(false);
  });
});

describe('decideFailure', () => {
  const none = { offline: false, coverOpen: false, paperEnd: false, paperNearEnd: false, printerError: false };

  it('returns null when nothing is wrong', () => {
    expect(decideFailure(none)).toBeNull();
  });

  it('returns null for a paper-near-end warning alone', () => {
    expect(decideFailure({ ...none, paperNearEnd: true })).toBeNull();
  });

  it('prioritizes paper out over every other condition', () => {
    expect(decideFailure({ offline: true, coverOpen: true, paperEnd: true, paperNearEnd: false, printerError: true })).toBe('paper_out');
  });

  it('prioritizes cover open over a generic error and offline', () => {
    expect(decideFailure({ offline: true, coverOpen: true, paperEnd: false, paperNearEnd: false, printerError: true })).toBe('cover_open');
  });

  it('prioritizes a generic error over offline', () => {
    expect(decideFailure({ offline: true, coverOpen: false, paperEnd: false, paperNearEnd: false, printerError: true })).toBe('printer_error');
  });

  it('reports offline only when nothing else is set', () => {
    expect(decideFailure({ offline: true, coverOpen: false, paperEnd: false, paperNearEnd: false, printerError: false })).toBe(
      'printer_offline',
    );
  });
});
