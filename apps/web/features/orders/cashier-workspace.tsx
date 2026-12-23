'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { SupabaseDataSource } from '@/data/supabase/pos-data-source';
import type { MenuCategory } from '@/data/pos-data-source';
import { PosError } from '@/data/pos-errors';
import { OfflineBanner } from '@/features/printing/offline-banner';
import { usePrinterOffline } from '@/features/printing/use-printer-status';
import { PrintStatus } from '@/features/printing/print-status';
import { OpenCashSessionForm } from '@/features/cash/open-cash-session-form';
import { CashierShell, type CashierRailView, type HeaderStatusChip } from '@/features/cashier-shell/cashier-shell';
import { ArqueoPlaceholder } from '@/features/cashier-shell/arqueo-placeholder';
import { OrderBuilder } from './order-builder';
import { TabsList } from './tabs-list';
import { Queue } from '@/features/kitchen/queue';
import type { CashierSession } from '@/features/auth/cashier-session';
import { Button } from '@/components/ui/button';

interface CashierWorkspaceProps {
  session: CashierSession;
  onChangeCashier: () => void;
}

const VIEW_TITLE: Record<CashierRailView, string> = {
  caja: 'Nuevo pedido',
  mesas: 'Cuentas abiertas',
  cocina: 'Cocina',
  arqueo: 'Arqueo',
};

export function CashierWorkspace({ session, onChangeCashier }: CashierWorkspaceProps) {
  const dataSource = useMemo(() => new SupabaseDataSource(createClient()), []);
  const [cashSessionOpen, setCashSessionOpen] = useState<boolean | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [view, setView] = useState<CashierRailView>('caja');
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [openTabCount, setOpenTabCount] = useState(0);
  // Combines the browser's own online/offline events (fast, synchronous) with the realtime
  // channel's connection state (catches a dead connection the browser still calls "online").
  const [browserOnline, setBrowserOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [realtimeConnected, setRealtimeConnected] = useState(true);
  const online = browserOnline && realtimeConnected;
  const [refreshToken, setRefreshToken] = useState(0);
  const printersOffline = usePrinterOffline(dataSource, refreshToken);

  const loadMenu = useCallback(async () => {
    try {
      setCategories(await dataSource.listMenu());
      setMenuError(null);
    } catch (err) {
      setMenuError(err instanceof PosError ? err.message : 'No se pudo cargar el menú.');
    }
  }, [dataSource]);

  useEffect(() => {
    dataSource.hasOpenCashSession().then(setCashSessionOpen);
  }, [dataSource]);

  useEffect(() => {
    void loadMenu();
  }, [loadMenu]);

  useEffect(() => {
    let cancelled = false;
    // Offline or a failed request keeps the last known count instead of rejecting unhandled.
    dataSource
      .listOpenTabs()
      .then((tabs) => {
        if (!cancelled) setOpenTabCount(tabs.length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [dataSource, refreshToken]);

  useEffect(() => {
    const unsubscribe = dataSource.subscribeToChanges(
      () => setRefreshToken((t) => t + 1),
      (connected) => setRealtimeConnected(connected),
    );
    return unsubscribe;
  }, [dataSource]);

  useEffect(() => {
    function on() {
      setBrowserOnline(true);
    }
    function off() {
      setBrowserOnline(false);
    }
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (cashSessionOpen === null) return null;

  if (!cashSessionOpen) {
    return (
      <OpenCashSessionForm
        dataSource={dataSource}
        cashierSessionId={session.cashierSessionId}
        onOpened={() => setCashSessionOpen(true)}
      />
    );
  }

  const statusChips: HeaderStatusChip[] = [
    { key: 'caja', label: 'Caja abierta', status: 'ok' },
    { key: 'impresoras', label: printersOffline ? 'Impresoras sin conexión' : 'Impresoras', status: printersOffline ? 'danger' : 'ok' },
    { key: 'conexion', label: online ? 'En línea' : 'Sin conexión', status: online ? 'ok' : 'danger' },
  ];

  return (
    <CashierShell
      view={view}
      onNavigate={setView}
      openTabCount={openTabCount}
      cashierName={session.name}
      onSignOut={onChangeCashier}
      title={VIEW_TITLE[view]}
      statusChips={statusChips}
      banner={<OfflineBanner online={online} />}
    >
      {menuError ? (
        <p role="alert" className="px-8 pt-4 text-sm text-destructive">
          {menuError}
        </p>
      ) : null}

      {lastOrderId ? (
        <div className="flex flex-col gap-3 border-b border-line px-8 py-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-foreground">Pedido enviado</h2>
            <Button type="button" variant="ghost" onClick={() => setLastOrderId(null)}>
              Cerrar
            </Button>
          </div>
          <PrintStatus
            dataSource={dataSource}
            cashierSessionId={session.cashierSessionId}
            orderId={lastOrderId}
            refreshToken={refreshToken}
          />
        </div>
      ) : null}

      {view === 'caja' ? (
        <OrderBuilder
          dataSource={dataSource}
          cashierSessionId={session.cashierSessionId}
          categories={categories}
          online={online}
          onTakeawaySubmitted={(orderId) => setLastOrderId(orderId)}
          onTabOpened={() => setView('mesas')}
        />
      ) : null}
      {view === 'mesas' ? (
        <TabsList
          dataSource={dataSource}
          cashierSessionId={session.cashierSessionId}
          categories={categories}
          refreshToken={refreshToken}
          online={online}
        />
      ) : null}
      {view === 'cocina' ? <Queue dataSource={dataSource} cashierSessionId={session.cashierSessionId} refreshToken={refreshToken} /> : null}
      {view === 'arqueo' ? <ArqueoPlaceholder /> : null}
    </CashierShell>
  );
}
