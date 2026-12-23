'use client';

import { formatCop } from '@/lib/format';
import { cn } from '@/lib/utils';
import { isQuickCashOptionSelected } from './quick-cash-selection';

export interface QuickCashOption {
  /** null means "Exacto" (the exact total, no rounding). */
  amountCop: number | null;
  label?: string;
}

interface QuickCashButtonsProps {
  options: QuickCashOption[];
  /**
   * The amount picked so far: a specific amount, null for "Exacto", or
   * undefined when nothing has been picked yet (no option renders selected).
   */
  selectedAmountCop: number | null | undefined;
  onSelect: (amountCop: number | null) => void;
}

/**
 * "Exacto / $40.000 / $50.000 / $100.000" row from
 * docs/design/screens/caja-cobrar.png. A single-select group: the selected
 * amount gets a 2 px brand-900 border, brand-50 fill and brand-900 text (DESIGN.md).
 * Supports a "nothing selected" state (selectedAmountCop undefined) for the
 * moment before the cashier has picked one.
 */
export function QuickCashButtons({ options, selectedAmountCop, onSelect }: QuickCashButtonsProps) {
  return (
    <div className="grid grid-cols-4 gap-3" role="group" aria-label="Montos rápidos">
      {options.map((option) => {
        const selected = isQuickCashOptionSelected(option.amountCop, selectedAmountCop);
        return (
          <button
            key={option.label ?? option.amountCop}
            type="button"
            aria-pressed={selected}
            onClick={() => onSelect(option.amountCop)}
            className={cn(
              'flex h-14 items-center justify-center rounded-md px-2 text-base font-bold tabular-nums',
              'transition-[transform,border-color,background-color,color] duration-150 ease-out active:scale-[0.97]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              selected
                ? 'border-2 border-brand-900 bg-brand-50 text-brand-900'
                : 'border border-line bg-surface text-foreground hover:bg-muted',
            )}
          >
            {option.label ?? formatCop(option.amountCop ?? 0)}
          </button>
        );
      })}
    </div>
  );
}
