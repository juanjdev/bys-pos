import { NextResponse, type NextRequest } from 'next/server';
import { updateSession } from './lib/supabase/update-session';

const ADMIN_LOGIN_PATH = '/admin/login';

export async function proxy(request: NextRequest) {
  const { response, user } = await updateSession(request);

  // Defence in depth: an unauthenticated request never reaches an admin page, before
  // requireAdmin() (app/(admin)/layout.tsx) even runs. This only checks that someone is signed
  // in, not that they are an admin; the role check stays in requireAdmin().
  const { pathname } = request.nextUrl;
  if (pathname.startsWith('/admin') && pathname !== ADMIN_LOGIN_PATH && !user) {
    return NextResponse.redirect(new URL(ADMIN_LOGIN_PATH, request.url));
  }

  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
