import * as React from 'react';
import { cn } from '@/lib/utils';
import { STATUS_COLOR, type Status } from '@/lib/status';

export type DotStatus = Status;

interface StatusDotPillProps {
  status: DotStatus;
  children: React.ReactNode;
  className?: string;
}

/**
 * A bare colored dot plus text, no background or border — lighter than
 * StatusChip. Matches the payment-method rows in
 * docs/design/screens/caja-cobrar.png ("Pagos registrados": "● Nequi", "● Efectivo").
 */
export function StatusDotPill({ status, children, className }: StatusDotPillProps) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-base font-medium text-foreground', className)}>
      <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', STATUS_COLOR[status])} />
      {children}
    </span>
  );
}
