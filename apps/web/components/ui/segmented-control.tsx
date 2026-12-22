'use client';

import * as React from 'react';
import * as ToggleGroupPrimitive from '@radix-ui/react-toggle-group';
import { cn } from '@/lib/utils';

export interface SegmentedControlOption {
  value: string;
  label: string;
}

interface SegmentedControlProps {
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
  /**
   * "equal": segments share the available width evenly, as in the cart's
   * Para llevar / Mesa toggle. "hug": each segment sizes to its own label, as
   * in the admin's Hoy / Semana / Mes period toggle.
   */
  variant: 'equal' | 'hug';
  disabled?: boolean;
  className?: string;
  'aria-label': string;
}

// A white, bordered, shadowed pill behind the selected segment — the only
// non-modal place DESIGN.md allows a shadow. Both variants are matched to
// docs/design/screens/caja-nuevo-pedido.png ("Para llevar / Mesa", equal)
// and docs/design/screens/admin-resumen-del-dia.png ("Hoy / Semana / Mes",
// hug). The root needs an explicit width (not just "inline-flex"): as a flex
// item of a flex-col parent it would otherwise be stretched by the parent's
// default align-items: stretch, leaving the hug variant's segments bunched on
// the left inside an oversized, mostly-empty track.
export function SegmentedControl({ options, value, onChange, variant, disabled, className, ...props }: SegmentedControlProps) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
      disabled={disabled}
      className={cn('inline-flex items-center gap-1 rounded-full bg-muted p-1', variant === 'equal' ? 'w-full' : 'w-fit', className)}
      {...props}
    >
      {options.map((option) => (
        <ToggleGroupPrimitive.Item
          key={option.value}
          value={option.value}
          className={cn(
            'flex h-11 items-center justify-center rounded-full px-5 text-base font-semibold',
            variant === 'equal' ? 'flex-1' : 'min-w-[112px]',
            'text-muted-foreground transition-[background-color,box-shadow,color] duration-150 ease-out',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            'disabled:pointer-events-none disabled:opacity-50',
            'data-[state=on]:bg-surface data-[state=on]:text-foreground data-[state=on]:shadow-selected',
          )}
        >
          {option.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
