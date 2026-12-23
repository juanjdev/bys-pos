import { describe, expect, it } from 'vitest';
import { resolveCartLineNote } from '@/features/orders/cart-line-note';

describe('resolveCartLineNote', () => {
  it('has no note at all for a product with no modifier options', () => {
    expect(resolveCartLineNote([], false)).toBeUndefined();
  });

  it('shows "Sin cambios" for a product with options but none chosen', () => {
    expect(resolveCartLineNote([], true)).toBe('Sin cambios');
  });

  it('joins the chosen options with " · "', () => {
    expect(resolveCartLineNote(['Con papas', 'Sin cebolla'], true)).toBe('Con papas · Sin cebolla');
  });

  it('shows the chosen options even if productHasModifierOptions is somehow false', () => {
    // Defensive: the chosen list is the source of truth once it is non-empty.
    expect(resolveCartLineNote(['Con papas'], false)).toBe('Con papas');
  });
});
