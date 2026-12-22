import 'server-only';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { resolveAdminActor, type AdminActor } from './resolve-admin-actor';

export type { AdminActor };

// The one guard every admin page/layout/action calls, so stronger checks (e.g. MFA) can be
// added later in this single place.
export async function requireAdmin(): Promise<AdminActor> {
  const supabase = await createClient();
  const actor = await resolveAdminActor(supabase);
  if (!actor) redirect('/admin/login');
  return actor;
}
