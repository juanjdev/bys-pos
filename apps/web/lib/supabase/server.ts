import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { supabaseAnonKey, supabaseUrl } from './env';

// For Server Components, Server Actions and Route Handlers. Reads and writes the session
// through Next's cookie store. Server Components can't set cookies, so a write there is a
// no-op there; the proxy (apps/web/proxy.ts) refreshes the session on every request instead.
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Called from a Server Component: the proxy already refreshes the session.
        }
      },
    },
  });
}
