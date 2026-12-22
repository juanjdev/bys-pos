import { requireAdmin } from '@/features/auth/require-admin';

// The one place that guards every admin page: Next.js wraps every page.tsx under this route
// group with this layout, so a new page added here is protected automatically. The login page
// lives outside this group (app/(admin-auth)/admin/login) precisely so it is not guarded by it.
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <div className="min-h-screen bg-background">{children}</div>;
}
