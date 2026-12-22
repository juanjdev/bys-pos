'use client';

import { useState } from 'react';
import { formatCop } from '@bys/core';
import type { MenuCategory, MenuProduct } from '@/data/pos-data-source';
import { Button } from '@/components/ui/button';

interface MenuGridProps {
  categories: MenuCategory[];
  onAddProduct: (product: MenuProduct, modifierIds: string[]) => void;
}

// Touch-first grid: category tabs across the top, products as large buttons below. A product
// with modifiers opens an inline picker before it is added, so "sin cebolla" style choices are
// made at the moment the item is picked, not after.
export function MenuGrid({ categories, onAddProduct }: MenuGridProps) {
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? null);
  const [picking, setPicking] = useState<MenuProduct | null>(null);
  const [selectedModifiers, setSelectedModifiers] = useState<string[]>([]);

  const category = categories.find((c) => c.id === categoryId) ?? categories[0] ?? null;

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

  if (picking) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <h3 className="text-lg font-semibold">{picking.name}</h3>
        <div className="flex flex-col gap-2">
          {picking.modifiers.map((modifier) => (
            <label key={modifier.id} className="flex items-center justify-between rounded-lg border border-border px-4 py-3">
              <span className="flex items-center gap-3">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={selectedModifiers.includes(modifier.id)}
                  onChange={() => toggleModifier(modifier.id)}
                />
                {modifier.name}
              </span>
              {modifier.priceDelta > 0 ? <span className="text-muted-foreground">+{formatCop(modifier.priceDelta)}</span> : null}
            </label>
          ))}
        </div>
        <div className="flex gap-3">
          <Button type="button" variant="ghost" size="lg" onClick={() => setPicking(null)}>
            Cancelar
          </Button>
          <Button type="button" size="lg" className="flex-1" onClick={confirmPick}>
            Agregar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2 overflow-x-auto">
        {categories.map((c) => (
          <Button key={c.id} type="button" variant={c.id === category?.id ? 'default' : 'outline'} onClick={() => setCategoryId(c.id)}>
            {c.name}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {(category?.products ?? []).map((product) => (
          <Button
            key={product.id}
            type="button"
            variant="outline"
            size="lg"
            className="h-24 flex-col items-start justify-center gap-1 text-left"
            onClick={() => pick(product)}
          >
            <span className="font-medium">{product.name}</span>
            <span className="text-muted-foreground text-sm">{formatCop(product.price)}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
