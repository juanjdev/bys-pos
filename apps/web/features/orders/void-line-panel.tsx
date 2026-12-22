'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

const PRESET_REASONS = ['Cliente canceló', 'Pedido equivocado', 'Producto agotado'] as const;

interface VoidLinePanelProps {
  productName: string;
  pending: boolean;
  online: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}

export function VoidLinePanel({ productName, pending, online, onConfirm, onCancel }: VoidLinePanelProps) {
  const [reason, setReason] = useState('');

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-destructive/50 bg-destructive/5 p-4">
      <p className="font-medium">Anular: {productName}</p>
      <div className="flex flex-wrap gap-2">
        {PRESET_REASONS.map((preset) => (
          <Button key={preset} type="button" variant={reason === preset ? 'default' : 'outline'} onClick={() => setReason(preset)}>
            {preset}
          </Button>
        ))}
      </div>
      <input
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Otro motivo"
        className="h-12 rounded-lg border border-border bg-background px-4 text-base"
      />
      <div className="flex gap-3">
        <Button type="button" variant="ghost" size="lg" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        <Button
          type="button"
          variant="danger"
          size="lg"
          disabled={reason.trim() === '' || pending || !online}
          onClick={() => onConfirm(reason.trim())}
        >
          {!online ? 'Esperando conexión…' : pending ? 'Anulando…' : 'Confirmar anulación'}
        </Button>
      </div>
    </div>
  );
}
