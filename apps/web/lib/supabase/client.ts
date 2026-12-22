import { createBrowserClient } from '@supabase/ssr';
import { supabaseAnonKey, supabaseUrl } from './env';

// For Client Components. Session lives in cookies so the server can read it too.
export function createClient() {
  return createBrowserClient(supabaseUrl(), supabaseAnonKey());
}
