import { AdminLoginForm } from '@/features/auth/admin-login-form';

export default function AdminLoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-8 p-6">
      <h1 className="text-2xl font-semibold">Administración</h1>
      <AdminLoginForm />
    </div>
  );
}
