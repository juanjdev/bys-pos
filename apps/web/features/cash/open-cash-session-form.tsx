'use client';

import { useState } from 'react';
import { formatCop, newId } from '@bys/core';
import type { PosDataSource } from '@/data/pos-data-source';
import { PosError } from '@/data/pos-errors';
import { Button } from '@/components/ui/button';
import { NumericKeypad } from '@/components/numeric-keypad';

interface OpenCashSessionFormProps {
  dataSource: PosDataSource;
  cashierSessionId: string;
  onOpened: () => void;
}

// Blocks the cashier workspace until a cash session is open (payments need one). The rest of
// the cash session -- movements, the drawer button, the close -- is steps 7-8.
export function OpenCashSessionForm({ dataSource, cashierSessionId, onOpened }: OpenCashSessionFormProps) {
  const [amount, setAmount] = useState('');
  const [sessionId] = useState(() => newId());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function open() {
    setPending(true);
    setError(null);
    try {
      await dataSource.openCashSession(cashierSessionId, sessionId, Number(amount || '0'));
      onOpened();
    } catch (err) {
      if (err instanceof PosError && err.code === 'cash_session_already_open') {
        onOpened();
        return;
      }
      setError(err instanceof PosError ? err.message : 'No se pudo abrir la caja. Intenta de nuevo.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Abre la caja para cobrar</h1>
      <p className="text-muted-foreground">Monto inicial en efectivo</p>
      <p className="text-3xl font-semibold" aria-live="polite">
        {formatCop(Number(amount || '0'))}
      </p>
      <NumericKeypad value={amount} onChange={setAmount} disabled={pending} />
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}
      <Button type="button" size="lg" disabled={pending} onClick={open}>
        {pending ? 'Abriendo…' : 'Abrir caja'}
      </Button>
    </div>
  );
}
