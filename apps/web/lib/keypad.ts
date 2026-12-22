/**
 * Pure keypad-input logic shared by NumericKeypad: computes the next value
 * for a digit press, and the keys to render for a given mode. Table numbers,
 * cash amounts and the cash session opening amount are all plain digit
 * strings (no decimals: COP has none).
 *
 * Keypads never produce leading zeros (DESIGN.md "Component rules"): on an
 * empty or "0" value, pressing "0" or "000" does nothing. A non-zero digit
 * pressed while the value is still "0" replaces it instead of appending
 * (so "0" + "5" is "5", never "05").
 */
export function nextKeypadValue(value: string, key: string, maxLength: number): string {
  const isZeroKey = key === '0' || key === '000';
  if (isZeroKey && (value === '' || value === '0')) return value;
  const next = value === '0' ? key : `${value}${key}`;
  return next.length > maxLength ? value : next;
}

export const KEYPAD_PAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'] as const;
// Same layout with "000" removed: an empty cell keeps "0" and "back" under
// their usual columns instead of shifting the grid, matching pin-keypad.tsx.
export const KEYPAD_PAD_NO_TRIPLE_ZERO = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'] as const;

/** The grid cells (including blanks) for a given `tripleZero` mode. */
export function keypadPad(tripleZero: boolean): readonly string[] {
  return tripleZero ? KEYPAD_PAD : KEYPAD_PAD_NO_TRIPLE_ZERO;
}

/** The non-empty keys rendered for a given `tripleZero` mode, for testing. */
export function keypadKeys(tripleZero: boolean): string[] {
  return keypadPad(tripleZero).filter((key) => key !== '');
}
