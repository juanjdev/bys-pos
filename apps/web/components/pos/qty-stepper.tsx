'use client';

import { Minus, Plus } from 'lucide-react';
import { cn } from '@/lib/utils';

interface QtyStepperProps {
  quantity: number;
  onDecrease: () => void;
  onIncrease: () => void;
  min?: number | undefined;
  max?: number | undefined;
  decreaseLabel?: string;
  increaseLabel?: string;
}

/**
 * 44px minus/plus buttons around a tabular-nums quantity, matched to the cart
 * lines in docs/design/screens/caja-nuevo-pedido.png.
 */
export function QtyStepper({
  quantity,
  onDecrease,
  onIncrease,
  min = 0,
  max = Infinity,
  decreaseLabel = 'Quitar una unidad',
  increaseLabel = 'Agregar una unidad',
}: QtyStepperProps) {
  return (
    <div className="flex items-center gap-2.5">
      <button
        type="button"
        aria-label={decreaseLabel}
        disabled={quantity <= min}
        onClick={onDecrease}
        className={cn(
          'flex h-11 w-11 items-center justify-center rounded-md border border-line bg-surface text-foreground',
          'transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] hover:bg-muted',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'disabled:pointer-events-none disabled:opacity-40',
        )}
      >
        <Minus className="h-4 w-4" strokeWidth={1.75} />
      </button>
      <span className="w-6 text-center text-lg font-bold tabular-nums">{quantity}</span>
      <button
        type="button"
        aria-label={increaseLabel}
        disabled={quantity >= max}
        onClick={onIncrease}
        className={cn(
          'flex h-11 w-11 items-center justify-center rounded-md border border-brand-50 bg-brand-50 text-brand-900',
          'transition-[transform,background-color] duration-150 ease-out active:scale-[0.97] hover:bg-brand-50/70',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'disabled:pointer-events-none disabled:opacity-40',
        )}
      >
        <Plus className="h-4 w-4" strokeWidth={1.75} />
      </button>
    </div>
  );
}
