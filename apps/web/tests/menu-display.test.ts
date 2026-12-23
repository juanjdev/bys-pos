import { describe, expect, it } from 'vitest';
import type { MenuProduct } from '@/data/pos-data-source';
import { getProductTileDisplay } from '@/lib/menu-display';

function product(overrides: Partial<MenuProduct>): MenuProduct {
  return { id: 'p1', categoryId: 'c1', name: 'Empanada hawaiana', price: 3_500, modifiers: [], ...overrides };
}

describe('getProductTileDisplay', () => {
  it('strips the "Empanada " prefix and notes the category for empanadas', () => {
    const display = getProductTileDisplay(product({ name: 'Empanada hawaiana' }), 'empanadas');
    expect(display).toEqual({ name: 'Hawaiana', note: 'Empanada' });
  });

  it('is case-insensitive about the "Empanada " prefix', () => {
    const display = getProductTileDisplay(product({ name: 'EMPANADA ranchera' }), 'empanadas');
    expect(display.name).toBe('Ranchera');
  });

  it('falls back to the full name if an empanada product has no prefix to strip', () => {
    const display = getProductTileDisplay(product({ name: 'Pastelito' }), 'empanadas');
    expect(display).toEqual({ name: 'Pastelito', note: 'Empanada' });
  });

  it('notes "Papas opc." for a product with the Con papas extra, outside Empanadas', () => {
    const display = getProductTileDisplay(
      product({ name: 'Hamburguesa doble carne', modifiers: [{ id: 'm1', name: 'Con papas', priceDelta: 4_000 }] }),
      'hamburguesas',
    );
    expect(display).toEqual({ name: 'Hamburguesa doble carne', note: 'Papas opc.' });
  });

  it('has no note for a product with neither the extra nor the empanadas category', () => {
    const display = getProductTileDisplay(product({ name: 'Gaseosa personal' }), 'bebidas');
    expect(display).toEqual({ name: 'Gaseosa personal', note: undefined });
  });

  it('never notes "Papas opc." from an unrelated modifier', () => {
    const display = getProductTileDisplay(
      product({ name: 'Perro especial', modifiers: [{ id: 'm1', name: 'Sin queso', priceDelta: 0 }] }),
      'perros',
    );
    expect(display.note).toBeUndefined();
  });

  it('derives the note from a renamed paid extra instead of matching "Con papas" literally', () => {
    const display = getProductTileDisplay(
      product({ name: 'Hamburguesa sencilla', modifiers: [{ id: 'm1', name: 'Queso extra', priceDelta: 3_000 }] }),
      'hamburguesas',
    );
    expect(display.note).toBe('Queso extra opc.');
  });

  it('derives the note from any paid extra, not just one named "Con ..."', () => {
    const display = getProductTileDisplay(
      product({ name: 'Perro sencillo', modifiers: [{ id: 'm1', name: 'Tocineta', priceDelta: 2_000 }] }),
      'perros',
    );
    expect(display.note).toBe('Tocineta opc.');
  });

  it('collapses to "Extras opc." when a product has more than one paid extra', () => {
    const display = getProductTileDisplay(
      product({
        name: 'Hamburguesa doble carne',
        modifiers: [
          { id: 'm1', name: 'Con papas', priceDelta: 4_000 },
          { id: 'm2', name: 'Queso extra', priceDelta: 3_000 },
        ],
      }),
      'hamburguesas',
    );
    expect(display.note).toBe('Extras opc.');
  });

  it('ignores free modifiers when deriving the paid-extra note', () => {
    const display = getProductTileDisplay(
      product({
        name: 'Perro especial',
        modifiers: [
          { id: 'm1', name: 'Sin queso', priceDelta: 0 },
          { id: 'm2', name: 'Con papas', priceDelta: 4_000 },
        ],
      }),
      'perros',
    );
    expect(display.note).toBe('Papas opc.');
  });
});
