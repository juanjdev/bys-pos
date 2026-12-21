import net from 'node:net';

export type FakePrinterMode = 'normal' | 'drop-after-data' | 'hang';

// A stand-in for a network thermal printer on port 9100: it records every byte it receives.
export async function startFakePrinter(mode: FakePrinterMode = 'normal') {
  const received: Buffer[] = [];
  const sockets = new Set<net.Socket>();
  const server = net.createServer({ allowHalfOpen: true }, (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
    socket.on('error', () => {});
    socket.on('data', (chunk: Buffer) => {
      received.push(chunk);
      if (mode === 'drop-after-data') socket.resetAndDestroy();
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
    connections: () => received.length,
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
