import { printJobPayload } from '@bys/core';
import { sendToPrinter, type PrinterAddress, type SendOptions, type SendResult } from './tcp-printer.ts';
import { renderTicket, type TicketOptions } from './tickets.ts';

export type PrinterName = 'kitchen' | 'cashier';

export interface PrinterConfig extends PrinterAddress {
  statusCheck?: boolean;
}

export interface PrintJob {
  id: string;
  printer: PrinterName;
  payload: unknown;
  reprint: boolean;
}

export interface PrintJobDeps {
  printers: Record<PrinterName, PrinterConfig>;
  ticket: Omit<TicketOptions, 'reprint'>;
  send?: (address: PrinterAddress, data: Uint8Array, options?: SendOptions) => Promise<SendResult>;
  sleep?: (ms: number) => Promise<void>;
  retryDelaysMs?: readonly number[];
}

export type PrintOutcome =
  | { outcome: 'printed'; attempts: number; statusVerified?: boolean; paperNearEnd?: boolean }
  | { outcome: 'failed'; attempts: number; error: string }
  | { outcome: 'unknown'; attempts: number; error: string };

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Retries only while nothing reached the printer and the failure is retryable (a connection
// problem, never a printer status failure). After a write, the job is unknown and only a
// manual reprint (a new job, marked REIMPRESIÓN) sends it again.
export async function runPrintJob(job: PrintJob, deps: PrintJobDeps): Promise<PrintOutcome> {
  const parsed = printJobPayload.safeParse(job.payload);
  if (!parsed.success) return { outcome: 'failed', attempts: 0, error: 'invalid_payload' };

  let data: Uint8Array;
  try {
    data = renderTicket(parsed.data, { ...deps.ticket, reprint: job.reprint });
  } catch (error) {
    return { outcome: 'failed', attempts: 0, error: `render_error: ${(error as Error).message}` };
  }

  const send = deps.send ?? sendToPrinter;
  const sleep = deps.sleep ?? defaultSleep;
  const delays = deps.retryDelaysMs ?? [1000, 3000];
  const address = deps.printers[job.printer];

  for (let attempts = 1; ; attempts++) {
    const result = await send(address, data, { statusCheck: address.statusCheck ?? false });
    if (result.ok) {
      const status = 'statusVerified' in result ? { statusVerified: result.statusVerified, paperNearEnd: result.paperNearEnd } : {};
      return { outcome: 'printed', attempts, ...status };
    }
    if (result.written) return { outcome: 'unknown', attempts, error: result.error };
    if (!result.retryable) return { outcome: 'failed', attempts, error: result.error };

    const delay = delays[attempts - 1];
    if (delay === undefined) return { outcome: 'failed', attempts, error: result.error };
    await sleep(delay);
  }
}
