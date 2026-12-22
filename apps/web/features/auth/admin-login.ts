import type { SupabaseClient } from '@supabase/supabase-js';
import { beginAdminLogin, finishAdminLogin } from './admin-lockout';

export interface AdminLoginDeps {
  // Scoped to the request/response cookies, used to sign in.
  supabase: SupabaseClient;
  // Service-role client, used only to read and write admin_login_attempts.
  adminClient: SupabaseClient;
}

export type AdminLoginResult = { ok: true } | { ok: false; error: string };

const GENERIC_ERROR = 'Correo o contraseña incorrectos.';
const LOCKOUT_ERROR = 'Demasiados intentos fallidos. Intenta de nuevo en unos minutos.';

// Never reveals whether the email exists or belongs to an admin: wrong password, unknown email
// and a correct password on a non-admin account all return the same message.
export async function performAdminLogin(
  { supabase, adminClient }: AdminLoginDeps,
  email: string,
  password: string,
  ip: string | null,
): Promise<AdminLoginResult> {
  const attemptId = await beginAdminLogin(adminClient, email, ip);
  if (attemptId === null) {
    return { ok: false, error: LOCKOUT_ERROR };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error || !data.user) {
      await finishAdminLogin(adminClient, attemptId, false);
      return { ok: false, error: GENERIC_ERROR };
    }

    const { data: member } = await supabase.from('members').select('role').eq('user_id', data.user.id).maybeSingle();
    if (!member || member.role !== 'admin') {
      await supabase.auth.signOut();
      await finishAdminLogin(adminClient, attemptId, false);
      return { ok: false, error: GENERIC_ERROR };
    }

    await finishAdminLogin(adminClient, attemptId, true);
    return { ok: true };
  } catch (err) {
    // The attempt is still in flight (success is null) and would otherwise count as a failure
    // forever; resolve it as failed so the window behaves like any other wrong attempt.
    await finishAdminLogin(adminClient, attemptId, false).catch(() => {});
    throw err;
  }
}
