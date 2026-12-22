'use client';

import { useEffect, useState } from 'react';
import { newId } from '@bys/core';
import { formatCop } from '@bys/core';
import type { MenuCategory, OpenTabSummary } from '@/data/pos-data-source';
import type { PosDataSource } from '@/data/pos-data-source';
import { PosError } from '@/data/pos-errors';
import { Button } from '@/components/ui/button';
import { AddRoundPanel } from './add-round-panel';
import { VoidLinePanel } from './void-line-panel';

interface TabsListProps {
  dataSource: PosDataSource;
  cashierSessionId: string;
  categories: MenuCategory[];
  refreshToken: number;
  online: boolean;
}

export function TabsList({ dataSource, cashierSessionId, categories, refreshToken, online }: TabsListProps) {
  const [tabs, setTabs] = useState<OpenTabSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingRoundTo, setAddingRoundTo] = useState<string | null>(null);
  const [voidingLine, setVoidingLine] = useState<{ orderId: string; lineId: string; productName: string } | null>(null);
  const [voidPending, setVoidPending] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  async function load() {
    try {
      setTabs(await dataSource.listOpenTabs());
      setError(null);
    } catch (err) {
      setError(err instanceof PosError ? err.message : 'No se pudieron cargar las cuentas abiertas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshToken]);

  async function confirmVoid(reason: string) {
    if (!voidingLine) return;
    setVoidPending(true);
    try {
      await dataSource.voidLine(cashierSessionId, { voidId: newId(), lineId: voidingLine.lineId, reason });
      setVoidingLine(null);
      await load();
    } catch (err) {
      setError(err instanceof PosError ? err.message : 'No se pudo anular la línea.');
    } finally {
      setVoidPending(false);
    }
  }

  if (loading) return <p className="p-4">Cargando cuentas abiertas…</p>;

  return (
    <div className="flex flex-col gap-4 p-4">
      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      {tabs.length === 0 ? <p className="text-muted-foreground">No hay cuentas abiertas.</p> : null}

      {tabs.map((tab) => (
        <div key={tab.orderId} className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-lg font-semibold">Mesa {tab.tableNumber}</p>
              <p className="text-muted-foreground text-sm">
                Pedido {tab.orderNumber} · {tab.rounds.length} ronda{tab.rounds.length === 1 ? '' : 's'}
              </p>
            </div>
            <p className="text-lg font-semibold">{formatCop(tab.total)}</p>
          </div>

          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={() => setExpanded(expanded === tab.orderId ? null : tab.orderId)}>
              {expanded === tab.orderId ? 'Ocultar líneas' : 'Ver líneas'}
            </Button>
            {addingRoundTo === tab.orderId ? null : (
              <Button type="button" size="xl" onClick={() => setAddingRoundTo(tab.orderId)}>
                Agregar
              </Button>
            )}
          </div>

          {expanded === tab.orderId ? (
            <ul className="flex flex-col gap-2">
              {tab.lines.map((line) => (
                <li key={line.id} className="flex flex-col gap-2 rounded-lg border border-border px-4 py-2">
                  <div className="flex items-center justify-between">
                    <span className={line.voided ? 'text-muted-foreground line-through' : ''}>
                      {line.productName}
                      {line.modifiers.length > 0 ? ` (${line.modifiers.join(', ')})` : ''}
                    </span>
                    {line.voided ? (
                      <span className="text-destructive text-sm">Anulada</span>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setVoidingLine({ orderId: tab.orderId, lineId: line.id, productName: line.productName })}
                      >
                        Anular línea
                      </Button>
                    )}
                  </div>
                  {voidingLine?.lineId === line.id ? (
                    <VoidLinePanel
                      productName={line.productName}
                      pending={voidPending}
                      online={online}
                      onConfirm={confirmVoid}
                      onCancel={() => setVoidingLine(null)}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {addingRoundTo === tab.orderId ? (
            <AddRoundPanel
              dataSource={dataSource}
              cashierSessionId={cashierSessionId}
              orderId={tab.orderId}
              categories={categories}
              online={online}
              onCancel={() => setAddingRoundTo(null)}
              onDone={() => {
                setAddingRoundTo(null);
                void load();
              }}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}
