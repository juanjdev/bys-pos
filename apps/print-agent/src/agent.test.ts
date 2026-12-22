import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createAgent } from './agent.ts';
import type { AgentConfig } from './config.ts';
import { startFakePrinter } from './fake-printer.test-helper.ts';
import type { AgentGateway, PendingJob } from './gateway.ts';

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Lets a deferred microtask chain (like the job queue's no-op drain) run to completion, with
// margin to spare, before checking whether stop() settled too early.
function tick(times = 3): Promise<void> {
  return times <= 0 ? Promise.resolve() : new Promise<void>((resolve) => setImmediate(resolve)).then(() => tick(times - 1));
}

function settlementFlag(promise: Promise<unknown>): () => boolean {
  let settled = false;
  promise.then(
    () => {
      settled = true;
    },
    () => {
      settled = true;
    },
  );
  return () => settled;
}

function fakeGateway(overrides: Partial<AgentGateway> = {}): AgentGateway {
  return {
    signIn: async () => {},
    fetchPendingJobs: async () => [],
    fetchPrintingJobIds: async () => [],
    claimJob: async () => null,
    reportJob: async () => {},
    recordHeartbeat: async () => {},
    recordConnectivityEvent: async () => {},
    subscribeJobs: () => () => {},
    close: async () => {},
    ...overrides,
  };
}

async function readConnectivityState(stateDir: string): Promise<{ openSince: string | null; pending: unknown[] }> {
  const raw = await readFile(path.join(stateDir, 'connectivity.json'), 'utf8');
  return JSON.parse(raw) as { openSince: string | null; pending: unknown[] };
}

async function baseConfig(stateDir: string): Promise<AgentConfig> {
  const kitchen = await startFakePrinter();
  const cashier = await startFakePrinter();
  cleanups.push(async () => {
    await kitchen.close();
    await cashier.close();
  });
  return {
    supabaseUrl: 'http://127.0.0.1:1',
    supabaseAnonKey: 'anon',
    agentEmail: 'agent@test.local',
    agentPassword: 'password',
    printers: {
      kitchen: { ...kitchen.address, statusCheck: false },
      cashier: { ...cashier.address, statusCheck: false },
    },
    codePage: 'cp858',
    columns: 48,
    businessName: 'Buenas y Santas',
    healthPort: 0,
    // Large enough that neither timer ever fires during the test: the in-flight call under
    // test is always the one start() makes itself, never one from an interval.
    heartbeatIntervalMs: 1_000_000,
    pollIntervalMs: 1_000_000,
    stateDir,
  };
}

describe('agent stop()', () => {
  it('waits for an in-flight heartbeat before flushing, so a failure reaching it mid-shutdown still lands on disk', async () => {
    const stateDir = await mkdtemp(path.join(os.tmpdir(), 'bys-print-agent-agent-'));
    cleanups.push(() => rm(stateDir, { recursive: true, force: true }));
    const config = await baseConfig(stateDir);

    const started = deferred<void>();
    const hang = deferred<void>();
    const gateway = fakeGateway({
      recordHeartbeat: async () => {
        started.resolve();
        await hang.promise;
      },
      // Stays offline for the poll that start() makes right after, or its success would mark
      // the outage recovered and upload it before stop() is even called.
      fetchPendingJobs: async () => {
        throw new Error('still down');
      },
    });

    const agent = createAgent(config, { gateway, now: () => new Date('2026-12-21T10:00:00.000Z') });

    // start() awaits this very call, so it is still pending when stop() is invoked below: the
    // same race main.ts can hit, since its signal handlers are armed before `await agent.start()`.
    const startPromise = agent.start();
    await started.promise;

    const stopPromise = agent.stop();
    const stopSettled = settlementFlag(stopPromise);

    // The network call is still pending and nothing else blocks stop(): without the fix, it
    // would already have resolved here, before the heartbeat's eventual write is even queued.
    await tick();
    expect(stopSettled()).toBe(false);

    hang.reject(new Error('network down'));
    await stopPromise;
    await startPromise;
    expect(stopSettled()).toBe(true);

    const state = await readConnectivityState(stateDir);
    expect(state).toEqual({ openSince: '2026-12-21T10:00:00.000Z', pending: [] });
  });

  it('waits for an in-flight poll before flushing, so a connectivity recovery mid-shutdown still lands on disk', async () => {
    const stateDir = await mkdtemp(path.join(os.tmpdir(), 'bys-print-agent-agent-'));
    cleanups.push(() => rm(stateDir, { recursive: true, force: true }));
    const config = await baseConfig(stateDir);

    const started = deferred<void>();
    const hang = deferred<PendingJob[]>();
    let pollCalls = 0;
    const gateway = fakeGateway({
      recordHeartbeat: async () => {
        throw new Error('offline before shutdown');
      },
      fetchPendingJobs: async () => {
        pollCalls += 1;
        started.resolve();
        return hang.promise;
      },
    });

    const agent = createAgent(config, { gateway, now: () => new Date('2026-12-21T10:05:00.000Z') });

    const startPromise = agent.start();
    // start() calls sendHeartbeat() (fails, marks offline) before pollPending(): wait for the
    // poll call itself, the one under test, to actually start.
    await started.promise;
    expect(pollCalls).toBe(1);

    const offlineBeforeStop = await readConnectivityState(stateDir);
    expect(offlineBeforeStop.openSince).toBe('2026-12-21T10:05:00.000Z');

    const stopPromise = agent.stop();
    const stopSettled = settlementFlag(stopPromise);

    // Same check as above, for the poll path: stop() must still be waiting here, not already done.
    await tick();
    expect(stopSettled()).toBe(false);

    hang.resolve([]);
    await stopPromise;
    await startPromise;
    expect(stopSettled()).toBe(true);

    // The poll's success marks the outage recovered and uploads it in the same call: waiting
    // for that call means the recovery, not just the outage, is on disk once stop() resolves.
    const state = await readConnectivityState(stateDir);
    expect(state).toEqual({ openSince: null, pending: [] });
  });
});
