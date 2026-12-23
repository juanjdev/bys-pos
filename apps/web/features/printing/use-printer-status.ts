'use client';

import { useEffect, useState } from 'react';
import type { PosDataSource } from '@/data/pos-data-source';

const STALE_MS = 45_000;

/**
 * True when the print agent's heartbeat is stale or any printer it reports
 * is offline. Drives the "Impresoras" header chip, which says
 * "Impresoras sin conexión" in that case.
 */
export function usePrinterOffline(dataSource: PosDataSource, refreshToken: number): boolean {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      let heartbeats;
      try {
        heartbeats = await dataSource.listAgentHeartbeats();
      } catch {
        // Offline or a failed request: the printers' state can't be confirmed, so show it as not connected.
        if (!cancelled) setOffline(true);
        return;
      }
      if (cancelled) return;
      const stale = heartbeats.length === 0 || heartbeats.every((h) => Date.now() - new Date(h.seenAt).getTime() > STALE_MS);
      const printerDown = heartbeats.some((h) => Object.values(h.printers).some((p) => !p.online));
      setOffline(stale || printerDown);
    }

    void check();
    const id = setInterval(check, 15_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [dataSource, refreshToken]);

  return offline;
}
