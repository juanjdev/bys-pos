import type { SupabaseClient } from '@supabase/supabase-js';

export interface AdminActor {
  userId: string;
  displayName: string;
}

// Pure enough to test directly with any Supabase client (no session, station, print_agent,
// admin). requireAdmin() (require-admin.ts) is the thin Next wrapper every admin page/layout/
// action calls; it is kept in a separate file because it imports `server-only`, which throws
// outside of Next's build (e.g. under Vitest).
export async function resolveAdminActor(supabase: SupabaseClient): Promise<AdminActor | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: member } = await supabase.from('members').select('role, display_name').eq('user_id', user.id).maybeSingle();
  if (!member || member.role !== 'admin') return null;

  return { userId: user.id, displayName: member.display_name as string };
}
