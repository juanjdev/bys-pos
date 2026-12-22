import net from 'node:net';
import type { StatusQueryNumber } from './printer-status.ts';

export type FakePrinterMode = 'normal' | 'hang' | 'silent' | 'reset-after-delay';

export interface FakePrinterOptions {
  mode?: FakePrinterMode;
  // A configured byte answers that DLE EOT query; an absent one stays silent (the client times out).
  statusBytes?: Partial<Record<StatusQueryNumber, number>>;
  // 'reset-after-delay' only: how long to stay silent before resetting the connection.
  delayMs?: number;
}

function statusQueryNumber(chunk: Buffer): StatusQueryNumber | null {
  if (chunk.length !== 3 || chunk[0] !== 0x10 || chunk[1] !== 0x04) return null;
  const n = chunk[2];
  return n === 1 || n === 2 || n === 4 ? n : null;
}

// A stand-in for a network thermal printer on port 9100: it records every byte it receives
// and, when configured, answers DLE EOT real-time status queries.
export async function startFakePrinter(modeOrOptions: FakePrinterMode | FakePrinterOptions = 'normal') {
  const options: FakePrinterOptions = typeof modeOrOptions === 'string' ? { mode: modeOrOptions } : modeOrOptions;
  const mode = options.mode ?? 'normal';
  const received: Buffer[] = [];
  const sockets = new Set<net.Socket>();
  let connectionCount = 0;
  let ticketCount = 0;
  const server = net.createServer({ allowHalfOpen: true }, (socket) => {
    connectionCount += 1;
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});

    // Never reads: TCP backpressure builds up and the client's write never flushes.
    if (mode === 'hang') return;

    // Also never reads, but resets the connection after a fixed delay instead of staying
    // hung forever. Paired with a payload far larger than the loopback socket buffers, the
    // client is always still mid-write (blocked on backpressure) when the reset lands, so the
    // "written but reset" outcome below is deterministic instead of racing the payload size.
    if (mode === 'reset-after-delay') {
      setTimeout(() => socket.resetAndDestroy(), options.delayMs ?? 150);
      return;
    }

    let receivedTicket = false;
    socket.on('data', (chunk: Buffer) => {
      const n = statusQueryNumber(chunk);
      if (n !== null) {
        const byte = options.statusBytes?.[n];
        if (byte !== undefined) socket.write(Buffer.from([byte]));
        return;
      }
      if (!receivedTicket) {
        receivedTicket = true;
        ticketCount += 1;
      }
      received.push(chunk);
    });
    socket.on('end', () => {
      if (mode === 'normal') socket.end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;

  return {
    address: { host: '127.0.0.1', port },
    bytes: () => new Uint8Array(Buffer.concat(received)),
    connections: () => connectionCount,
    tickets: () => ticketCount,
    close: async () => {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

export async function closedPort(): Promise<{ host: string; port: number }> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return { host: '127.0.0.1', port };
}
