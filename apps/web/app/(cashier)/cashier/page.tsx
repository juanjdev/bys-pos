import { createClient } from '@/lib/supabase/server';
import { SupabaseDataSource } from '@/data/supabase/pos-data-source';
import { StationLoginForm } from '@/features/auth/station-login-form';
import { CashierScreen } from '@/features/auth/cashier-screen';

export default async function CashierPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-8 p-6">
        <h1 className="text-2xl font-semibold">Configuración de la estación</h1>
        <StationLoginForm />
      </div>
    );
  }

  const { data: member } = await supabase.from('members').select('role').eq('user_id', user.id).maybeSingle();

  if (!member || member.role !== 'station') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
        <h1 className="text-2xl font-semibold">Acceso no permitido</h1>
        <p className="text-muted-foreground">Esta pantalla es solo para la estación de caja.</p>
      </div>
    );
  }

  const dataSource = new SupabaseDataSource(supabase);
  const cashiers = await dataSource.listActiveCashiers();

  return <CashierScreen cashiers={cashiers} />;
}
