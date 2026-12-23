'use client';

import * as React from 'react';
import { formatCop } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { FoodIconProps } from '@/components/icons';

interface ProductTileProps {
  name: string;
  priceCop: number;
  /** Secondary label next to the price, e.g. "Papas opc." or "Empanada". */
  note?: string | undefined;
  icon: React.ComponentType<FoodIconProps>;
  tint: string;
  iconColor: string;
  quantity?: number | undefined;
  disabled?: boolean;
  disabledReason?: string;
  onClick?: () => void;
}

/**
 * Matched to the product grid in docs/design/screens/caja-nuevo-pedido.png:
 * tinted icon tile, name up to two lines, price + note row, and a dark
 * quantity badge pinned to the top-right corner when the product is in the cart.
 */
export function ProductTile({
  name,
  priceCop,
  note,
  icon: Icon,
  tint,
  iconColor,
  quantity,
  disabled,
  disabledReason,
  onClick,
}: ProductTileProps) {
  return (
    <div className="flex h-full flex-col gap-1">
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={cn(
          'relative flex h-full w-full flex-col items-start gap-3 rounded-xl border border-line bg-surface p-4 text-left',
          'transition-[transform,border-color] duration-150 ease-out active:scale-[0.97] hover:border-brand-600/40',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'disabled:pointer-events-none disabled:opacity-50',
        )}
      >
        {quantity ? (
          <span className="absolute right-3 top-3 flex h-7 min-w-7 items-center justify-center rounded-full bg-primary px-1.5 text-sm font-bold tabular-nums text-primary-foreground">
            {quantity}
          </span>
        ) : null}
        <span className="flex h-14 w-14 items-center justify-center rounded-lg" style={{ backgroundColor: tint }}>
          <Icon size={28} style={{ color: iconColor }} />
        </span>
        <span className="line-clamp-2 text-base font-bold leading-snug text-foreground">{name}</span>
        {/* mt-auto pins the price row to the bottom regardless of whether the name above took
            one or two lines, so every tile in a grid row ends at the same height (the grid's
            default align-items: stretch already makes every tile fill its row). */}
        <span className="mt-auto flex w-full flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <span className="text-base font-bold tabular-nums text-brand-600">{formatCop(priceCop)}</span>
          {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
        </span>
      </button>
      {disabled && disabledReason ? <p className="px-1 text-xs text-muted-foreground">{disabledReason}</p> : null}
    </div>
  );
}
