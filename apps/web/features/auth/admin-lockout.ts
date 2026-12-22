import type { SupabaseClient } from '@supabase/supabase-js';

// Supabase's built-in sign-in rate limit counts by IP only, so the admin login needs its own
// lockout per email and per IP. See plan "Auth and security".
export const ADMIN_LOGIN_MAX_FAILURES = 5;
export const ADMIN_LOGIN_WINDOW_MINUTES = 15;

// Checks the lockout and records an in-flight attempt in one database transaction, under
// advisory locks per email and per IP (begin_admin_login in
// supabase/migrations/20261221160300_rpc_auth_cash.sql). That closes the TOCTOU race a plain
// count-then-insert has: concurrent requests for the same email or IP can no longer all slip
// past the limit. Returns the new attempt's id, or null when the email or the IP is already
// locked out; a request refused this way is not recorded, or the window would keep extending
// itself on every retry.
export async function beginAdminLogin(adminClient: SupabaseClient, email: string, ip: string | null): Promise<number | null> {
  const { data, error } = await adminClient.rpc('begin_admin_login', {
    p_email: email,
    p_ip: ip,
    p_max_failures: ADMIN_LOGIN_MAX_FAILURES,
    p_window_minutes: ADMIN_LOGIN_WINDOW_MINUTES,
  });
  if (error) throw new Error(error.message);
  return data as number | null;
}

// Resolves an attempt opened by beginAdminLogin. admin_login_attempts.success starts out null,
// so an attempt left unresolved (the server crashing mid-request, for example) still counts as
// a failure until something resolves it.
export async function finishAdminLogin(adminClient: SupabaseClient, attemptId: number, success: boolean): Promise<void> {
  const { error } = await adminClient.rpc('finish_admin_login', { p_attempt_id: attemptId, p_success: success });
  if (error) throw new Error(error.message);
}
