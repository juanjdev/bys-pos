'use client';

import { useEffect, useState } from 'react';
import { openTabInput, orderTotal, submitTakeawayInput, type MenuChangedDetail, type PaymentInput } from '@bys/core';
import type { MenuCategory } from '@/data/pos-data-source';
import type { PosDataSource } from '@/data/pos-data-source';
import { PosError } from '@/data/pos-errors';
import { Button } from '@/components/ui/button';
import { NumericKeypad } from '@/components/numeric-keypad';
import { PaymentScreen } from '@/features/payments/payment-screen';
import { CashierSidePanel } from '@/features/cashier-shell/cashier-shell';
import { NewOrderScreen } from './new-order-screen';
import { OrderCartPanel } from './order-cart-panel';
import { MenuChangedDialog } from './menu-changed-dialog';
import { addProductToLines, applyMenuChanged, changeLineQuantity } from './lines';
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
      <div className="flex flex-1 flex-col items-center justify-center gap-6 p-6">
        <h2 className="text-2xl font-bold tracking-title text-foreground">Número de mesa</h2>
        <p className="text-3xl font-bold tabular-nums text-foreground" aria-live="polite">
          {tableDigits || '—'}
        </p>
        <NumericKeypad value={tableDigits} onChange={setTableDigits} maxLength={3} tripleZero={false} />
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

  const productQuantities = new Map<string, number>();
  for (const line of draft.lines) {
    productQuantities.set(line.productId, (productQuantities.get(line.productId) ?? 0) + line.quantity);
  }

  const productsWithModifierOptions = new Set<string>();
  for (const category of categories) {
    for (const product of category.products) {
      if (product.modifiers.length > 0) productsWithModifierOptions.add(product.id);
    }
  }

  return (
    <>
      <NewOrderScreen
        categories={categories}
        productQuantities={productQuantities}
        onAddProduct={(product, modifierIds) => setDraft((d) => ({ ...d, lines: addProductToLines(d.lines, product, modifierIds) }))}
      />
      <CashierSidePanel>
        <OrderCartPanel
          lines={draft.lines}
          productsWithModifierOptions={productsWithModifierOptions}
          type={draft.type}
          onTypeChange={(type) => setDraft((d) => ({ ...d, type, tableNumber: type === 'takeaway' ? null : d.tableNumber }))}
          tableNumber={draft.tableNumber}
          onChooseTable={() => setStep('table')}
          onOpenTable={openTab}
          onClear={() => setDraft((d) => ({ ...d, lines: [] }))}
          onChangeQuantity={(lineId, quantity) => setDraft((d) => ({ ...d, lines: changeLineQuantity(d.lines, lineId, quantity) }))}
          onCheckout={() => setStep('payment')}
          pending={pending}
          online={online}
          error={error}
        />
      </CashierSidePanel>
    </>
  );
}
