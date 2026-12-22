// The cashier UI depends on this port, never on Supabase directly (see CLAUDE.md / plan Architecture).
// M1 implements it with SupabaseDataSource (data/supabase/pos-data-source.ts); M2 adds AgentDataSource
// for the offline fallback, without the UI changing.

export interface ActiveCashier {
  id: string;
  name: string;
  role: 'cashier' | 'admin';
}

export type VerifyPinResult =
  | { status: 'ok'; cashierSessionId: string }
  | { status: 'invalid' }
  | { status: 'locked' };

export interface PosDataSource {
  listActiveCashiers(): Promise<ActiveCashier[]>;
  verifyPin(cashierId: string, pin: string): Promise<VerifyPinResult>;
  endCashierSession(cashierSessionId: string): Promise<void>;
}
