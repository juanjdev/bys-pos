'use client';

import { formatCop } from '@/lib/format';
import { cn } from '@/lib/utils';
import { AnimatedNumber } from './animated-number';
import { QtyStepper } from './qty-stepper';

interface CartLineProps {
  name: string;
  /**
   * Already-resolved modifier text: the chosen options joined ("Con papas ·
   * Sin cebolla"), "Sin cambios" when the product has options but none were
   * chosen, or undefined when the product has no modifier options at all --
   * in that last case this renders no note line (see
   * features/orders/cart-line-note.ts, which the caller uses to tell the
   * three apart).
   */
  modifiers?: string | undefined;
  quantity: number;
  lineTotalCop: number;
  onDecrease: () => void;
  onIncrease: () => void;
  min?: number;
  max?: number;
}

/**
 * One line in the order cart: name + modifiers on the left, quantity stepper
 * and line total on the right. Matched to the "Pedido #0148" panel in
 * docs/design/screens/caja-nuevo-pedido.png.
 */
export function CartLine({ name, modifiers, quantity, lineTotalCop, onDecrease, onIncrease, min = 0, max }: CartLineProps) {
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 break-words text-base font-bold leading-snug text-foreground">{name}</span>
        <span className="shrink-0 text-base font-bold tabular-nums text-foreground">
          <AnimatedNumber>{formatCop(lineTotalCop)}</AnimatedNumber>
        </span>
      </div>
      <div className={cn('flex items-center gap-3', modifiers != null ? 'justify-between' : 'justify-end')}>
        {modifiers != null ? <span className="min-w-0 break-words text-sm text-muted-foreground">{modifiers}</span> : null}
        <QtyStepper quantity={quantity} onDecrease={onDecrease} onIncrease={onIncrease} min={min} max={max} />
      </div>
    </li>
  );
}
