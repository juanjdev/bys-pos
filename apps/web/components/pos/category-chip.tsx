'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

interface CategoryChipProps {
  label: string;
  /** Category dot color (CSS color value). Omitted for the "Todo" chip. */
  color?: string;
  selected?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * Matched to the category row in docs/design/screens/caja-nuevo-pedido.png:
 * every chip, including "Todo", becomes a solid brand-900 pill with white text
 * when selected; a category chip also keeps its color dot on top of that fill.
 */
export function CategoryChip({ label, color, selected, onClick, className }: CategoryChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        'inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-base font-semibold',
        'transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        selected ? 'border-primary bg-primary text-primary-foreground' : 'border-line bg-surface text-foreground hover:bg-muted',
        className,
      )}
    >
      {color ? <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} /> : null}
      {label}
    </button>
  );
}
