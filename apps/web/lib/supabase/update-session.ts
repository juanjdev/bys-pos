import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import type { User } from '@supabase/supabase-js';
import { supabaseAnonKey, supabaseUrl } from './env';

export interface SessionUpdate {
  response: NextResponse;
  // Whoever is signed in via Supabase Auth (station or admin). Cashier PIN sessions are our own
  // `cashier_sessions` rows, not Supabase Auth, so they never appear here.
  user: User | null;
}

// Refreshes the Supabase Auth session cookies and reports who, if anyone, is signed in, so the
// proxy can redirect unauthenticated requests to /admin/* before any admin page even renders
// (defence in depth; the real guard is requireAdmin() in app/(admin)/layout.tsx).
export async function updateSession(request: NextRequest): Promise<SessionUpdate> {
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
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { response, user };
}
