import { describe, expect, it } from 'vitest';
import { keypadKeys, nextKeypadValue } from '@/lib/keypad';

describe('nextKeypadValue', () => {
  it('does nothing for "0" on an empty value', () => {
    expect(nextKeypadValue('', '0', 9)).toBe('');
  });

  it('does nothing for "000" on an empty value', () => {
    expect(nextKeypadValue('', '000', 9)).toBe('');
  });

  it('does nothing for "0" when the value is already "0"', () => {
    expect(nextKeypadValue('0', '0', 9)).toBe('0');
  });

  it('does nothing for "000" when the value is already "0"', () => {
    expect(nextKeypadValue('0', '000', 9)).toBe('0');
  });

  it('replaces a leading "0" with a non-zero digit instead of appending', () => {
    expect(nextKeypadValue('0', '5', 9)).toBe('5');
  });

  it('appends "000" after a non-zero digit', () => {
    expect(nextKeypadValue('5', '000', 9)).toBe('5000');
  });

  it('appends a digit normally', () => {
    expect(nextKeypadValue('12', '3', 9)).toBe('123');
  });

  it('never produces a leading zero through normal typing', () => {
    let value = '';
    for (const key of ['0', '0', '5', '0', '0']) {
      value = nextKeypadValue(value, key, 9);
    }
    expect(value).toBe('500');
  });

  it('ignores a press that would exceed maxLength', () => {
    expect(nextKeypadValue('123', '4', 3)).toBe('123');
  });

  it('ignores a "000" press that would exceed maxLength', () => {
    expect(nextKeypadValue('12', '000', 3)).toBe('12');
  });
});

describe('keypadKeys', () => {
  it('includes "000" by default', () => {
    expect(keypadKeys(true)).toContain('000');
  });

  it('excludes "000" for the table-number keypad', () => {
    expect(keypadKeys(false)).not.toContain('000');
  });

  it('keeps every digit and "back" when "000" is excluded', () => {
    const keys = keypadKeys(false);
    expect(keys).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'back']);
  });
});
