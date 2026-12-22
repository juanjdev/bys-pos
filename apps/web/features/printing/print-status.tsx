'use client';

import { useEffect, useState } from 'react';
import { newId } from '@bys/core';
import type { PrintJobState, PrintJobStatus } from '@/data/pos-data-source';
import type { PosDataSource } from '@/data/pos-data-source';
import { Button } from '@/components/ui/button';

const STATE_LABELS: Record<PrintJobState, string> = {
  pending: 'En espera',
  printing: 'Imprimiendo',
  printed: 'Impreso',
  failed: 'No se imprimió',
  unknown: 'Verificar impresión',
};

const KIND_LABELS: Record<PrintJobStatus['kind'], string> = {
  kitchen_round: 'Ticket de cocina',
  line_void: 'Anulación de línea',
  order_void: 'Anulación de pedido',
  drawer_kick: 'Apertura de cajón',
  receipt: 'Recibo',
};

interface PrintStatusProps {
  dataSource: PosDataSource;
  cashierSessionId: string;
  orderId: string;
  refreshToken: number;
}

export function PrintStatus({ dataSource, cashierSessionId, orderId, refreshToken }: PrintStatusProps) {
  const [jobs, setJobs] = useState<PrintJobStatus[]>([]);
  const [reprinting, setReprinting] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    dataSource.listPrintJobs([orderId]).then((result) => {
      if (!cancelled) setJobs(result);
    });
    return () => {
      cancelled = true;
    };
  }, [dataSource, orderId, refreshToken]);

  async function reprint(jobId: string) {
    setReprinting(jobId);
    try {
      await dataSource.requestReprint(cashierSessionId, newId(), jobId);
    } finally {
      setReprinting(null);
    }
  }

  if (jobs.length === 0) return <p className="text-muted-foreground p-4">Sin trabajos de impresión todavía.</p>;

  return (
    <ul className="flex flex-col gap-2 p-4">
      {jobs.map((job) => (
        <li key={job.id} className="flex items-center justify-between gap-3 rounded-lg border border-border px-4 py-3">
          <span>
            {KIND_LABELS[job.kind]} {job.reprint ? '(reimpresión)' : ''}: {STATE_LABELS[job.status]}
          </span>
          {job.status === 'failed' || job.status === 'unknown' ? (
            <Button type="button" variant="outline" disabled={reprinting === job.id} onClick={() => reprint(job.id)}>
              {reprinting === job.id ? 'Enviando…' : 'Reimprimir'}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
