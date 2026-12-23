'use client';

import * as React from 'react';
import { StatusChip } from '@/components/ui/status-chip';
import type { Status } from '@/lib/status';
import { formatDateCo, formatTimeCo } from '@/lib/format';

export interface HeaderStatusChip {
  key: string;
  label: string;
  status: Status;
}

interface CashierHeaderProps {
  title: string;
  cashierName: string;
  statusChips: HeaderStatusChip[];
}

const STATUS_RANK: Record<Status, number> = { danger: 3, warning: 2, neutral: 1, ok: 0 };

/** The chip that best represents the whole row when it collapses to one at 1024px. */
function worstChip(chips: HeaderStatusChip[]): HeaderStatusChip | null {
  if (chips.length === 0) return null;
  return chips.reduce((worst, chip) => (STATUS_RANK[chip.status] > STATUS_RANK[worst.status] ? chip : worst));
}

/**
 * Screen title, the live "Martes 22 de diciembre · 11:42 a. m. · Marta" line,
 * and the header status chips, which collapse into one at 1024px (DESIGN.md
 * "Spacing, radius, size"). Matched to docs/design/screens/caja-nuevo-pedido.png.
 */
export function CashierHeader({ title, cashierName, statusChips }: CashierHeaderProps) {
  const [now, setNow] = React.useState(() => new Date());

  React.useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const collapsed = worstChip(statusChips);

  return (
    <header className="flex flex-wrap items-start justify-between gap-4 px-8 pt-8">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-title text-foreground">{title}</h1>
        <p className="text-base text-muted-foreground">
          {formatDateCo(now)} · {formatTimeCo(now)} · {cashierName}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {statusChips.map((chip) => (
          <StatusChip key={chip.key} status={chip.status} className="hidden kiosk:inline-flex">
            {chip.label}
          </StatusChip>
        ))}
        {collapsed ? (
          <StatusChip status={collapsed.status} className="inline-flex kiosk:hidden">
            {collapsed.label}
          </StatusChip>
        ) : null}
      </div>
    </header>
  );
}
