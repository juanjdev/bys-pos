'use client';

interface OfflineBannerProps {
  online: boolean;
}

// Driven by the realtime connection state (see cashier-workspace.tsx: subscribeToChanges's
// onConnectionChange) and the browser's own online/offline events.
export function OfflineBanner({ online }: OfflineBannerProps) {
  if (online) return null;

  return (
    <p role="status" className="bg-destructive px-4 py-2 text-center text-sm font-medium text-primary-foreground">
      Sin conexión. El pedido se guarda en este equipo; los botones de enviar esperan a que vuelva la conexión.
    </p>
  );
}
