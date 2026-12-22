import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeText } from './escpos.ts';
import { closedPort, startFakePrinter } from './fake-printer.test-helper.ts';
import { runPrintJob, type PrintJobDeps } from './jobs.ts';
import type { SendResult } from './tcp-printer.ts';

const payload = {
  kind: 'kitchen_round',
  orderNumber: '7',
  orderType: 'takeaway',
  tableNumber: null,
  roundNo: 1,
  createdAt: '2026-12-21T18:30:00.000Z',
  lines: [{ quantity: 1, productName: 'Salchipapa', modifiers: [] }],
};
const job = { id: 'job-1', printer: 'kitchen' as const, payload, reprint: false };
// Far larger than any loopback socket buffer, so a printer that never reads and resets after
// a delay always catches our write still in flight, instead of racing it.
const bigPayload = { ...payload, lines: [{ quantity: 1, productName: 'X'.repeat(20_000_000), modifiers: [] }] };
const bigJob = { ...job, payload: bigPayload };
const address = { host: '127.0.0.1', port: 9100 };

async function waitForBytes(getBytes: () => Uint8Array, expectedLength: number): Promise<Uint8Array> {
  const deadline = Date.now() + 2000;
  for (;;) {
    const bytes = getBytes();
    if (bytes.length >= expectedLength) return bytes;
    if (Date.now() > deadline) return bytes;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}
const refused: SendResult = { ok: false, written: false, bytesWritten: 0, error: 'ECONNREFUSED', retryable: true };
const dropped: SendResult = { ok: false, written: true, bytesWritten: 120, error: 'ECONNRESET', retryable: false };
const paperOut: SendResult = { ok: false, written: false, bytesWritten: 0, error: 'paper_out', retryable: false };
const printed: SendResult = { ok: true, bytesWritten: 120 };

function deps(results: SendResult[], overrides: Partial<PrintJobDeps> = {}) {
  const send = vi.fn(async () => results.shift() ?? printed);
  const sleep = vi.fn(async () => {});
  const all: PrintJobDeps = {
    send,
    sleep,
    printers: { kitchen: address, cashier: address },
    ticket: { codePage: 'cp858', columns: 48, businessName: 'BUENAS Y SANTAS' },
    retryDelaysMs: [1000, 3000],
    ...overrides,
  };
  return { all, send, sleep };
}

let printer: Awaited<ReturnType<typeof startFakePrinter>> | undefined;

afterEach(async () => {
  await printer?.close();
  printer = undefined;
});

describe('runPrintJob', () => {
  it('prints on the first try', async () => {
    const { all, send } = deps([printed]);

    expect(await runPrintJob(job, all)).toEqual({ outcome: 'printed', attempts: 1 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('retries automatically while nothing reached the printer', async () => {
    const { all, send, sleep } = deps([refused, refused, printed]);

    expect(await runPrintJob(job, all)).toEqual({ outcome: 'printed', attempts: 3 });
    expect(send).toHaveBeenCalledTimes(3);
    expect(sleep.mock.calls).toEqual([[1000], [3000]]);
  });

  it('gives up as failed when the printer never accepts the job', async () => {
    const { all, send } = deps([refused, refused, refused, refused]);

    expect(await runPrintJob(job, all)).toEqual({ outcome: 'failed', attempts: 3, error: 'ECONNREFUSED' });
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('never retries once bytes were written: the job is unknown', async () => {
    const { all, send } = deps([dropped, printed]);

    expect(await runPrintJob(job, all)).toEqual({ outcome: 'unknown', attempts: 1, error: 'ECONNRESET' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('ends as failed immediately on a non-retryable failure before any write, such as a printer status check', async () => {
    const { all, send, sleep } = deps([paperOut, printed]);

    expect(await runPrintJob(job, all)).toEqual({ outcome: 'failed', attempts: 1, error: 'paper_out' });
    expect(send).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('passes each printer statusCheck setting through to send', async () => {
    const kitchen = { ...address, statusCheck: true };
    const { all, send } = deps([printed], { printers: { kitchen, cashier: address } });

    await runPrintJob(job, all);

    expect(send).toHaveBeenCalledWith(kitchen, expect.anything(), { statusCheck: true });
  });

  it('reports statusVerified and paperNearEnd when the send result carries them', async () => {
    const verified: SendResult = { ok: true, bytesWritten: 120, statusVerified: true, paperNearEnd: true };
    const { all } = deps([verified]);

    expect(await runPrintJob(job, all)).toEqual({ outcome: 'printed', attempts: 1, statusVerified: true, paperNearEnd: true });
  });

  it('fails without sending when the payload is invalid', async () => {
    const { all, send } = deps([printed]);

    const result = await runPrintJob({ ...job, payload: { kind: 'kitchen_round' } }, all);

    expect(result).toMatchObject({ outcome: 'failed', attempts: 0, error: 'invalid_payload' });
    expect(send).not.toHaveBeenCalled();
  });

  it('sends reprints with the REIMPRESIÓN header to the right printer', async () => {
    const cashier = { host: '10.0.0.20', port: 9100 };
    const { all, send } = deps([printed], { printers: { kitchen: address, cashier } });

    await runPrintJob({ ...job, printer: 'cashier', reprint: true }, all);

    const [target, bytes] = send.mock.calls[0] as unknown as [typeof cashier, Uint8Array];
    expect(target).toEqual(cashier);
    expect(decodeText(bytes, 'cp858')).toContain('REIMPRESIÓN');
  });

  describe('against a fake printer', () => {
    it('prints the ticket bytes', async () => {
      printer = await startFakePrinter();
      const { all } = deps([], { printers: { kitchen: printer.address, cashier: printer.address } });
      const { send: _ignored, ...real } = all;

      const result = await runPrintJob(job, real);

      expect(result.outcome).toBe('printed');
      const bytes = await waitForBytes(printer.bytes, 1);
      expect(decodeText(bytes, 'cp858')).toContain('1 x Salchipapa');
    });

    it('marks the job unknown, without retrying or crashing, when the printer dies after the write', async () => {
      printer = await startFakePrinter('reset-after-delay');
      const { all, sleep } = deps([], { printers: { kitchen: printer.address, cashier: printer.address } });
      const { send: _ignored, ...real } = all;

      const result = await runPrintJob(bigJob, real);

      expect(result).toMatchObject({ outcome: 'unknown', attempts: 1 });
      expect(printer.connections()).toBe(1);
      expect(sleep).not.toHaveBeenCalled();
    });

    it('retries and then fails when the printer is off', async () => {
      const off = await closedPort();
      const { all, sleep } = deps([], { printers: { kitchen: off, cashier: off } });
      const { send: _ignored, ...real } = all;

      expect(await runPrintJob(job, real)).toMatchObject({ outcome: 'failed', attempts: 3, error: 'ECONNREFUSED' });
      expect(sleep).toHaveBeenCalledTimes(2);
    });
  });
});
