import { describe, expect, it } from 'vitest';
import { CATEGORY_STYLES, getCategoryStyleByName } from '@/lib/categories';

// components/icons/category-icon.tsx (getCategoryIcon, CATEGORY_ICONS,
// GENERIC_CATEGORY_ICON) is covered visually in /dev/ui and by the Playwright
// suite, not here: it and its food-icons.tsx dependency use JSX, and this
// project's Vitest config (tsconfig's "jsx": "preserve", needed for Next's own
// compiler) doesn't transform it, consistent with the rest of this test suite
// only importing plain .ts modules.

describe('getCategoryStyleByName', () => {
  it('matches a known category case- and accent-insensitively', () => {
    expect(getCategoryStyleByName('AREPAS Y MAS').key).toBe('arepas');
    expect(getCategoryStyleByName('  empanadas  ').key).toBe('empanadas');
  });

  it('never falls back to another category for an unknown name', () => {
    const style = getCategoryStyleByName('Postres');
    expect(style.key).toBe('neutral');
    expect(style.label).toBe('Postres');
    for (const known of Object.values(CATEGORY_STYLES)) {
      expect(style.color).not.toBe(known.color);
      expect(style.tint).not.toBe(known.tint);
    }
  });

  it('gives an unknown category the neutral gray tint', () => {
    const style = getCategoryStyleByName('Postres');
    expect(style.tint).toBe('var(--color-surface-2)');
    expect(style.color).toBe('var(--color-muted-foreground)');
  });
});
