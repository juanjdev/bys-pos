import net from 'node:net';
import { decideFailure, isValidStatusByte, parseStatusFlags, STATUS_QUERIES, type PrinterStatusFlags } from './printer-status.ts';

export interface PrinterAddress {
  host: string;
  port: number;
}

export type SendResult =
  | { ok: true; bytesWritten: number }
  | { ok: true; bytesWritten: number; statusVerified: boolean; paperNearEnd: boolean }
  | { ok: false; written: boolean; bytesWritten: number; error: string; retryable: boolean };

export interface SendOptions {
  connectTimeoutMs?: number;
  writeTimeoutMs?: number;
  // Query DLE EOT status before sending the ticket. Off by default until verified on real hardware.
  statusCheck?: boolean;
  statusTimeoutMs?: number;
}

// Waits for exactly one response byte, or null on timeout or an early socket close.
function readStatusByte(socket: net.Socket, timeoutMs: number): Promise<number | null> {
  return new Promise((resolve) => {
    let settled = false;
    const cleanup = () => {
      socket.off('data', onData);
      socket.off('close', onClose);
      clearTimeout(timer);
    };
    const onData = (chunk: Buffer) => {
      if (settled || chunk.length === 0) return;
      settled = true;
      cleanup();
      resolve(chunk[0] ?? null);
    };
    const onClose = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    }, timeoutMs);
    socket.on('data', onData);
    socket.once('close', onClose);
  });
}

type StatusCheckOutcome = { verified: false } | { verified: true; flags: PrinterStatusFlags };

async function checkPrinterStatus(socket: net.Socket, statusTimeoutMs: number): Promise<StatusCheckOutcome> {
  const bytes: Partial<Record<1 | 2 | 4, number>> = {};
  for (const query of STATUS_QUERIES) {
    socket.write(Buffer.from(query.bytes));
    const byte = await readStatusByte(socket, statusTimeoutMs);
    if (byte === null || !isValidStatusByte(byte)) return { verified: false };
    bytes[query.n] = byte;
  }
  return { verified: true, flags: parseStatusFlags({ n1: bytes[1]!, n2: bytes[2]!, n4: bytes[4]! }) };
}

// Raw TCP 9100 has no print confirmation. The agent treats a clean flush of its own write,
// followed by its own close, as "printed" - it never waits for the printer to close its side,
// since many network printers simply never do. Once a write has started, any failure means the
// ticket may already be on paper, so it is reported as written and never retried automatically.
export function sendToPrinter(address: PrinterAddress, data: Uint8Array, options: SendOptions = {}): Promise<SendResult> {
  const { connectTimeoutMs = 3000, writeTimeoutMs = 10000, statusCheck = false, statusTimeoutMs = 1500 } = options;

  return new Promise((resolve) => {
    const socket = new net.Socket();
    let writeStarted = false;
    let settled = false;
    let timer: NodeJS.Timeout;
    // Status queries (if any) share the same connection; only the ticket bytes count here.
    let preTicketBytes = 0;
    const ticketBytesWritten = () => socket.bytesWritten - preTicketBytes;

    const settle = (result: SendResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(result);
    };
    const fail = (error: string, retryable: boolean) =>
      settle({ ok: false, written: writeStarted, bytesWritten: ticketBytesWritten(), error, retryable });

    timer = setTimeout(() => fail('connect timeout', true), connectTimeoutMs);

    socket.once('error', (error: NodeJS.ErrnoException) => fail(error.code ?? error.message, !writeStarted));
    socket.once('connect', () => {
      clearTimeout(timer);
      void afterConnect();
    });
    socket.connect(address.port, address.host);

    async function afterConnect() {
      let statusVerified = false;
      let paperNearEnd = false;

      if (statusCheck) {
        const status = await checkPrinterStatus(socket, statusTimeoutMs);
        if (settled) return;
        preTicketBytes = socket.bytesWritten;
        if (status.verified) {
          statusVerified = true;
          paperNearEnd = status.flags.paperNearEnd;
          const failure = decideFailure(status.flags);
          if (failure) {
            fail(failure, false);
            return;
          }
        }
      }

      timer = setTimeout(() => fail('write timeout', false), writeTimeoutMs);
      writeStarted = true;
      socket.once('finish', () => {
        // destroySoon lets the OS actually flush the queued bytes before the fd closes,
        // instead of destroy()'s abortive close which can race ahead of the real send.
        setImmediate(() => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          socket.destroySoon();
          resolve(
            statusCheck
              ? { ok: true, bytesWritten: ticketBytesWritten(), statusVerified, paperNearEnd }
              : { ok: true, bytesWritten: ticketBytesWritten() },
          );
        });
      });
      socket.end(data);
    }
  });
}

// A short reachability probe for the heartbeat; it never sends printer data.
export function probeReachable(address: PrinterAddress, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    socket.once('error', () => finish(false));
    socket.once('connect', () => finish(true));
    socket.connect(address.port, address.host);
  });
}
