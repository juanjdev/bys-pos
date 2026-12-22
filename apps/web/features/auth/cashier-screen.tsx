'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { SupabaseDataSource } from '@/data/supabase/pos-data-source';
import type { ActiveCashier } from '@/data/pos-data-source';
import { Button } from '@/components/ui/button';
import { PinKeypad } from './pin-keypad';
import { setCashierSession } from './cashier-session';

const LOCKED_MESSAGE = 'Este cajero quedó bloqueado por varios PIN incorrectos. Espera unos minutos e intenta de nuevo.';
const INVALID_MESSAGE = 'PIN incorrecto';
const UNEXPECTED_MESSAGE = 'No se pudo verificar el PIN. Intenta de nuevo.';

export function CashierScreen({ cashiers }: { cashiers: ActiveCashier[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<ActiveCashier | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submitPin(pin: string) {
    if (!selected) return;
    setPending(true);
    setError(null);
    try {
      const dataSource = new SupabaseDataSource(createClient());
      const result = await dataSource.verifyPin(selected.id, pin);
      if (result.status === 'locked') {
        setError(LOCKED_MESSAGE);
        return;
      }
      if (result.status === 'invalid') {
        setError(INVALID_MESSAGE);
        return;
      }
      setCashierSession({ cashierSessionId: result.cashierSessionId, cashierId: selected.id, name: selected.name });
      router.push('/cashier/home');
    } catch {
      setError(UNEXPECTED_MESSAGE);
    } finally {
      setPending(false);
    }
  }

  if (selected) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-8 p-6">
        <h1 className="text-2xl font-semibold">{selected.name}</h1>
        <PinKeypad onComplete={submitPin} disabled={pending} error={error} />
        <Button
          type="button"
          variant="ghost"
          size="lg"
          onClick={() => {
            setSelected(null);
            setError(null);
          }}
        >
          Elegir otro cajero
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">¿Quién eres?</h1>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {cashiers.map((cashier) => (
          <Button key={cashier.id} type="button" size="lg" onClick={() => setSelected(cashier)}>
            {cashier.name}
          </Button>
        ))}
      </div>
      {cashiers.length === 0 ? <p className="text-muted-foreground">No hay cajeros activos.</p> : null}
    </div>
  );
}
