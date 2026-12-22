'use client';

import { formatCop, lineTotal, type LineInput } from '@bys/core';
import { Button } from '@/components/ui/button';

interface CartProps {
  lines: LineInput[];
  onRemoveLine: (lineId: string) => void;
  onChangeQuantity: (lineId: string, quantity: number) => void;
}

// The pending order's lines, each already priced (lineTotal from packages/core), used both by
// the new-order builder and by "agregar ronda" on an open tab.
export function Cart({ lines, onRemoveLine, onChangeQuantity }: CartProps) {
  const total = lines.reduce((sum, line) => sum + lineTotal(line), 0);

  if (lines.length === 0) {
    return <p className="text-muted-foreground p-4">Aún no hay productos en el pedido.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {lines.map((line) => (
          <li key={line.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-4 py-3">
            <div className="flex flex-col">
              <span className="font-medium">
                {line.quantity}× {line.productName}
              </span>
              {line.modifiers.length > 0 ? (
                <span className="text-muted-foreground text-sm">{line.modifiers.map((m) => m.modifierName).join(', ')}</span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <span className="font-medium">{formatCop(lineTotal(line))}</span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Quitar una unidad"
                onClick={() => onChangeQuantity(line.id, line.quantity - 1)}
              >
                {'\u2212'}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Agregar una unidad"
                onClick={() => onChangeQuantity(line.id, line.quantity + 1)}
              >
                +
              </Button>
              <Button type="button" variant="ghost" onClick={() => onRemoveLine(line.id)} aria-label="Quitar producto">
                Quitar
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-right text-lg font-semibold">Total: {formatCop(total)}</p>
    </div>
  );
}
