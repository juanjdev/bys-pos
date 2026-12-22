import { afterEach, describe, expect, it } from 'vitest';
import { closedPort, startFakePrinter } from './fake-printer.test-helper.ts';
import { sendToPrinter } from './tcp-printer.ts';

const data = new Uint8Array([0x1b, 0x40, 0x48, 0x6f, 0x6c, 0x61, 0x0a, 0x1d, 0x56, 0x42, 0x00]);
// Far larger than any loopback socket buffer, so a connection that never reads always has a
// write still pending, instead of racing the payload to flush first.
const hugeData = new Uint8Array(16 * 1024 * 1024).fill(0x41);
let printer: Awaited<ReturnType<typeof startFakePrinter>> | undefined;

// sendToPrinter resolves as soon as its own write is flushed, without any confirmation from
// the printer, so the fake printer's own "data" event can still be a tick behind in a test.
async function waitForBytes(getBytes: () => Uint8Array, expectedLength: number): Promise<Uint8Array> {
  const deadline = Date.now() + 2000;
  for (;;) {
    const bytes = getBytes();
    if (bytes.length >= expectedLength) return bytes;
    if (Date.now() > deadline) return bytes;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

afterEach(async () => {
  await printer?.close();
  printer = undefined;
});

describe('sendToPrinter', () => {
  it('delivers the exact bytes', async () => {
    printer = await startFakePrinter();

    const result = await sendToPrinter(printer.address, data);

    expect(result).toEqual({ ok: true, bytesWritten: data.length });
    expect([...(await waitForBytes(printer.bytes, data.length))]).toEqual([...data]);
  });

  it('reports printed as soon as its own write is flushed, without waiting for the printer to close', async () => {
    printer = await startFakePrinter('silent');

    const result = await sendToPrinter(printer.address, data);

    expect(result).toEqual({ ok: true, bytesWritten: data.length });
    expect([...(await waitForBytes(printer.bytes, data.length))]).toEqual([...data]);
  });

  it('reports a refused connection as not written and retryable', async () => {
    const result = await sendToPrinter(await closedPort(), data);

    expect(result).toMatchObject({ ok: false, written: false, error: 'ECONNREFUSED', retryable: true });
  });

  it('reports a printer that resets the connection mid-write as written and not retryable', async () => {
    printer = await startFakePrinter('reset-after-delay');

    const result = await sendToPrinter(printer.address, hugeData);

    expect(result).toMatchObject({ ok: false, written: true, retryable: false });
  });

  it('reports a write timeout as written once a large payload cannot flush because the printer never reads', async () => {
    printer = await startFakePrinter('hang');

    const result = await sendToPrinter(printer.address, hugeData, { writeTimeoutMs: 300 });

    expect(result).toMatchObject({ ok: false, written: true, error: 'write timeout', retryable: false });
  });

  describe('statusCheck', () => {
    it('sends the ticket when every status byte is healthy, and reports it verified', async () => {
      printer = await startFakePrinter({ statusBytes: { 1: 0x12, 2: 0x12, 4: 0x12 } });

      const result = await sendToPrinter(printer.address, data, { statusCheck: true });

      expect(result).toEqual({ ok: true, bytesWritten: data.length, statusVerified: true, paperNearEnd: false });
      expect([...(await waitForBytes(printer.bytes, data.length))]).toEqual([...data]);
    });

    it('still prints when the printer never answers the status queries, and reports it unverified', async () => {
      printer = await startFakePrinter();

      const result = await sendToPrinter(printer.address, data, { statusCheck: true, statusTimeoutMs: 200 });

      expect(result).toEqual({ ok: true, bytesWritten: data.length, statusVerified: false, paperNearEnd: false });
      expect([...(await waitForBytes(printer.bytes, data.length))]).toEqual([...data]);
    });

    it('fails with paper_out and sends no ticket bytes when the paper sensor reports paper end', async () => {
      printer = await startFakePrinter({ statusBytes: { 1: 0x12, 2: 0x12, 4: 0x12 | 0x60 } });

      const result = await sendToPrinter(printer.address, data, { statusCheck: true });

      expect(result).toEqual({ ok: false, written: false, bytesWritten: 0, error: 'paper_out', retryable: false });
      expect(printer.bytes().length).toBe(0);
    });

    it('fails with cover_open and sends no ticket bytes when the cover is open', async () => {
      printer = await startFakePrinter({ statusBytes: { 1: 0x12, 2: 0x12 | 0x04, 4: 0x12 } });

      const result = await sendToPrinter(printer.address, data, { statusCheck: true });

      expect(result).toEqual({ ok: false, written: false, bytesWritten: 0, error: 'cover_open', retryable: false });
      expect(printer.bytes().length).toBe(0);
    });

    it('still prints, with a near-end warning, when only the paper-near-end sensor fires', async () => {
      printer = await startFakePrinter({ statusBytes: { 1: 0x12, 2: 0x12, 4: 0x12 | 0x0c } });

      const result = await sendToPrinter(printer.address, data, { statusCheck: true });

      expect(result).toEqual({ ok: true, bytesWritten: data.length, statusVerified: true, paperNearEnd: true });
    });
  });
});
