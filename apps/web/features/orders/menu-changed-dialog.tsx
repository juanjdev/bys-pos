'use client';

import { formatCop, type MenuChangedDetail } from '@bys/core';
import { Button } from '@/components/ui/button';

interface MenuChangedDialogProps {
  detail: MenuChangedDetail;
  onConfirm: () => void;
  onCancel: () => void;
}

// Shown when submit_takeaway/open_tab/add_round reject a stale price with menu_changed. The
// draft has already been updated with the current prices (see order-builder.tsx); this only
// asks the cashier to confirm before resubmitting, so the draft is never lost.
export function MenuChangedDialog({ detail, onConfirm, onCancel }: MenuChangedDialogProps) {
  return (
    <div
      role="alertdialog"
      aria-label="El menú cambió"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="flex w-full max-w-md flex-col gap-4 rounded-lg bg-background p-6">
        <h2 className="text-lg font-semibold">El menú cambió</h2>
        <ul className="flex flex-col gap-2">
          {detail.products.map((product) => (
            <li key={product.productId}>
              El precio de {product.name} cambió a {formatCop(product.price)}
              {product.available ? '' : ' y ya no está disponible'}.
            </li>
          ))}
          {detail.modifiers.map((modifier) => (
            <li key={modifier.modifierId}>
              {modifier.name} ahora {modifier.available ? `suma ${formatCop(modifier.priceDelta)}` : 'ya no está disponible'}.
            </li>
          ))}
        </ul>
        <p className="text-muted-foreground text-sm">El pedido se actualizó con los precios actuales.</p>
        <div className="flex gap-3">
          <Button type="button" variant="ghost" size="lg" onClick={onCancel}>
            Revisar pedido
          </Button>
          <Button type="button" size="lg" className="flex-1" onClick={onConfirm}>
            Entendido, continuar
          </Button>
        </div>
      </div>
    </div>
  );
}
