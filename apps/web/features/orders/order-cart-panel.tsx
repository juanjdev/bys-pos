'use client';

import { lineTotal, orderTotal, type LineInput } from '@bys/core';
import { formatCop } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { AnimatedNumber } from '@/components/pos/animated-number';
import { CartLine } from '@/components/pos/cart-line';
import { resolveCartLineNote } from './cart-line-note';
import type { OrderDraft } from './draft';

export type DraftType = OrderDraft['type'];

interface OrderCartPanelProps {
  lines: LineInput[];
  /** Whether each line's product has any modifier options at all (resolveCartLineNote). */
  productsWithModifierOptions: ReadonlySet<string>;
  type: DraftType;
  onTypeChange: (type: DraftType) => void;
  tableNumber: number | null;
  onChooseTable: () => void;
  onOpenTable: () => void;
  onClear: () => void;
  onChangeQuantity: (lineId: string, quantity: number) => void;
  onCheckout: () => void;
  pending: boolean;
  online: boolean;
  error?: string | null;
}

/**
 * The order panel in docs/design/screens/caja-nuevo-pedido.png: 372px (320px
 * at 1024, see the "kiosk" breakpoint in globals.css), title + "Vaciar",
 * Para llevar / Mesa, merged cart lines, footer with the item count and
 * subtotal, the big total, and the primary action.
 *
 * Dine-in has no PNG reference of its own (S5 in the task): "Elegir mesa" /
 * "Mesa N (cambiar)" and "Abrir mesa" are both 44px header-style actions
 * (DESIGN.md "Abrir mesa" is a 44px header action) sitting where the
 * takeaway flow would show nothing extra, instead of a 58px footer button --
 * dine-in opens a tab, it doesn't charge yet.
 */
export function OrderCartPanel({
  lines,
  productsWithModifierOptions,
  type,
  onTypeChange,
  tableNumber,
  onChooseTable,
  onOpenTable,
  onClear,
  onChangeQuantity,
  onCheckout,
  pending,
  online,
  error,
}: OrderCartPanelProps) {
  const total = orderTotal(lines);
  const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const openTableLabel = !online ? 'Esperando conexión…' : pending ? 'Abriendo…' : 'Abrir mesa';

  return (
    <aside className="flex min-h-0 w-[320px] shrink-0 flex-col gap-4 border-l border-line bg-surface p-5 kiosk:w-[372px]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-2xl font-bold tracking-title text-foreground">Pedido nuevo</h2>
        <Button type="button" variant="danger-text" size="default" onClick={onClear} disabled={lines.length === 0}>
          Vaciar
        </Button>
      </div>

      <SegmentedControl
        aria-label="Tipo de pedido"
        variant="equal"
        value={type}
        onChange={(value) => onTypeChange(value as DraftType)}
        options={[
          { value: 'takeaway', label: 'Para llevar' },
          { value: 'dine_in', label: 'Mesa' },
        ]}
      />

      {type === 'dine_in' ? (
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="default" className="flex-1" onClick={onChooseTable}>
            {tableNumber == null ? 'Elegir mesa' : `Mesa ${tableNumber} (cambiar)`}
          </Button>
          <Button
            type="button"
            size="default"
            className="flex-1"
            disabled={tableNumber == null || lines.length === 0 || pending || !online}
            onClick={onOpenTable}
          >
            {openTableLabel}
          </Button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {lines.length === 0 ? (
          <p className="py-6 text-base text-muted-foreground">Aún no hay productos en el pedido.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line-soft">
            {lines.map((line) => (
              <CartLine
                key={line.id}
                name={line.productName}
                modifiers={resolveCartLineNote(
                  line.modifiers.map((m) => m.modifierName),
                  productsWithModifierOptions.has(line.productId),
                )}
                quantity={line.quantity}
                lineTotalCop={lineTotal(line)}
                onDecrease={() => onChangeQuantity(line.id, line.quantity - 1)}
                onIncrease={() => onChangeQuantity(line.id, line.quantity + 1)}
              />
            ))}
          </ul>
        )}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <div className="flex flex-col gap-1 border-t border-line-soft pt-4">
        <div className="flex items-center justify-between text-base text-muted-foreground">
          <span>
            {itemCount} producto{itemCount === 1 ? '' : 's'}
          </span>
          <span className="tabular-nums">{formatCop(total)}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-lg font-bold text-foreground">Total</span>
          <span className="text-5xl font-extrabold tabular-nums tracking-title text-foreground">
            <AnimatedNumber>{formatCop(total)}</AnimatedNumber>
          </span>
        </div>
      </div>

      {type === 'takeaway' ? (
        <Button type="button" size="xl" disabled={lines.length === 0} onClick={onCheckout}>
          Cobrar {formatCop(total)}
        </Button>
      ) : null}
    </aside>
  );
}
