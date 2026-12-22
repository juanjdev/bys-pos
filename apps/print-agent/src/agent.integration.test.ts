import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { newId, type PrintJobPayload } from '@bys/core';
import { createClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, inject, it } from 'vitest';
import * as fixture from '../../../supabase/tests/fixture.ts';
import { createAgent, type Agent } from './agent.ts';
import type { AgentConfig } from './config.ts';
import { startFakePrinter } from './fake-printer.test-helper.ts';

const env = inject('supabase');
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
const agentPassword = 'Print-agent-test-password-2026';

async function createAgentCredentials(locationId: string) {
  const email = `print-agent-test-${newId()}@test.local`;
  const created = await fixture.service.auth.admin.createUser({ email, password: agentPassword, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  const { error } = await fixture.service
    .from('members')
    .insert({ user_id: created.data.user.id, location_id: locationId, role: 'print_agent', display_name: 'Agente de pruebas' });
  if (error) throw new Error(error.message);
  return { email, password: agentPassword };
}

function kitchenPayload(overrides: Partial<Extract<PrintJobPayload, { kind: 'kitchen_round' }>> = {}): PrintJobPayload {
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

async function insertJob(locationId: string, printer: 'kitchen' | 'cashier', payload: PrintJobPayload = kitchenPayload()) {
  const id = newId();
  const { error } = await fixture.service.from('print_jobs').insert({ id, location_id: locationId, printer, payload });
  if (error) throw new Error(error.message);
  return id;
}

async function jobRow(id: string) {
  const { data, error } = await fixture.service.from('print_jobs').select('*').eq('id', id).single();
  if (error) throw new Error(error.message);
  return data as { status: string; last_error: string | null };
}

async function waitFor<T>(label: string, fn: () => Promise<T | undefined | false>, timeoutMs = 10_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const result = await fn();
    if (result) return result;
    if (Date.now() > deadline) throw new Error(`timed out waiting for: ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

// A raw TCP passthrough in front of the local Supabase API, so a test can take the network
// down and bring it back without touching the real stack. A plain byte pipe works for both
// the REST/RPC calls and the Realtime websocket.
function createTcpProxy(targetHost: string, targetPort: number) {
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

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

async function setup(overrides: Partial<AgentConfig> = {}) {
  const f = await fixture.createLocation();
  const credentials = await createAgentCredentials(f.locationId);
  const stateDir = await mkdtemp(path.join(os.tmpdir(), 'bys-print-agent-state-'));
  const kitchen = await startFakePrinter();
  const cashier = await startFakePrinter();

  const config: AgentConfig = {
    supabaseUrl: env.url,
    supabaseAnonKey: env.anonKey,
    agentEmail: credentials.email,
    agentPassword: credentials.password,
    printers: {
      kitchen: { ...kitchen.address, statusCheck: false },
      cashier: { ...cashier.address, statusCheck: false },
    },
    codePage: 'cp858',
    columns: 48,
    businessName: 'Buenas y Santas',
    healthPort: 0,
    heartbeatIntervalMs: 300,
    pollIntervalMs: 300,
    stateDir,
    ...overrides,
  };

  cleanups.push(async () => {
    await kitchen.close();
    await cashier.close();
    await rm(stateDir, { recursive: true, force: true });
  });

  return { f, config, kitchen, cashier, credentials };
}

async function startAgent(config: AgentConfig): Promise<Agent> {
  const agent = createAgent(config);
  await agent.start();
  cleanups.push(() => agent.stop());
  return agent;
}

async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

describe('agent integration', () => {
  it('prints an inserted job once and reports it printed', async () => {
    const { f, config, kitchen } = await setup();
    const jobId = await insertJob(f.locationId, 'kitchen');

    await startAgent(config);

    await waitFor('job printed', async () => {
      const row = await jobRow(jobId);
      return row.status === 'printed' && row;
    });
    expect(kitchen.tickets()).toBe(1);
  });

  it('prints jobs inserted while the network is down exactly once each, after reconnect', async () => {
    const { f, config, kitchen } = await setup({ heartbeatIntervalMs: 200, pollIntervalMs: 200 });
    const upstream = new URL(env.url);
    const proxy = createTcpProxy(upstream.hostname, Number(upstream.port || (upstream.protocol === 'https:' ? 443 : 80)));
    const proxyPort = await proxy.start();
    cleanups.push(() => proxy.close());

    const proxied: AgentConfig = { ...config, supabaseUrl: `${upstream.protocol}//127.0.0.1:${proxyPort}` };
    await startAgent(proxied);

    await proxy.down();
    const jobA = await insertJob(f.locationId, 'kitchen', kitchenPayload({ orderNumber: 'A' }));
    const jobB = await insertJob(f.locationId, 'kitchen', kitchenPayload({ orderNumber: 'B' }));
    await new Promise((resolve) => setTimeout(resolve, 500));
    await proxy.up();

    await waitFor(
      'both jobs printed',
      async () => {
        const [rowA, rowB] = await Promise.all([jobRow(jobA), jobRow(jobB)]);
        return rowA.status === 'printed' && rowB.status === 'printed' && true;
      },
      20_000,
    );
    expect(kitchen.tickets()).toBe(2);
  });

  it('uploads a connectivity event with start, end and duration after an outage', async () => {
    const { f, config } = await setup({ heartbeatIntervalMs: 200, pollIntervalMs: 200 });
    const upstream = new URL(env.url);
    const proxy = createTcpProxy(upstream.hostname, Number(upstream.port || (upstream.protocol === 'https:' ? 443 : 80)));
    const proxyPort = await proxy.start();
    cleanups.push(() => proxy.close());

    const proxied: AgentConfig = { ...config, supabaseUrl: `${upstream.protocol}//127.0.0.1:${proxyPort}` };
    await startAgent(proxied);

    await proxy.down();
    await new Promise((resolve) => setTimeout(resolve, 500));
    await proxy.up();

    await waitFor(
      'a connectivity event is uploaded',
      async () => {
        const { data, error } = await fixture.service.from('connectivity_events').select('*').eq('location_id', f.locationId);
        if (error) throw new Error(error.message);
        return data.length > 0 && data[0];
      },
      20_000,
    );

    const { data } = await fixture.service.from('connectivity_events').select('*').eq('location_id', f.locationId);
    const row = data![0] as { location_id: string; started_at: string; ended_at: string; duration_seconds: number };
    expect(row.location_id).toBe(f.locationId);
    expect(new Date(row.ended_at).getTime()).toBeGreaterThanOrEqual(new Date(row.started_at).getTime());
    expect(row.duration_seconds).toBeGreaterThanOrEqual(0);
  });

  it('reports a job left printing at startup as unknown with agent_restarted, without reprinting it', async () => {
    const { f, config, kitchen } = await setup();
    const jobId = await insertJob(f.locationId, 'kitchen');

    const claimer = createClient(env.url, env.anonKey, clientOptions);
    const signedIn = await claimer.auth.signInWithPassword({ email: config.agentEmail, password: config.agentPassword });
    if (signedIn.error) throw new Error(signedIn.error.message);
    const claimed = await claimer.rpc('claim_print_job', { p_job_id: jobId });
    if (claimed.error) throw new Error(claimed.error.message);
    await claimer.auth.signOut();

    await startAgent(config);

    await waitFor('job reported unknown', async () => {
      const row = await jobRow(jobId);
      return row.status === 'unknown' && row;
    });
    const row = await jobRow(jobId);
    expect(row.last_error).toBe('agent_restarted');
    expect(kitchen.tickets()).toBe(0);
  });

  it('writes a heartbeat row for the agent', async () => {
    const { f, config } = await setup();
    await startAgent(config);

    await waitFor('a heartbeat row exists', async () => {
      const { data, error } = await fixture.service.from('agent_heartbeats').select('*').eq('location_id', f.locationId);
      if (error) throw new Error(error.message);
      return data.length > 0 && data[0];
    });
  });

  it('fails a job with paper_out when the configured printer reports paper end, before sending any ticket bytes', async () => {
    const { f, config, kitchen, cashier } = await setup();
    await kitchen.close();
    const statusKitchen = await startFakePrinter({ statusBytes: { 1: 0x12, 2: 0x12, 4: 0x12 | 0x60 } });
    cleanups.push(() => statusKitchen.close());

    const withStatusCheck: AgentConfig = {
      ...config,
      printers: { kitchen: { ...statusKitchen.address, statusCheck: true }, cashier: { ...cashier.address, statusCheck: false } },
    };
    const jobId = await insertJob(f.locationId, 'kitchen');

    await startAgent(withStatusCheck);

    await waitFor('job reported failed', async () => {
      const row = await jobRow(jobId);
      return row.status === 'failed' && row;
    });
    const row = await jobRow(jobId);
    expect(row.last_error).toBe('paper_out');
    expect(statusKitchen.bytes().length).toBe(0);
  });

  it('answers GET /health with JSON', async () => {
    const { config } = await setup();
    const healthPort = await freePort();
    await startAgent({ ...config, healthPort });

    const response = await fetch(`http://127.0.0.1:${healthPort}/health`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ cloud: { online: true } });
  });
});
