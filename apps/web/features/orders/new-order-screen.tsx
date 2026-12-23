'use client';

import * as React from 'react';
import { Search, X } from 'lucide-react';
import { formatCop } from '@/lib/format';
import type { MenuCategory, MenuProduct } from '@/data/pos-data-source';
import { cn } from '@/lib/utils';
import { getCategoryStyleByName } from '@/lib/categories';
import { getProductTileDisplay } from '@/lib/menu-display';
import { getCategoryIcon } from '@/components/icons';
import { CategoryChip } from '@/components/pos/category-chip';
import { ProductTile } from '@/components/pos/product-tile';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface NewOrderScreenProps {
  categories: MenuCategory[];
  /** Total quantity in the cart per productId, for the tile's quantity badge. */
  productQuantities: Map<string, number>;
  onAddProduct: (product: MenuProduct, modifierIds: string[]) => void;
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

interface ProductEntry {
  product: MenuProduct;
  categoryName: string;
}

/**
 * The menu side of Nuevo pedido (docs/design/screens/caja-nuevo-pedido.png):
 * category chips with color dots ("Todo" plus the database categories, a
 * search toggle, and the product grid (4 columns at 1366, 3 at 1024). A
 * product with modifiers opens the picker dialog before it's added; one
 * without adds in a single tap.
 */
export function NewOrderScreen({ categories, productQuantities, onAddProduct }: NewOrderScreenProps) {
  const [categoryId, setCategoryId] = React.useState<string | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [picking, setPicking] = React.useState<MenuProduct | null>(null);
  const [selectedModifiers, setSelectedModifiers] = React.useState<string[]>([]);

  const allProducts = React.useMemo<ProductEntry[]>(
    () => categories.flatMap((category) => category.products.map((product) => ({ product, categoryName: category.name }))),
    [categories],
  );

  const visible = React.useMemo<ProductEntry[]>(() => {
    const trimmed = query.trim();
    if (trimmed !== '') {
      const needle = normalize(trimmed);
      return allProducts.filter(({ product }) => normalize(product.name).includes(needle));
    }
    if (categoryId == null) return allProducts;
    const category = categories.find((c) => c.id === categoryId);
    return category ? category.products.map((product) => ({ product, categoryName: category.name })) : [];
  }, [allProducts, categories, categoryId, query]);

  function pick(product: MenuProduct) {
    if (product.modifiers.length === 0) {
      onAddProduct(product, []);
      return;
    }
    setPicking(product);
    setSelectedModifiers([]);
  }

  function toggleModifier(id: string) {
    setSelectedModifiers((current) => (current.includes(id) ? current.filter((m) => m !== id) : [...current, id]));
  }

  function confirmPick() {
    if (!picking) return;
    onAddProduct(picking, selectedModifiers);
    setPicking(null);
  }

  function toggleSearch() {
    setSearching((current) => !current);
    setQuery('');
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-8 pb-8 pt-6">
      {/* items-start (not items-center): when the chips wrap to a second row at 1024px, the
          search button must stay aligned with the first row of chips, not centered across both
          wrapped rows. */}
      <div className="flex items-start gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {searching ? (
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar producto"
              aria-label="Buscar producto"
              className={cn(
                'h-11 w-full rounded-full border border-line bg-surface px-4 text-base text-foreground',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              )}
            />
          ) : (
            <>
              <CategoryChip label="Todo" selected={categoryId == null} onClick={() => setCategoryId(null)} />
              {categories.map((category) => {
                const style = getCategoryStyleByName(category.name);
                return (
                  <CategoryChip
                    key={category.id}
                    label={category.name}
                    color={style.color}
                    selected={categoryId === category.id}
                    onClick={() => setCategoryId(category.id)}
                  />
                );
              })}
            </>
          )}
        </div>
        <button
          type="button"
          aria-label={searching ? 'Cerrar búsqueda' : 'Buscar producto'}
          aria-pressed={searching}
          onClick={toggleSearch}
          className={cn(
            'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border',
            'transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97]',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            searching ? 'border-primary bg-primary text-primary-foreground' : 'border-line bg-surface text-foreground hover:bg-muted',
          )}
        >
          {searching ? <X className="h-5 w-5" strokeWidth={1.75} /> : <Search className="h-5 w-5" strokeWidth={1.75} />}
        </button>
      </div>

      {visible.length === 0 ? (
        <p className="py-10 text-center text-base text-muted-foreground">
          {query.trim() ? 'No encontramos productos con ese nombre.' : 'Esta categoría todavía no tiene productos.'}
        </p>
      ) : (
        <div className="grid grid-cols-3 gap-4 kiosk:grid-cols-4">
          {visible.map(({ product, categoryName }) => {
            const style = getCategoryStyleByName(categoryName);
            const display = getProductTileDisplay(product, style.key);
            return (
              <ProductTile
                key={product.id}
                name={display.name}
                priceCop={product.price}
                note={display.note}
                icon={getCategoryIcon(style.key)}
                tint={style.tint}
                iconColor={style.iconColor}
                quantity={productQuantities.get(product.id)}
                onClick={() => pick(product)}
              />
            );
          })}
        </div>
      )}

      <Dialog
        open={picking != null}
        onOpenChange={(open) => {
          if (!open) setPicking(null);
        }}
      >
        <DialogContent>
          {picking ? (
            <>
              <DialogHeader>
                <DialogTitle>{picking.name}</DialogTitle>
              </DialogHeader>
              <div className="flex flex-col gap-2 py-2">
                {picking.modifiers.map((modifier) => (
                  <label key={modifier.id} className="flex items-center justify-between rounded-lg border border-line px-4 py-3">
                    <span className="flex items-center gap-3 text-base text-foreground">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-brand-900"
                        checked={selectedModifiers.includes(modifier.id)}
                        onChange={() => toggleModifier(modifier.id)}
                      />
                      {modifier.name}
                    </span>
                    {modifier.priceDelta > 0 ? (
                      <span className="text-sm text-muted-foreground">+{formatCop(modifier.priceDelta)}</span>
                    ) : null}
                  </label>
                ))}
              </div>
              <DialogFooter>
                <Button type="button" variant="ghost" size="lg" onClick={() => setPicking(null)}>
                  Cancelar
                </Button>
                <Button type="button" size="lg" className="flex-1" onClick={confirmPick}>
                  Agregar
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
