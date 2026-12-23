import { describe, expect, it } from 'vitest';
import type { MenuProduct } from '@/data/pos-data-source';
import { addProductToLines } from '@/features/orders/lines';

const burger: MenuProduct = {
  id: 'product-1',
  categoryId: 'category-1',
  name: 'Hamburguesa doble carne',
  price: 20_000,
  modifiers: [
    { id: 'mod-papas', name: 'Con papas', priceDelta: 4_000 },
    { id: 'mod-cebolla', name: 'Sin cebolla', priceDelta: 0 },
    { id: 'mod-tomate', name: 'Sin tomate', priceDelta: 0 },
  ],
};

const soda: MenuProduct = {
  id: 'product-2',
  categoryId: 'category-2',
  name: 'Gaseosa personal',
  price: 3_500,
  modifiers: [],
};

describe('addProductToLines', () => {
  it('adds a new line for the first tap', () => {
    const lines = addProductToLines([], burger, ['mod-papas', 'mod-cebolla']);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ productId: 'product-1', quantity: 1 });
    expect(lines[0]!.modifiers.map((m) => m.modifierId).sort()).toEqual(['mod-cebolla', 'mod-papas']);
  });

  it('merges a second tap with the exact same modifiers into one line', () => {
    let lines = addProductToLines([], burger, ['mod-papas', 'mod-cebolla']);
    lines = addProductToLines(lines, burger, ['mod-papas', 'mod-cebolla']);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.quantity).toBe(2);
  });

  it('merges regardless of the order the modifiers were picked in', () => {
    let lines = addProductToLines([], burger, ['mod-papas', 'mod-cebolla']);
    lines = addProductToLines(lines, burger, ['mod-cebolla', 'mod-papas']);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.quantity).toBe(2);
  });

  it('keeps a different modifier combination as a separate line', () => {
    let lines = addProductToLines([], burger, ['mod-papas']);
    lines = addProductToLines(lines, burger, ['mod-papas', 'mod-tomate']);
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => l.quantity)).toEqual([1, 1]);
  });

  it('keeps no-modifiers and some-modifiers as separate lines', () => {
    let lines = addProductToLines([], burger, []);
    lines = addProductToLines(lines, burger, ['mod-papas']);
    expect(lines).toHaveLength(2);
  });

  it('merges products with no modifiers at all', () => {
    let lines = addProductToLines([], soda, []);
    lines = addProductToLines(lines, soda, []);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.quantity).toBe(2);
  });

  it('keeps different products as separate lines', () => {
    let lines = addProductToLines([], burger, []);
    lines = addProductToLines(lines, soda, []);
    expect(lines).toHaveLength(2);
  });
});
