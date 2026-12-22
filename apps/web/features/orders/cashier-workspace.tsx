'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { SupabaseDataSource } from '@/data/supabase/pos-data-source';
import type { MenuCategory } from '@/data/pos-data-source';
import { PosError } from '@/data/pos-errors';
import { Button } from '@/components/ui/button';
import { OfflineBanner } from '@/features/printing/offline-banner';
import { AgentStatus } from '@/features/printing/agent-status';
import { PrintStatus } from '@/features/printing/print-status';
import { OpenCashSessionForm } from '@/features/cash/open-cash-session-form';
import { OrderBuilder } from './order-builder';
import { TabsList } from './tabs-list';
import { Queue } from '@/features/kitchen/queue';
import type { CashierSession } from '@/features/auth/cashier-session';

interface CashierWorkspaceProps {
  session: CashierSession;
  onChangeCashier: () => void;
}

type View = 'order' | 'tabs' | 'queue';

export function CashierWorkspace({ session, onChangeCashier }: CashierWorkspaceProps) {
  const dataSource = useMemo(() => new SupabaseDataSource(createClient()), []);
  const [cashSessionOpen, setCashSessionOpen] = useState<boolean | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [view, setView] = useState<View>('order');
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  // Combines the browser's own online/offline events (fast, synchronous) with the realtime
  // channel's connection state (catches a dead connection the browser still calls "online").
  const [browserOnline, setBrowserOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [realtimeConnected, setRealtimeConnected] = useState(true);
  const online = browserOnline && realtimeConnected;
  const [refreshToken, setRefreshToken] = useState(0);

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

  return (
    <div className="flex min-h-screen flex-col">
      <OfflineBanner online={online} />
      <header className="flex items-center justify-between gap-4 border-b border-border p-4">
        <div className="flex items-center gap-4">
          <h1 className="text-lg font-semibold">Bienvenido, {session.name}</h1>
          <AgentStatus dataSource={dataSource} refreshToken={refreshToken} />
        </div>
        <nav className="flex gap-2">
          <Button type="button" variant={view === 'order' ? 'default' : 'outline'} onClick={() => setView('order')}>
            Nuevo pedido
          </Button>
          <Button type="button" variant={view === 'tabs' ? 'default' : 'outline'} onClick={() => setView('tabs')}>
            Cuentas abiertas
          </Button>
          <Button type="button" variant={view === 'queue' ? 'default' : 'outline'} onClick={() => setView('queue')}>
            Cocina
          </Button>
          <Button type="button" variant="ghost" onClick={onChangeCashier}>
            Cambiar cajero
          </Button>
        </nav>
      </header>

      {menuError ? (
        <p role="alert" className="text-destructive p-4 text-sm">
          {menuError}
        </p>
      ) : null}

      {lastOrderId ? (
        <div className="flex flex-col gap-3 border-b border-border p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold">Pedido enviado</h2>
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

      <main className="flex-1">
        {view === 'order' ? (
          <OrderBuilder
            dataSource={dataSource}
            cashierSessionId={session.cashierSessionId}
            categories={categories}
            online={online}
            onTakeawaySubmitted={(orderId) => setLastOrderId(orderId)}
            onTabOpened={() => setView('tabs')}
          />
        ) : null}
        {view === 'tabs' ? (
          <TabsList
            dataSource={dataSource}
            cashierSessionId={session.cashierSessionId}
            categories={categories}
            refreshToken={refreshToken}
            online={online}
          />
        ) : null}
        {view === 'queue' ? <Queue dataSource={dataSource} cashierSessionId={session.cashierSessionId} refreshToken={refreshToken} /> : null}
      </main>
    </div>
  );
}
