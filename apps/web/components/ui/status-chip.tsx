import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';
import { STATUS_COLOR, type Status } from '@/lib/status';

// "subtle" (default) is a white pill with a colored dot, used for header
// status chips ("Caja abierta", "Impresoras", "En línea"). "solid" is a filled
// chip with white text, used for the late kitchen timer ("filled wine chip,
// white text" past the 15 minute threshold). The color itself comes from
// STATUS_COLOR (lib/status.ts), shared with StatusDotPill.
const chipVariants = cva('inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-semibold', {
  variants: {
    tone: {
      subtle: 'border border-line bg-surface text-foreground',
      solid: 'border border-transparent text-white',
    },
  },
  defaultVariants: {
    tone: 'subtle',
  },
});

export interface StatusChipProps extends VariantProps<typeof chipVariants> {
  status?: Status;
  children: React.ReactNode;
  className?: string;
}

export function StatusChip({ status = 'neutral', tone = 'subtle', children, className }: StatusChipProps) {
  const resolvedTone = tone ?? 'subtle';
  return (
    <span className={cn(chipVariants({ tone: resolvedTone }), resolvedTone === 'solid' && STATUS_COLOR[status], className)}>
      {resolvedTone === 'subtle' ? <span className={cn('h-2 w-2 shrink-0 rounded-full', STATUS_COLOR[status])} /> : null}
      {children}
    </span>
  );
}
