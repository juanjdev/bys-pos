import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { resolveAdminActor, type AdminActor } from './resolve-admin-actor';

export type { AdminActor };

// The one guard call per request, made by app/(admin)/layout.tsx so every admin page is
// protected without calling this itself. Wrapped in React's cache() so a page that also needs
// the actor (e.g. for a display name) reads the same already-resolved result instead of
// re-querying the database; it is not a second, independent auth check.
export const requireAdmin = cache(async (): Promise<AdminActor> => {
  const supabase = await createClient();
  const actor = await resolveAdminActor(supabase);
  if (!actor) redirect('/admin/login');
  return actor;
});
