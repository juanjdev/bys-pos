import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createHealthServer, type HealthServer } from './health-server.ts';

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

let server: HealthServer | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

describe('createHealthServer', () => {
  it('answers GET /health with the agent-provided status as JSON', async () => {
    const port = await freePort();
    server = createHealthServer(() => ({ version: '1.0.0', cloud: { online: true } }));
    await server.listen(port);

    const response = await fetch(`http://127.0.0.1:${port}/health`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(await response.json()).toEqual({ version: '1.0.0', cloud: { online: true } });
  });

  it('answers 404 for any other path', async () => {
    const port = await freePort();
    server = createHealthServer(() => ({}));
    await server.listen(port);

    const response = await fetch(`http://127.0.0.1:${port}/other`);

    expect(response.status).toBe(404);
  });
});
