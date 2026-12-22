import * as React from 'react';
import { cn } from '@/lib/utils';

interface KpiCardProps {
  label: string;
  value: string;
  /** e.g. "+12% vs. ayer". Color follows deltaTone. */
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
  className?: string;
}

const DELTA_TONE: Record<NonNullable<KpiCardProps['deltaTone']>, string> = {
  positive: 'text-brand-600',
  negative: 'text-destructive',
  neutral: 'text-muted-foreground',
};

/**
 * White card, 1px warm border, no shadow (DESIGN.md anti-slop). Matched to the
 * KPI row in docs/design/screens/admin-resumen-del-dia.png.
 */
export function KpiCard({ label, value, delta, deltaTone = 'neutral', className }: KpiCardProps) {
  return (
    <div className={cn('flex flex-col gap-2 rounded-xl border border-line bg-surface p-5', className)}>
      <span className="text-sm font-semibold text-muted-foreground">{label}</span>
      <span className="text-5xl font-extrabold tabular-nums tracking-title text-foreground">{value}</span>
      {delta ? <span className={cn('text-sm font-semibold', DELTA_TONE[deltaTone])}>{delta}</span> : null}
    </div>
  );
}
