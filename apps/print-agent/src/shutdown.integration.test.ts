import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, inject, it } from 'vitest';
import * as fixture from '../../../supabase/tests/fixture.ts';
import { createAgentCredentials, createTcpProxy, freePort, heartbeatRow, insertJob, jobRow, waitFor } from './agent.test-helper.ts';
import { startFakePrinter } from './fake-printer.test-helper.ts';

const env = inject('supabase');
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const printAgentDir = path.join(repoRoot, 'apps/print-agent');

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

function spawnAgent(agentEnv: Record<string, string>): ChildProcess {
  const child = spawn(process.execPath, ['src/main.ts'], {
    cwd: printAgentDir,
    env: { ...process.env, ...agentEnv },
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer) => {
    stderr += chunk.toString();
  });
  (child as ChildProcess & { stderrText: () => string }).stderrText = () => stderr;
  return child;
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const stderrText = (child as ChildProcess & { stderrText?: () => string }).stderrText?.() ?? '';
      reject(new Error(`process did not exit within ${timeoutMs}ms\n${stderrText}`));
    }, timeoutMs);
    child.once('exit', (code, signal) => {
      clearTimeout(timer);
      resolve({ code, signal });
    });
  });
}

async function readConnectivityState(stateDir: string): Promise<{ openSince: string | null; pending: unknown[] } | null> {
  try {
    return JSON.parse(await readFile(path.join(stateDir, 'connectivity.json'), 'utf8')) as {
      openSince: string | null;
      pending: unknown[];
    };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function setupPrinters() {
  const kitchen = await startFakePrinter();
  const cashier = await startFakePrinter();
  cleanups.push(async () => {
    await kitchen.close();
    await cashier.close();
  });
  return { kitchen, cashier };
}

describe('graceful shutdown', () => {
  it('on SIGINT, lets the in-flight job finish and stops claiming new ones, exiting with code 0', async () => {
    const f = await fixture.createLocation();
    const credentials = await createAgentCredentials(f.locationId);
    const stateDir = await mkdtemp(path.join(os.tmpdir(), 'bys-print-agent-shutdown-'));
    cleanups.push(() => rm(stateDir, { recursive: true, force: true }));
    const { kitchen, cashier } = await setupPrinters();
    const healthPort = await freePort();

    // statusCheck against a printer that never answers blocks the job for ~1.5s (the default
    // statusTimeoutMs), independently of payload size: a long enough, deterministic window to
    // observe the job claimed (status: printing) but not yet reported when the signal lands.
    const jobId = await insertJob(f.locationId, 'kitchen');
    const child = spawnAgent({
      SUPABASE_URL: env.url,
      SUPABASE_ANON_KEY: env.anonKey,
      AGENT_EMAIL: credentials.email,
      AGENT_PASSWORD: credentials.password,
      PRINTER_KITCHEN_HOST: kitchen.address.host,
      PRINTER_KITCHEN_PORT: String(kitchen.address.port),
      PRINTER_KITCHEN_STATUS_CHECK: 'true',
      PRINTER_CASHIER_HOST: cashier.address.host,
      PRINTER_CASHIER_PORT: String(cashier.address.port),
      PRINTER_CASHIER_STATUS_CHECK: 'false',
      PRINTER_CODE_PAGE: 'cp858',
      PRINTER_COLUMNS: '48',
      BUSINESS_NAME: 'Buenas y Santas',
      HEALTH_PORT: String(healthPort),
      HEARTBEAT_INTERVAL_MS: '300',
      POLL_INTERVAL_MS: '150',
      STATE_DIR: stateDir,
    });
    cleanups.push(async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    });

    await waitFor('the job is claimed', async () => {
      const row = await jobRow(jobId);
      return row.status === 'printing';
    });

    const killedAt = Date.now();
    child.kill('SIGINT');
    const second = await insertJob(f.locationId, 'kitchen');

    // stop() runs two sequential fallback waits (in-flight network calls, then the queue
    // drain), each bounded at 5s, so its own worst case is already 10s before the report
    // call, flush, and teardown are even counted. Budget well past that worst case instead
    // of a figure close to or below it, so load on the shared local Supabase (every workspace's
    // suite hitting it in parallel) cannot make this flaky without stop() actually hanging.
    const shutdownBudgetMs = 20_000;
    const { code } = await waitForExit(child, shutdownBudgetMs);
    expect(code).toBe(0);
    expect(Date.now() - killedAt).toBeLessThan(shutdownBudgetMs);

    const row = await jobRow(jobId);
    expect(row.status).not.toBe('printing');
    expect(row.status).toBe('printed');

    const secondRow = await jobRow(second);
    expect(secondRow.status).toBe('pending');
  }, 40_000);

  it('on SIGTERM, flushes the connectivity log before exiting, even mid-outage', async () => {
    const f = await fixture.createLocation();
    const credentials = await createAgentCredentials(f.locationId);
    const stateDir = await mkdtemp(path.join(os.tmpdir(), 'bys-print-agent-shutdown-'));
    cleanups.push(() => rm(stateDir, { recursive: true, force: true }));
    const { kitchen, cashier } = await setupPrinters();
    const healthPort = await freePort();

    const upstream = new URL(env.url);
    const proxy = createTcpProxy(upstream.hostname, Number(upstream.port || (upstream.protocol === 'https:' ? 443 : 80)));
    const proxyPort = await proxy.start();
    cleanups.push(() => proxy.close());

    const child = spawnAgent({
      SUPABASE_URL: `${upstream.protocol}//127.0.0.1:${proxyPort}`,
      SUPABASE_ANON_KEY: env.anonKey,
      AGENT_EMAIL: credentials.email,
      AGENT_PASSWORD: credentials.password,
      PRINTER_KITCHEN_HOST: kitchen.address.host,
      PRINTER_KITCHEN_PORT: String(kitchen.address.port),
      PRINTER_KITCHEN_STATUS_CHECK: 'false',
      PRINTER_CASHIER_HOST: cashier.address.host,
      PRINTER_CASHIER_PORT: String(cashier.address.port),
      PRINTER_CASHIER_STATUS_CHECK: 'false',
      PRINTER_CODE_PAGE: 'cp858',
      PRINTER_COLUMNS: '48',
      BUSINESS_NAME: 'Buenas y Santas',
      HEALTH_PORT: String(healthPort),
      HEARTBEAT_INTERVAL_MS: '200',
      POLL_INTERVAL_MS: '200',
      STATE_DIR: stateDir,
    });
    cleanups.push(async () => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    });

    await waitFor('a heartbeat row confirms a successful startup', async () => heartbeatRow(f.locationId).catch(() => undefined));

    await proxy.down();

    const offline = await waitFor(
      'the connectivity log records the outage',
      async () => {
        const state = await readConnectivityState(stateDir);
        return state !== null && state.openSince !== null ? state : undefined;
      },
      5000,
    );

    const killedAt = Date.now();
    child.kill('SIGTERM');

    // Same pattern as the SIGINT test above: give stop()'s two sequential 5s fallback
    // waits real margin instead of a budget close to their 10s combined worst case.
    const shutdownBudgetMs = 20_000;
    const { code } = await waitForExit(child, shutdownBudgetMs);
    expect(code).toBe(0);
    expect(Date.now() - killedAt).toBeLessThan(shutdownBudgetMs);

    const afterExit = await readConnectivityState(stateDir);
    expect(afterExit).toEqual({ openSince: offline.openSince, pending: [] });
  }, 40_000);
});
