'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { SupabaseDataSource } from '@/data/supabase/pos-data-source';
import { clearCashierSession, getCashierSession, type CashierSession } from '@/features/auth/cashier-session';
import { CashierWorkspace } from '@/features/orders/cashier-workspace';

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

  return <CashierWorkspace session={session} onChangeCashier={changeCashier} />;
}
