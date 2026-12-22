import type { SupabaseClient } from '@supabase/supabase-js';
import type { ActiveCashier, PosDataSource, VerifyPinResult } from '../pos-data-source';

export class SupabaseDataSource implements PosDataSource {
  private readonly supabase: SupabaseClient;

  constructor(supabase: SupabaseClient) {
    this.supabase = supabase;
  }

  async listActiveCashiers(): Promise<ActiveCashier[]> {
    const { data, error } = await this.supabase
      .from('cashiers')
      .select('id, name, role')
      .eq('active', true)
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as ActiveCashier[];
  }

  async verifyPin(cashierId: string, pin: string): Promise<VerifyPinResult> {
    const { data, error } = await this.supabase.rpc('verify_pin', { p_cashier_id: cashierId, p_pin: pin });
    if (error) {
      if (error.message === 'pin_locked') return { status: 'locked' };
      throw new Error(error.message);
    }
    if (!data) return { status: 'invalid' };
    return { status: 'ok', cashierSessionId: data as string };
  }

  async endCashierSession(cashierSessionId: string): Promise<void> {
    const { error } = await this.supabase.rpc('end_cashier_session', { p_cashier_session_id: cashierSessionId });
    if (error) throw new Error(error.message);
  }
}
