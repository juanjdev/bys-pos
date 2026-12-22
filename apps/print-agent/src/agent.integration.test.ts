import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, inject, it } from 'vitest';
import * as fixture from '../../../supabase/tests/fixture.ts';
import {
  createAgentCredentials,
  createTcpProxy,
  freePort,
  heartbeatRow,
  insertJob,
  jobRow,
  kitchenPayload,
  waitFor,
} from './agent.test-helper.ts';
import { createAgent, type Agent } from './agent.ts';
import type { AgentConfig } from './config.ts';
import { closedPort, startFakePrinter } from './fake-printer.test-helper.ts';

const env = inject('supabase');
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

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
      const row = await heartbeatRow(f.locationId).catch(() => undefined);
      return row;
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

  describe('heartbeat printer details', () => {
    it('reports a printer whose connection fails as offline, carrying the error from the failed job', async () => {
      const { f, config } = await setup({ heartbeatIntervalMs: 200, pollIntervalMs: 200 });
      const down = await closedPort();
      const withDownKitchen: AgentConfig = {
        ...config,
        printers: { kitchen: { ...down, statusCheck: false }, cashier: { ...config.printers.cashier } },
      };
      const jobId = await insertJob(f.locationId, 'kitchen');

      await startAgent(withDownKitchen);

      await waitFor(
        'the kitchen job is reported failed',
        async () => {
          const row = await jobRow(jobId);
          return row.status === 'failed' && row;
        },
        15_000,
      );

      // Idle probing alone (see below) can also report online: false, without an error, as
      // soon as the agent starts and the queue is still empty. Wait for the error specifically,
      // which only the failed job's own outcome ever sets.
      const heartbeat = await waitFor(
        'the heartbeat reports the kitchen printer offline with its error',
        async () => {
          const row = await heartbeatRow(f.locationId).catch(() => undefined);
          return row?.printers.kitchen.lastError === 'ECONNREFUSED' && row;
        },
        15_000,
      );
      expect(heartbeat.printers.kitchen).toMatchObject({ online: false, lastError: 'ECONNREFUSED' });
    });

    it('reports a verified paper-near-end warning without failing the job', async () => {
      const { f, config } = await setup();
      const nearEndKitchen = await startFakePrinter({ statusBytes: { 1: 0x12, 2: 0x12, 4: 0x12 | 0x0c } });
      cleanups.push(() => nearEndKitchen.close());
      const withStatusCheck: AgentConfig = {
        ...config,
        printers: { kitchen: { ...nearEndKitchen.address, statusCheck: true }, cashier: { ...config.printers.cashier } },
      };
      const jobId = await insertJob(f.locationId, 'kitchen');

      await startAgent(withStatusCheck);

      await waitFor('the kitchen job is printed', async () => {
        const row = await jobRow(jobId);
        return row.status === 'printed' && row;
      });
      const heartbeat = await waitFor('the heartbeat reports the paper-near-end warning', async () => {
        const row = await heartbeatRow(f.locationId).catch(() => undefined);
        return row?.printers.kitchen.paperLow === true && row;
      });

      expect(heartbeat.printers.kitchen).toMatchObject({ online: true, statusVerified: true, paperLow: true });
      expect(heartbeat.printers.kitchen.lastError).toBeUndefined();
    });

    it('reports statusVerified: false when the printer never answers the status queries', async () => {
      const { f, config, kitchen } = await setup();
      const withStatusCheck: AgentConfig = {
        ...config,
        printers: { kitchen: { ...kitchen.address, statusCheck: true }, cashier: { ...config.printers.cashier } },
      };
      const jobId = await insertJob(f.locationId, 'kitchen');

      await startAgent(withStatusCheck);

      await waitFor('the kitchen job is printed', async () => {
        const row = await jobRow(jobId);
        return row.status === 'printed' && row;
      });
      const heartbeat = await waitFor('a heartbeat row exists', async () => heartbeatRow(f.locationId).catch(() => undefined));

      expect(heartbeat.printers.kitchen).toMatchObject({ online: true, statusVerified: false, paperLow: false });
    });
  });

  describe('idle-only reachability probe', () => {
    it('never probes a printer whose queue is busy, but keeps probing the idle one', async () => {
      const { f, config, kitchen, cashier } = await setup({ heartbeatIntervalMs: 150, pollIntervalMs: 150 });
      await kitchen.close();
      const hangingKitchen = await startFakePrinter('hang');
      cleanups.push(() => hangingKitchen.close());
      const withHanging: AgentConfig = {
        ...config,
        printers: { kitchen: { ...hangingKitchen.address, statusCheck: false }, cashier: { ...config.printers.cashier } },
      };

      const agent = await startAgent(withHanging);
      // Far larger than any loopback socket buffer: the hanging printer never reads, so this
      // write genuinely blocks on backpressure instead of flushing instantly like a real ticket.
      const hugeTicket = kitchenPayload({ lines: [{ quantity: 1, productName: 'X'.repeat(20_000_000), modifiers: [] }] });
      await insertJob(f.locationId, 'kitchen', hugeTicket);

      // Captured in the same check as the busy signal, so a connection the job itself makes
      // right around this instant is never mistaken for an extra probe below.
      let kitchenConnectionsAtBusy = -1;
      await waitFor('the kitchen job keeps the queue busy', async () => {
        const status = agent.getStatus() as { queues: { kitchen: number } };
        if (status.queues.kitchen === 0) return undefined;
        kitchenConnectionsAtBusy = hangingKitchen.connections();
        return true;
      });

      const cashierConnectionsBefore = cashier.connections();
      await waitFor(
        'several heartbeats tick while the kitchen queue stays busy',
        async () => cashier.connections() >= cashierConnectionsBefore + 2 || undefined,
      );

      // At most the job's own connection, landing right around when busy was observed; never
      // one more for every heartbeat tick that happened while the queue stayed busy.
      expect(hangingKitchen.connections() - kitchenConnectionsAtBusy).toBeLessThanOrEqual(1);
      expect(hangingKitchen.tickets()).toBe(0);
    });
  });
});
