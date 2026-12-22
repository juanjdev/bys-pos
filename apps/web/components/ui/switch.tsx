'use client';

import * as React from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '@/lib/utils';

// DESIGN.md: brand-600 for "toggles on". Matched to the availability toggle in
// docs/design/screens/admin-menu-y-precios.png.
export function Switch({ className, ...props }: React.ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border border-transparent',
        'transition-colors duration-150 ease-out',
        'data-[state=checked]:bg-brand-600 data-[state=unchecked]:bg-line',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block h-5 w-5 rounded-full bg-surface shadow-selected ring-0',
          'transition-transform duration-150 ease-out',
          'data-[state=checked]:translate-x-[22px] data-[state=unchecked]:translate-x-[3px]',
        )}
      />
    </SwitchPrimitive.Root>
  );
}
