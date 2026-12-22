'use client';

import { useState } from 'react';
import { addRoundInput, newId, type LineInput } from '@bys/core';
import type { MenuCategory } from '@/data/pos-data-source';
import type { PosDataSource } from '@/data/pos-data-source';
import { PosError } from '@/data/pos-errors';
import { Button } from '@/components/ui/button';
import { MenuGrid } from '@/features/menu/menu-grid';
import { Cart } from './cart';
import { addProductToLines, changeLineQuantity, removeLine } from './lines';

interface AddRoundPanelProps {
  dataSource: PosDataSource;
  cashierSessionId: string;
  orderId: string;
  categories: MenuCategory[];
  online: boolean;
  onDone: () => void;
  onCancel: () => void;
}

// "Agregar" on an open tab: the same menu grid and cart as a new order, but calls add_round
// instead of submit_takeaway/open_tab. Not persisted locally (the tab itself is already safely
// stored server-side; only the not-yet-submitted new-order draft needs step 6's local backup).
export function AddRoundPanel({ dataSource, cashierSessionId, orderId, categories, online, onDone, onCancel }: AddRoundPanelProps) {
  const [lines, setLines] = useState<LineInput[]>([]);
  // One id for this round across retries, so a retry after a lost response returns the same round.
  const [roundId] = useState(() => newId());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setPending(true);
    setError(null);
    try {
      const input = addRoundInput.parse({ orderId, roundId, lines });
      await dataSource.addRound(cashierSessionId, input);
      onDone();
    } catch (err) {
      setError(err instanceof PosError ? err.message : 'No se pudo agregar la ronda. Intenta de nuevo.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-border p-4 lg:flex-row">
      <div className="flex-1">
        <MenuGrid categories={categories} onAddProduct={(product, modifierIds) => setLines((l) => addProductToLines(l, product, modifierIds))} />
      </div>
      <div className="flex w-full flex-col gap-4 lg:w-80">
        <Cart
          lines={lines}
          onRemoveLine={(lineId) => setLines((l) => removeLine(l, lineId))}
          onChangeQuantity={(lineId, quantity) => setLines((l) => changeLineQuantity(l, lineId, quantity))}
        />
        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
        <div className="flex gap-3">
          <Button type="button" variant="ghost" size="lg" onClick={onCancel} disabled={pending}>
            Cancelar
          </Button>
          <Button type="button" size="xl" className="flex-1" disabled={lines.length === 0 || pending || !online} onClick={confirm}>
            {!online ? 'Esperando conexión…' : pending ? 'Enviando…' : 'Enviar ronda a cocina'}
          </Button>
        </div>
      </div>
    </div>
  );
}
