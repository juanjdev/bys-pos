import 'server-only';
import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabaseUrl } from './env';

// Service-role client. Used only for admin_login_attempts (the lockout check runs before
// Supabase Auth is called, so it cannot rely on a user session). Never exposed to the browser.
let client: SupabaseClient | undefined;

export function createAdminClient(): SupabaseClient {
  if (client) return client;

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');

  client = createSupabaseClient(supabaseUrl(), key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
