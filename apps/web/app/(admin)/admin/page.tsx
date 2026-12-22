import { requireAdmin } from '@/features/auth/require-admin';
import { signOutAdmin } from '@/features/auth/sign-out-action';
import { Button } from '@/components/ui/button';

// Placeholder admin dashboard; steps 8-9 fill this with cash closes, menu and orders. The guard
// itself lives in app/(admin)/layout.tsx; this call reuses that same cached result for the
// actor's display name, it does not re-check the session.
export default async function AdminDashboardPage() {
  const actor = await requireAdmin();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 p-6">
      <h1 className="text-2xl font-semibold">Hola, {actor.displayName}</h1>
      <p className="text-muted-foreground">El panel de administración llega en los siguientes pasos.</p>
      <form action={signOutAdmin}>
        <Button type="submit" variant="outline" size="lg">
          Cerrar sesión
        </Button>
      </form>
    </div>
  );
}
