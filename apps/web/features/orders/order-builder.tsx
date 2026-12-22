'use client';

import { useEffect, useState } from 'react';
import { formatCop, openTabInput, orderTotal, submitTakeawayInput, type MenuChangedDetail, type PaymentInput } from '@bys/core';
import type { MenuCategory } from '@/data/pos-data-source';
import type { PosDataSource } from '@/data/pos-data-source';
import { PosError } from '@/data/pos-errors';
import { Button } from '@/components/ui/button';
import { NumericKeypad } from '@/components/numeric-keypad';
import { MenuGrid } from '@/features/menu/menu-grid';
import { PaymentScreen } from '@/features/payments/payment-screen';
import { Cart } from './cart';
import { MenuChangedDialog } from './menu-changed-dialog';
import { addProductToLines, applyMenuChanged, changeLineQuantity, removeLine } from './lines';
import { clearDraft, emptyDraft, loadDraft, saveDraft, type OrderDraft } from './draft';

interface OrderBuilderProps {
  dataSource: PosDataSource;
  cashierSessionId: string;
  categories: MenuCategory[];
  online: boolean;
  onTakeawaySubmitted: (orderId: string) => void;
  onTabOpened: () => void;
}

type Step = 'building' | 'table' | 'payment';

export function OrderBuilder({ dataSource, cashierSessionId, categories, online, onTakeawaySubmitted, onTabOpened }: OrderBuilderProps) {
  const [draft, setDraft] = useState<OrderDraft>(() => loadDraft() ?? emptyDraft());
  const [step, setStep] = useState<Step>('building');
  const [tableDigits, setTableDigits] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menuChanged, setMenuChanged] = useState<MenuChangedDetail | null>(null);

  useEffect(() => {
    saveDraft(draft);
  }, [draft]);

  function resetDraft() {
    const next = emptyDraft();
    setDraft(next);
    clearDraft();
    setError(null);
    setStep('building');
  }

  function handleMenuChangedError(err: unknown): boolean {
    if (err instanceof PosError && err.code === 'menu_changed' && err.menuChanged) {
      const detail = err.menuChanged;
      setDraft((current) => ({ ...current, lines: applyMenuChanged(current.lines, detail) }));
      setMenuChanged(detail);
      setStep('building');
      return true;
    }
    return false;
  }

  function describeError(err: unknown): string {
    if (err instanceof PosError) return err.message;
    return 'No se pudo enviar el pedido. Revisa la conexión e intenta de nuevo.';
  }

  async function submitTakeaway(payments: PaymentInput[], cashTendered: number | null) {
    setPending(true);
    setError(null);
    try {
      const input = submitTakeawayInput.parse({ orderId: draft.orderId, roundId: draft.roundId, lines: draft.lines, payments });
      const result = await dataSource.submitTakeaway(cashierSessionId, input, cashTendered ?? undefined);
      onTakeawaySubmitted(result.orderId);
      resetDraft();
    } catch (err) {
      if (!handleMenuChangedError(err)) setError(describeError(err));
    } finally {
      setPending(false);
    }
  }

  async function openTab() {
    if (draft.tableNumber == null) return;
    setPending(true);
    setError(null);
    try {
      const input = openTabInput.parse({
        orderId: draft.orderId,
        roundId: draft.roundId,
        tableNumber: draft.tableNumber,
        lines: draft.lines,
      });
      await dataSource.openTab(cashierSessionId, input);
      onTabOpened();
      resetDraft();
    } catch (err) {
      if (!handleMenuChangedError(err)) setError(describeError(err));
    } finally {
      setPending(false);
    }
  }

  if (menuChanged) {
    return (
      <MenuChangedDialog
        detail={menuChanged}
        onCancel={() => setMenuChanged(null)}
        onConfirm={() => {
          setMenuChanged(null);
          if (draft.lines.length === 0) setStep('building');
          else if (draft.type === 'takeaway') setStep('payment');
          else void openTab();
        }}
      />
    );
  }

  if (step === 'table') {
    return (
      <div className="flex flex-col items-center gap-6 p-6">
        <h2 className="text-xl font-semibold">Número de mesa</h2>
        <p className="text-3xl font-semibold" aria-live="polite">
          {tableDigits || '—'}
        </p>
        <NumericKeypad value={tableDigits} onChange={setTableDigits} maxLength={3} />
        <div className="flex gap-3">
          <Button type="button" variant="ghost" size="lg" onClick={() => setStep('building')}>
            Cancelar
          </Button>
          <Button
            type="button"
            size="lg"
            disabled={tableDigits === '' || Number(tableDigits) < 1}
            onClick={() => {
              setDraft((current) => ({ ...current, tableNumber: Number(tableDigits) }));
              setTableDigits('');
              setStep('building');
            }}
          >
            Confirmar mesa
          </Button>
        </div>
      </div>
    );
  }

  if (step === 'payment') {
    return (
      <PaymentScreen
        total={orderTotal(draft.lines)}
        pending={pending}
        error={error}
        online={online}
        onConfirm={submitTakeaway}
        onCancel={() => setStep('building')}
      />
    );
  }

  const total = orderTotal(draft.lines);

  return (
    <div className="flex flex-col gap-6 p-4 lg:flex-row">
      <div className="flex-1">
        <MenuGrid categories={categories} onAddProduct={(product, modifierIds) => setDraft((d) => ({ ...d, lines: addProductToLines(d.lines, product, modifierIds) }))} />
      </div>
      <div className="flex w-full flex-col gap-4 lg:w-96">
        <div className="flex gap-2">
          <Button
            type="button"
            variant={draft.type === 'takeaway' ? 'default' : 'outline'}
            className="flex-1"
            onClick={() => setDraft((d) => ({ ...d, type: 'takeaway', tableNumber: null }))}
          >
            Para llevar
          </Button>
          <Button
            type="button"
            variant={draft.type === 'dine_in' ? 'default' : 'outline'}
            className="flex-1"
            onClick={() => setDraft((d) => ({ ...d, type: 'dine_in' }))}
          >
            Mesa
          </Button>
        </div>

        {draft.type === 'dine_in' ? (
          <Button type="button" variant="outline" onClick={() => setStep('table')}>
            {draft.tableNumber == null ? 'Elegir mesa' : `Mesa ${draft.tableNumber} (cambiar)`}
          </Button>
        ) : null}

        <Cart
          lines={draft.lines}
          onRemoveLine={(lineId) => setDraft((d) => ({ ...d, lines: removeLine(d.lines, lineId) }))}
          onChangeQuantity={(lineId, quantity) => setDraft((d) => ({ ...d, lines: changeLineQuantity(d.lines, lineId, quantity) }))}
        />

        {error ? (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}

        {draft.type === 'takeaway' ? (
          <Button type="button" size="lg" disabled={draft.lines.length === 0} onClick={() => setStep('payment')}>
            Cobrar ({formatCop(total)})
          </Button>
        ) : (
          <Button
            type="button"
            size="lg"
            disabled={draft.lines.length === 0 || draft.tableNumber == null || pending || !online}
            onClick={openTab}
          >
            {!online ? 'Esperando conexión…' : pending ? 'Abriendo…' : 'Abrir mesa'}
          </Button>
        )}
      </div>
    </div>
  );
}
