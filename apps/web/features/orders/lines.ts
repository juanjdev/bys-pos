import { newId, type LineInput, type MenuChangedDetail } from '@bys/core';
import type { MenuProduct } from '@/data/pos-data-source';

// Same product + same set of modifiers (order doesn't matter) is one line with a quantity, not
// several one-quantity lines (DESIGN.md "merged cart lines"). Comparing modifierId sets, not
// line ids, is what makes two separate taps on the same product+modifiers combine.
function modifierSignature(modifierIds: readonly string[]): string {
  return [...modifierIds].sort().join('|');
}

// Tapping a product that is already in the cart with the exact same modifiers bumps that line's
// quantity instead of adding a new one-quantity line; a different modifier combination (or none
// vs. some) always gets its own line.
export function addProductToLines(lines: LineInput[], product: MenuProduct, modifierIds: string[]): LineInput[] {
  const signature = modifierSignature(modifierIds);
  const existingIndex = lines.findIndex(
    (line) => line.productId === product.id && modifierSignature(line.modifiers.map((m) => m.modifierId)) === signature,
  );
  if (existingIndex !== -1) {
    return lines.map((line, index) => (index === existingIndex ? { ...line, quantity: line.quantity + 1 } : line));
  }

  const modifiers = modifierIds
    .map((id) => product.modifiers.find((m) => m.id === id))
    .filter((m): m is NonNullable<typeof m> => m != null)
    .map((m) => ({ id: newId(), modifierId: m.id, modifierName: m.name, priceDelta: m.priceDelta }));

  const line: LineInput = {
    id: newId(),
    productId: product.id,
    productName: product.name,
    unitPrice: product.price,
    quantity: 1,
    modifiers,
  };
  return [...lines, line];
}

export function changeLineQuantity(lines: LineInput[], lineId: string, quantity: number): LineInput[] {
  if (quantity <= 0) return lines.filter((l) => l.id !== lineId);
  return lines.map((l) => (l.id === lineId ? { ...l, quantity } : l));
}

export function removeLine(lines: LineInput[], lineId: string): LineInput[] {
  return lines.filter((l) => l.id !== lineId);
}

// Applies a menu_changed detail to the draft: refreshes prices/names and drops whatever is no
// longer available, so confirming and resubmitting does not just hit the same stale-menu error
// again. Lines that end up with no product left (dropped) are removed entirely.
export function applyMenuChanged(lines: LineInput[], detail: MenuChangedDetail): LineInput[] {
  const productById = new Map(detail.products.map((p) => [p.productId, p]));
  const modifierById = new Map(detail.modifiers.map((m) => [m.modifierId, m]));

  return lines
    .map((line) => {
      const changedProduct = productById.get(line.productId);
      if (changedProduct && !changedProduct.available) return null;

      const modifiers = line.modifiers
        .map((modifier) => {
          const changedModifier = modifierById.get(modifier.modifierId);
          if (!changedModifier) return modifier;
          if (!changedModifier.available) return null;
          return { ...modifier, modifierName: changedModifier.name, priceDelta: changedModifier.priceDelta };
        })
        .filter((m): m is NonNullable<typeof m> => m != null);

      return {
        ...line,
        productName: changedProduct?.name ?? line.productName,
        unitPrice: changedProduct?.price ?? line.unitPrice,
        modifiers,
      };
    })
    .filter((l): l is NonNullable<typeof l> => l != null);
}
