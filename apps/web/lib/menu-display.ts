import type { MenuProduct } from '@/data/pos-data-source';
import type { CategoryStyleKey } from './categories';

/**
 * How a product renders on its ProductTile: name + a short secondary note.
 *
 * Two open questions from the design (docs/design/screens/caja-nuevo-pedido.png)
 * that the database can't answer directly, resolved here:
 *  - Empanadas are named "Empanada hawaiana" etc. in the menu, but the design
 *    shows the short name ("Hawaiana") with "Empanada" as the note. This strips
 *    a leading "Empanada " from the display name for that one category and
 *    uses the category label as the note instead; the full name is still used
 *    everywhere else (cart lines, the modifier picker, kitchen tickets).
 *  - "Papas opc." (or "Queso extra opc.", etc.) marks a product that has a
 *    paid extra: any modifier with a price_delta > 0, derived from that
 *    modifier's own name rather than matching the literal "Con papas", so
 *    renaming the extra in admin (or a different paid extra on a different
 *    product) doesn't silently drop the note.
 */
export interface ProductTileDisplay {
  name: string;
  note?: string | undefined;
}

const EMPANADA_PREFIX = /^empanada\s+/i;
const CON_PREFIX = /^con\s+/i;

function capitalize(text: string): string {
  return text.length === 0 ? text : text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * "Con papas" -> "Papas opc.", "Queso extra" -> "Queso extra opc." (strip a
 * leading "Con ", capitalize what's left, append " opc."). More than one
 * paid extra on the same product collapses to the generic "Extras opc."
 * rather than trying to list every one on the tile.
 */
function paidExtraNote(modifiers: MenuProduct['modifiers']): string | undefined {
  const paidExtras = modifiers.filter((modifier) => modifier.priceDelta > 0);
  if (paidExtras.length === 0) return undefined;
  if (paidExtras.length > 1) return 'Extras opc.';

  const stripped = paidExtras[0]!.name.replace(CON_PREFIX, '').trim();
  return `${capitalize(stripped)} opc.`;
}

export function getProductTileDisplay(product: MenuProduct, categoryStyleKey: CategoryStyleKey): ProductTileDisplay {
  if (categoryStyleKey === 'empanadas') {
    const stripped = product.name.replace(EMPANADA_PREFIX, '').trim();
    const shortName = stripped === product.name.trim() ? product.name : capitalize(stripped);
    return { name: shortName || product.name, note: 'Empanada' };
  }

  return { name: product.name, note: paidExtraNote(product.modifiers) };
}
