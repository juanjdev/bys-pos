'use client';

import * as React from 'react';
import { Banknote, ChefHat, Monitor, Table2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { AvatarInitials } from '@/components/ui/avatar';

export type CashierRailView = 'caja' | 'mesas' | 'cocina' | 'arqueo';

interface NavItem {
  view: CashierRailView;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

const NAV_ITEMS: NavItem[] = [
  { view: 'caja', label: 'Caja', icon: Monitor },
  { view: 'mesas', label: 'Mesas', icon: Table2 },
  { view: 'cocina', label: 'Cocina', icon: ChefHat },
  { view: 'arqueo', label: 'Arqueo', icon: Banknote },
];

interface CashierRailProps {
  active: CashierRailView;
  onNavigate: (view: CashierRailView) => void;
  /** Open tabs badge on "Mesas" (mustard, DESIGN.md). 0 or less shows no badge. */
  openTabCount: number;
  cashierName: string;
  onSignOut: () => void;
}

/**
 * The 84px green rail (DESIGN.md "Layout"): hat logo, Caja/Mesas/Cocina/Arqueo
 * nav, the cashier's avatar and "Salir" (ends the cashier session -- what the
 * pre-step-2 workspace called "Cambiar cajero"). Matched to the rail in
 * docs/design/screens/caja-nuevo-pedido.png.
 */
export function CashierRail({ active, onNavigate, openTabCount, cashierName, onSignOut }: CashierRailProps) {
  return (
    <aside className="flex w-[84px] shrink-0 flex-col items-center gap-8 bg-brand-900 py-6">
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed, tiny decorative mark, not a photo that needs next/image's optimizer. */}
      <img src="/brand/icon-hat-white.svg" alt="" aria-hidden="true" className="h-8 w-8" />

      <nav className="flex flex-col items-stretch gap-1" aria-label="Secciones de caja">
        {NAV_ITEMS.map(({ view, label, icon: Icon }) => {
          const selected = view === active;
          const badge = view === 'mesas' && openTabCount > 0 ? openTabCount : null;
          return (
            <button
              key={view}
              type="button"
              aria-current={selected ? 'page' : undefined}
              onClick={() => onNavigate(view)}
              className={cn(
                'relative flex flex-col items-center gap-1.5 rounded-lg px-2 py-2.5 text-2xs font-semibold',
                'transition-[background-color,color,transform] duration-150 ease-out active:scale-[0.97]',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-on-dark-muted',
                selected ? 'bg-white/10 text-white' : 'text-on-dark-muted hover:bg-white/5 hover:text-white',
              )}
            >
              {badge ? (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-mustard-500 px-1 text-2xs font-bold tabular-nums text-ink">
                  {badge}
                </span>
              ) : null}
              <Icon className="h-6 w-6" strokeWidth={1.75} />
              {label}
            </button>
          );
        })}
      </nav>

      <div className="mt-auto flex flex-col items-center gap-2">
        <AvatarInitials name={cashierName} size="sm" />
        <button
          type="button"
          onClick={onSignOut}
          className={cn(
            'rounded-md px-2 py-1 text-2xs font-semibold text-on-dark-muted',
            'transition-colors duration-150 ease-out hover:text-white',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-on-dark-muted',
          )}
        >
          Salir
        </button>
      </div>
    </aside>
  );
}
