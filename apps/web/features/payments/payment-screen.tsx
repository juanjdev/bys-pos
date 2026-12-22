'use client';

import { useMemo, useState } from 'react';
import { cashChange, cashPortion, formatCop, newId, paymentBalance, type PaymentInput, type PaymentMethod } from '@bys/core';
import { Button } from '@/components/ui/button';
import { NumericKeypad } from '@/components/numeric-keypad';

const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
};

interface PaymentScreenProps {
  total: number;
  pending: boolean;
  error: string | null;
  online: boolean;
  onConfirm: (payments: PaymentInput[], cashTendered: number | null) => void;
  onCancel: () => void;
}

// Reusable payment step: accepts several methods until the sum equals the total exactly, then
// asks for the cash tendered (for change) only when at least one payment is cash. Step 6 uses it
// for submit_takeaway; step 7 reuses it as-is for close_tab.
export function PaymentScreen({ total, pending, error, online, onConfirm, onCancel }: PaymentScreenProps) {
  const [payments, setPayments] = useState<PaymentInput[]>([]);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [amount, setAmount] = useState('');
  const [tendered, setTendered] = useState('');

  const balance = paymentBalance(total, payments);
  const hasCash = payments.some((p) => p.method === 'cash');
  const cashDue = cashPortion(payments);
  const tenderedAmount = Number(tendered || '0');
  const change = hasCash && tenderedAmount >= cashDue ? cashChange(cashDue, tenderedAmount) : null;
  const readyToConfirm = balance === 0 && (!hasCash || (tendered !== '' && tenderedAmount >= cashDue));

  const amountValue = Number(amount || '0');

  function addPayment() {
    if (!method || amountValue <= 0) return;
    setPayments((current) => [...current, { id: newId(), method, amount: amountValue }]);
    setMethod(null);
    setAmount('');
  }

  function removePayment(id: string) {
    setPayments((current) => current.filter((p) => p.id !== id));
  }

  function confirm() {
    if (!readyToConfirm || pending) return;
    onConfirm(payments, hasCash ? tenderedAmount : null);
  }

  const methods = useMemo(() => Object.keys(METHOD_LABELS) as PaymentMethod[], []);

  return (
    <div className="flex w-full max-w-md flex-col gap-6 p-6">
      <h2 className="text-xl font-semibold">Total: {formatCop(total)}</h2>

      <ul className="flex flex-col gap-2">
        {payments.map((payment) => (
          <li key={payment.id} className="flex items-center justify-between rounded-lg border border-border px-4 py-2">
            <span>
              {METHOD_LABELS[payment.method]}: {formatCop(payment.amount)}
            </span>
            <Button type="button" variant="ghost" size="default" onClick={() => removePayment(payment.id)} aria-label="Quitar pago">
              Quitar
            </Button>
          </li>
        ))}
      </ul>

      <p className="text-lg font-medium" role="status">
        {balance > 0 ? `Faltan ${formatCop(balance)}` : balance < 0 ? `Sobran ${formatCop(-balance)}` : 'Pago completo'}
      </p>

      {balance !== 0 ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap gap-2">
            {methods.map((m) => (
              <Button key={m} type="button" variant={method === m ? 'default' : 'outline'} onClick={() => setMethod(m)}>
                {METHOD_LABELS[m]}
              </Button>
            ))}
          </div>
          {method ? (
            <div className="flex flex-col items-center gap-3">
              <p className="text-2xl font-semibold" aria-live="polite">
                {formatCop(amountValue)}
              </p>
              <NumericKeypad value={amount} onChange={setAmount} />
              <Button type="button" size="lg" disabled={amountValue <= 0} onClick={addPayment}>
                Agregar pago
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {balance === 0 && hasCash ? (
        <div className="flex flex-col items-center gap-3">
          <p className="font-medium">Efectivo recibido (de {formatCop(cashDue)} en efectivo)</p>
          <p className="text-2xl font-semibold" aria-live="polite">
            {formatCop(tenderedAmount)}
          </p>
          <NumericKeypad value={tendered} onChange={setTendered} />
          {change !== null ? <p className="text-lg">Cambio: {formatCop(change)}</p> : null}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-destructive text-sm">
          {error}
        </p>
      ) : null}

      <div className="flex gap-3">
        <Button type="button" variant="ghost" size="lg" onClick={onCancel} disabled={pending}>
          Cancelar
        </Button>
        <Button type="button" size="lg" className="flex-1" disabled={!readyToConfirm || pending || !online} onClick={confirm}>
          {!online ? 'Esperando conexión…' : pending ? 'Enviando…' : 'Confirmar pago'}
        </Button>
      </div>
    </div>
  );
}
