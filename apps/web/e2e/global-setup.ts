import { createClient } from '@supabase/supabase-js';
import { supabaseEnv } from './fixtures';

const loopbackIps = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

// Every local browser request comes from a loopback IP, so failed logins from earlier runs would
// trip the per-IP lockout. Clear them before each run, and only ever against the local stack.
export default async function globalSetup() {
  const { url, serviceKey } = supabaseEnv();
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') {
    throw new Error('E2E tests only run against the local Supabase stack');
  }

  const service = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await service.from('admin_login_attempts').delete().in('ip', loopbackIps);
  if (error) throw new Error(error.message);
}
