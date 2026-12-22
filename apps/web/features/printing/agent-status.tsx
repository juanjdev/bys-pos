'use client';

import { useEffect, useState } from 'react';
import type { PosDataSource } from '@/data/pos-data-source';

const STALE_MS = 45_000;

interface AgentStatusProps {
  dataSource: PosDataSource;
  refreshToken: number;
}

// "Impresora / agente sin conexión" when the latest heartbeat is stale or a printer reports
// online: false. The print agent writes one heartbeat row per location (see
// supabase/migrations/20261221160000_schema.sql: agent_heartbeats.agent_user_id primary key),
// so this only ever has to look at whichever rows RLS lets this station see.
export function AgentStatus({ dataSource, refreshToken }: AgentStatusProps) {
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      const heartbeats = await dataSource.listAgentHeartbeats();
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

  if (!offline) return null;

  return (
    <p role="status" className="rounded-lg bg-destructive/10 px-4 py-2 text-sm text-destructive">
      Impresora / agente sin conexión
    </p>
  );
}
