import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { supabaseAnonKey, supabaseUrl } from './env';

// Refreshes the Supabase Auth session cookies (station and admin only; cashier PIN sessions
// are our own `cashier_sessions` rows, not Supabase Auth, so they are untouched here).
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl(), supabaseAnonKey(), {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // Validates the session against Supabase Auth and refreshes it if needed. Do not swap this
  // for reading the cookie directly: that would skip the refresh and log people out at random.
  await supabase.auth.getUser();

  return response;
}
