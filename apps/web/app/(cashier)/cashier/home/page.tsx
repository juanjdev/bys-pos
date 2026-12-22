'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { SupabaseDataSource } from '@/data/supabase/pos-data-source';
import { Button } from '@/components/ui/button';
import { clearCashierSession, getCashierSession, type CashierSession } from '@/features/auth/cashier-session';

// Placeholder cashier home; step 6 fills this with the order builder, tabs and queue.
export default function CashierHomePage() {
  const router = useRouter();
  const [session, setSession] = useState<CashierSession | null>(null);

  useEffect(() => {
    const current = getCashierSession();
    if (!current) {
      router.replace('/cashier');
      return;
    }
    setSession(current);
  }, [router]);

  async function changeCashier() {
    if (!session) return;
    const dataSource = new SupabaseDataSource(createClient());
    try {
      await dataSource.endCashierSession(session.cashierSessionId);
    } finally {
      clearCashierSession();
      router.replace('/cashier');
    }
  }

  if (!session) return null;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 p-6">
      <h1 className="text-2xl font-semibold">Bienvenido, {session.name}</h1>
      <p className="text-muted-foreground">La pantalla de pedidos llega en el siguiente paso.</p>
      <Button type="button" variant="outline" size="lg" onClick={changeCashier}>
        Cambiar cajero
      </Button>
    </div>
  );
}
