'use client';

import { useEffect, useState } from 'react';
import type { KitchenQueueRound } from '@/data/pos-data-source';
import type { PosDataSource } from '@/data/pos-data-source';
import { PosError } from '@/data/pos-errors';
import { Button } from '@/components/ui/button';

interface QueueProps {
  dataSource: PosDataSource;
  cashierSessionId: string;
  refreshToken: number;
}

function elapsedLabel(createdAt: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return `${seconds} s`;
  return `${minutes} min`;
}

// Rounds en_cocina (no "entregado" event), oldest first, with elapsed time ticking every second
// client-side. Live updates come from the shared realtime subscription (refreshToken), with a
// one-second ticker only for the elapsed-time display.
export function Queue({ dataSource, cashierSessionId, refreshToken }: QueueProps) {
  const [rounds, setRounds] = useState<KitchenQueueRound[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  async function load() {
    try {
      setRounds(await dataSource.listKitchenQueue());
      setError(null);
    } catch (err) {
      setError(err instanceof PosError ? err.message : 'No se pudo cargar la cocina.');
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshToken]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  async function deliver(roundId: string) {
    try {
      await dataSource.markRoundDelivered(cashierSessionId, roundId);
      setRounds((current) => current.filter((r) => r.roundId !== roundId));
    } catch (err) {
      setError(err instanceof PosError ? err.message : 'No se pudo marcar como entregado.');
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      {rounds.length === 0 ? <p className="text-muted-foreground">No hay rondas en cocina.</p> : null}

      {rounds.map((round) => (
        <div key={round.roundId} className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
          <div>
            <p className="font-semibold">
              Pedido {round.orderNumber} · {round.tableNumber != null ? `Mesa ${round.tableNumber}` : 'Para llevar'} · Ronda{' '}
              {round.roundNo}
            </p>
            <p className="text-muted-foreground text-sm">{elapsedLabel(round.createdAt, now)}</p>
            <ul className="text-sm">
              {round.lines.map((line, index) => (
                <li key={index}>
                  {line.quantity}× {line.productName}
                  {line.modifiers.length > 0 ? ` (${line.modifiers.join(', ')})` : ''}
                </li>
              ))}
            </ul>
          </div>
          <Button type="button" size="lg" onClick={() => deliver(round.roundId)}>
            Entregado
          </Button>
        </div>
      ))}
    </div>
  );
}
