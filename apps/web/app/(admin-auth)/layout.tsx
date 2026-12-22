// Outside app/(admin)/, so app/(admin)/layout.tsx's requireAdmin() guard never runs here.
export default function AdminAuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-background">{children}</div>;
}
