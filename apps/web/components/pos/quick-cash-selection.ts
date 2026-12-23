/**
 * Pure selection logic for QuickCashButtons, split out of the component (a
 * .tsx file) so it can be unit tested directly (see
 * animated-number-state.ts for why).
 *
 * `selectedAmountCop` has three states: a specific amount, `null` for
 * "Exacto" (the exact total, no rounding), and `undefined` for "nothing
 * selected yet" -- the cashier hasn't picked a quick-cash amount at all, so no
 * option should render as selected.
 */
export function isQuickCashOptionSelected(optionAmountCop: number | null, selectedAmountCop: number | null | undefined): boolean {
  if (selectedAmountCop === undefined) return false;
  return optionAmountCop === selectedAmountCop;
}
