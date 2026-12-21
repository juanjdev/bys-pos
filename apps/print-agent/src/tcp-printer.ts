import net from 'node:net';

export interface PrinterAddress {
  host: string;
  port: number;
}

export type SendResult =
  | { ok: true; bytesWritten: number }
  | { ok: false; written: boolean; bytesWritten: number; error: string };

export interface SendOptions {
  connectTimeoutMs?: number;
  writeTimeoutMs?: number;
}

// Raw TCP 9100 has no print confirmation. Once a write has started, any failure means the
// ticket may already be on paper, so it is reported as written and never retried automatically.
export function sendToPrinter(address: PrinterAddress, data: Uint8Array, options: SendOptions = {}): Promise<SendResult> {
  const { connectTimeoutMs = 3000, writeTimeoutMs = 10000 } = options;

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let writeStarted = false;
    let settled = false;

    const finish = (result: SendResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const fail = (error: string) => finish({ ok: false, written: writeStarted, bytesWritten: socket.bytesWritten, error });

    let timer = setTimeout(() => fail('connect timeout'), connectTimeoutMs);

    socket.once('error', (error: NodeJS.ErrnoException) => fail(error.code ?? error.message));
    socket.once('connect', () => {
      clearTimeout(timer);
      timer = setTimeout(() => fail('write timeout'), writeTimeoutMs);
      writeStarted = true;
      socket.end(data);
    });
    socket.once('close', (hadError) => {
      if (!hadError && writeStarted && socket.bytesWritten >= data.length) {
        finish({ ok: true, bytesWritten: socket.bytesWritten });
      } else {
        fail('connection closed');
      }
    });

    socket.connect(address.port, address.host);
  });
}
