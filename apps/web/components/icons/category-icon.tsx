import { CupSoda, UtensilsCrossed } from 'lucide-react';
import type { CategoryKey, CategoryStyleKey } from '@/lib/categories';
import { ArepaIcon, BurgerIcon, EmpanadaIcon, HotDogIcon, type FoodIconProps } from './food-icons';

/**
 * lucide-react has no close match for burger/hot dog/empanada/arepa shapes, so
 * those four are custom (food-icons.tsx). Bebidas uses lucide's CupSoda, which
 * is already a good match and keeps one dependency instead of a 5th custom icon.
 */
export const CATEGORY_ICONS: Record<CategoryKey, React.ComponentType<FoodIconProps>> = {
  hamburguesas: BurgerIcon,
  empanadas: EmpanadaIcon,
  perros: HotDogIcon,
  arepas: ArepaIcon,
  bebidas: CupSoda,
};

/** Generic icon for a category that isn't one of the five fixed ones (DESIGN.md). */
export const GENERIC_CATEGORY_ICON: React.ComponentType<FoodIconProps> = UtensilsCrossed;

/** Icon for any category style key, falling back to the generic icon for "neutral". */
export function getCategoryIcon(key: CategoryStyleKey): React.ComponentType<FoodIconProps> {
  return key === 'neutral' ? GENERIC_CATEGORY_ICON : CATEGORY_ICONS[key];
}
