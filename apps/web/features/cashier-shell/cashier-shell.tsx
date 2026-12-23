'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { CashierRail, type CashierRailView } from './cashier-rail';
import { CashierHeader, type HeaderStatusChip } from './cashier-header';

export type { CashierRailView } from './cashier-rail';
export type { HeaderStatusChip } from './cashier-header';

interface CashierShellProps {
  view: CashierRailView;
  onNavigate: (view: CashierRailView) => void;
  openTabCount: number;
  cashierName: string;
  onSignOut: () => void;
  title: string;
  statusChips: HeaderStatusChip[];
  /** Rendered above the header and the side panel, full width (outside the rail). */
  banner?: React.ReactNode;
  children: React.ReactNode;
}

// The side panel (the order/detail panel DESIGN.md's "Layout" describes) runs the full content
// height, alongside the header rather than below it -- its own title aligns with the screen
// title. A screen reaches it with <CashierSidePanel>, which portals into the slot this context
// points at, so panel state (e.g. the order draft) can still live with the screen that owns it
// instead of being lifted up to the shell.
const SidePanelSlotContext = React.createContext<HTMLDivElement | null>(null);

export function CashierSidePanel({ children }: { children: React.ReactNode }) {
  const slot = React.useContext(SidePanelSlotContext);
  if (!slot) return null;
  return createPortal(children, slot);
}

/**
 * The cashier shell: rail + header + content area + side panel (DESIGN.md
 * "Layout"). Every cashier screen (Nuevo pedido now; Cuentas abiertas, Cocina
 * and Arqueo as they're restyled) renders inside this.
 */
export function CashierShell({
  view,
  onNavigate,
  openTabCount,
  cashierName,
  onSignOut,
  title,
  statusChips,
  banner,
  children,
}: CashierShellProps) {
  const [sidePanelSlot, setSidePanelSlot] = React.useState<HTMLDivElement | null>(null);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <CashierRail active={view} onNavigate={onNavigate} openTabCount={openTabCount} cashierName={cashierName} onSignOut={onSignOut} />
      <div className="flex min-h-0 flex-1 flex-col">
        {banner}
        <SidePanelSlotContext.Provider value={sidePanelSlot}>
          <div className="flex min-h-0 flex-1 flex-row">
            <div className="flex min-h-0 flex-1 flex-col">
              <CashierHeader title={title} cashierName={cashierName} statusChips={statusChips} />
              <main className="flex min-h-0 flex-1 flex-col">{children}</main>
            </div>
            {/* display:contents: this element itself is not a layout box, so whatever portals
                into it (an <aside>) becomes a direct flex item of the row above, full height. */}
            <div ref={setSidePanelSlot} className="contents" />
          </div>
        </SidePanelSlotContext.Provider>
      </div>
    </div>
  );
}
