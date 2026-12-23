/**
 * The cart line's modifier note has three states (review finding: a product
 * with no modifier options at all should show no note line, not "Sin
 * cambios" -- that phrase means "you could have changed something and
 * didn't", which is misleading for a product that never had options):
 *  - options chosen: the joined list ("Con papas · Sin cebolla")
 *  - options exist, none chosen: "Sin cambios"
 *  - no options exist at all: no note (undefined)
 *
 * Pure so it's unit-testable without rendering CartLine (a .tsx component;
 * see tests/categories.test.ts for why this project's Vitest can't do that).
 */
export function resolveCartLineNote(chosenModifierNames: readonly string[], productHasModifierOptions: boolean): string | undefined {
  if (chosenModifierNames.length > 0) return chosenModifierNames.join(' · ');
  return productHasModifierOptions ? 'Sin cambios' : undefined;
}
