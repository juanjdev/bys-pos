import { afterEach, describe, expect, it } from 'vitest';
import { closedPort, startFakePrinter } from './fake-printer.test-helper.ts';
import { sendToPrinter } from './tcp-printer.ts';

const data = new Uint8Array([0x1b, 0x40, 0x48, 0x6f, 0x6c, 0x61, 0x0a, 0x1d, 0x56, 0x42, 0x00]);
let printer: Awaited<ReturnType<typeof startFakePrinter>> | undefined;

afterEach(async () => {
  await printer?.close();
  printer = undefined;
});

describe('sendToPrinter', () => {
  it('delivers the exact bytes', async () => {
    printer = await startFakePrinter();

    const result = await sendToPrinter(printer.address, data);

    expect(result).toEqual({ ok: true, bytesWritten: data.length });
    expect([...printer.bytes()]).toEqual([...data]);
  });

  it('reports a refused connection as not written', async () => {
    const result = await sendToPrinter(await closedPort(), data);

    expect(result).toMatchObject({ ok: false, written: false, error: 'ECONNREFUSED' });
  });

  it('reports a printer that drops the connection after receiving data as written', async () => {
    printer = await startFakePrinter('drop-after-data');

    const result = await sendToPrinter(printer.address, data);

    expect(result).toMatchObject({ ok: false, written: true });
  });

  it('reports a printer that never finishes as written once the write times out', async () => {
    printer = await startFakePrinter('hang');

    const result = await sendToPrinter(printer.address, data, { writeTimeoutMs: 300 });

    expect(result).toMatchObject({ ok: false, written: true, error: 'write timeout' });
  });
});
