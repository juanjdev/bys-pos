/**
 * Category colors (DESIGN.md): Hamburguesas mustard-500, Empanadas ochre-600,
 * Perros wine-700, Arepas y más brand-600, Bebidas info-500. Category tiles use
 * the light tint of the color for the background and `iconColor` for the icon,
 * which is a darker shade than `color` when needed to keep the icon-on-tint
 * contrast at or above 4.5:1 (DESIGN.md "every icon color must pass 4.5:1 on
 * its tint"); `color` itself stays the category's brand identity (chip dot).
 *
 * Categories come from the database, so this map has an explicit neutral
 * default: a name that doesn't match one of the five fixed categories gets a
 * neutral gray tint and a generic icon (components/icons/category-icon.tsx),
 * never another category's color or icon.
 */
export type CategoryKey = 'hamburguesas' | 'empanadas' | 'perros' | 'arepas' | 'bebidas';
export type CategoryStyleKey = CategoryKey | 'neutral';

export interface CategoryStyle {
  key: CategoryStyleKey;
  label: string;
  /** Category color: the chip dot and the category's identity color. */
  color: string;
  /** Icon color on the tile tint (see contrast note above). */
  iconColor: string;
  /** Light tint used as the product tile background. */
  tint: string;
}

export const CATEGORY_STYLES: Record<CategoryKey, CategoryStyle> = {
  hamburguesas: {
    key: 'hamburguesas',
    label: 'Hamburguesas',
    color: 'var(--color-mustard-500)',
    iconColor: 'var(--color-mustard-ink)',
    tint: 'var(--color-mustard-50)',
  },
  empanadas: {
    key: 'empanadas',
    label: 'Empanadas',
    color: 'var(--color-ochre-600)',
    iconColor: 'var(--color-ochre-ink)',
    tint: 'var(--color-ochre-50)',
  },
  perros: {
    key: 'perros',
    label: 'Perros',
    color: 'var(--color-wine-700)',
    iconColor: 'var(--color-wine-700)',
    tint: 'var(--color-wine-50)',
  },
  arepas: {
    key: 'arepas',
    label: 'Arepas y más',
    color: 'var(--color-brand-600)',
    iconColor: 'var(--color-brand-600)',
    tint: 'var(--color-brand-50)',
  },
  bebidas: {
    key: 'bebidas',
    label: 'Bebidas',
    color: 'var(--color-info-500)',
    iconColor: 'var(--color-info-ink)',
    tint: 'var(--color-info-50)',
  },
};

export const CATEGORY_KEYS = Object.keys(CATEGORY_STYLES) as CategoryKey[];

/** Neutral fallback for a category name that isn't one of the five fixed ones. */
export function neutralCategoryStyle(name: string): CategoryStyle {
  return {
    key: 'neutral',
    label: name,
    color: 'var(--color-muted-foreground)',
    iconColor: 'var(--color-muted-foreground)',
    tint: 'var(--color-surface-2)',
  };
}

function normalizeCategoryName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Looks up a category style by its Spanish display name (accent- and
 * case-insensitive), matching what the admin menu stores today. A name that
 * isn't one of the five fixed categories falls back to the neutral style
 * instead of throwing or borrowing another category's look, since menu
 * categories are admin-managed data, not a closed enum.
 */
export function getCategoryStyleByName(name: string): CategoryStyle {
  const normalized = normalizeCategoryName(name);
  const match = Object.values(CATEGORY_STYLES).find((style) => normalizeCategoryName(style.label) === normalized);
  return match ?? neutralCategoryStyle(name);
}
