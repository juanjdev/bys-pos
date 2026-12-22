import net from 'node:net';
import { newId, type PrintJobPayload } from '@bys/core';
import { inject } from 'vitest';
import * as fixture from '../../../supabase/tests/fixture.ts';

const env = inject('supabase');
const agentPassword = 'Print-agent-test-password-2026';

export async function createAgentCredentials(locationId: string) {
  const email = `print-agent-test-${newId()}@test.local`;
  const created = await fixture.service.auth.admin.createUser({ email, password: agentPassword, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const { error } = await fixture.service
    .from('members')
    .insert({ user_id: created.data.user.id, location_id: locationId, role: 'print_agent', display_name: 'Agente de pruebas' });
  if (error) throw new Error(error.message);
  return { email, password: agentPassword };
}

export function kitchenPayload(overrides: Partial<Extract<PrintJobPayload, { kind: 'kitchen_round' }>> = {}): PrintJobPayload {
  return {
    kind: 'kitchen_round',
    orderNumber: '1',
    orderType: 'takeaway',
    tableNumber: null,
    roundNo: 1,
    createdAt: new Date().toISOString(),
    lines: [{ quantity: 1, productName: 'Salchipapa', modifiers: [] }],
    ...overrides,
  };
}

export async function insertJob(locationId: string, printer: 'kitchen' | 'cashier', payload: PrintJobPayload = kitchenPayload()) {
  const id = newId();
  const { error } = await fixture.service.from('print_jobs').insert({ id, location_id: locationId, printer, payload });
  if (error) throw new Error(error.message);
  return id;
}

export async function jobRow(id: string) {
  const { data, error } = await fixture.service.from('print_jobs').select('*').eq('id', id).single();
  if (error) throw new Error(error.message);
  return data as { status: string; last_error: string | null };
}

export interface HeartbeatPrinterDetails {
  online: boolean;
  statusVerified: boolean;
  paperLow: boolean;
  lastError?: string;
}

export async function heartbeatRow(locationId: string) {
  const { data, error } = await fixture.service.from('agent_heartbeats').select('*').eq('location_id', locationId).single();
  if (error) throw new Error(error.message);
  return data as { version: string; printers: Record<'kitchen' | 'cashier', HeartbeatPrinterDetails> };
}

export async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const result = await fn();
    if (result) return result;
    if (Date.now() > deadline) throw new Error(`timed out waiting for: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

// A raw TCP passthrough in front of the local Supabase API, so a test can take the network
// down and bring it back without touching the real stack. A plain byte pipe works for both
// the REST/RPC calls and the Realtime websocket.
export function createTcpProxy(targetHost: string, targetPort: number) {
  const sockets = new Set<net.Socket>();
  let server: net.Server;
  let port = 0;

  function listen(): net.Server {
    const instance = net.createServer((client) => {
      const upstream = net.connect(targetPort, targetHost);
      sockets.add(client);
      sockets.add(upstream);
      client.pipe(upstream);
      upstream.pipe(client);
      const cleanup = () => {
        client.destroy();
        upstream.destroy();
      };
      client.on('error', cleanup);
      upstream.on('error', cleanup);
      client.on('close', () => sockets.delete(client));
      upstream.on('close', () => sockets.delete(upstream));
    });
    return instance;
  }

  return {
    start: () =>
      new Promise<number>((resolve) => {
        server = listen();
        server.listen(0, '127.0.0.1', () => {
          port = (server.address() as net.AddressInfo).port;
          resolve(port);
        });
      }),
    down: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
    up: () =>
      new Promise<void>((resolve) => {
        server = listen();
        server.listen(port, '127.0.0.1', () => resolve());
      }),
    close: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
