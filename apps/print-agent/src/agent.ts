import { newId } from '@bys/core';
import type { AgentConfig } from './config.ts';
import { ConnectivityLog } from './connectivity-log.ts';
import type { AgentGateway, PendingJob, ReportOutcome } from './gateway.ts';
import { createSupabaseGateway } from './gateway.ts';
import { createHealthServer, type HealthServer } from './health-server.ts';
import { runPrintJob, type PrintJobDeps, type PrinterName, type PrintOutcome } from './jobs.ts';
import { SerialQueue } from './queue.ts';
import { probeReachable, sendToPrinter, type SendOptions, type SendResult } from './tcp-printer.ts';

export interface AgentDeps {
  gateway?: AgentGateway;
  send?: (address: { host: string; port: number }, data: Uint8Array, options?: SendOptions) => Promise<SendResult>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  newId?: () => string;
  version?: string;
  reportRetryDelayMs?: number;
  log?: (message: string) => void;
}

export interface Agent {
  start(): Promise<void>;
  stop(): Promise<void>;
  getStatus(): unknown;
}

interface PrinterRuntimeStatus {
  online: boolean;
  statusVerified: boolean;
  paperLow: boolean;
  lastError: string | null;
}

const printerNames: readonly PrinterName[] = ['kitchen', 'cashier'];

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// A connection problem looks different from the printer itself refusing the job: only the
// latter is reported as "online but not ready" in the heartbeat.
const statusFailureCodes = new Set(['paper_out', 'cover_open', 'printer_error']);

export function createAgent(config: AgentConfig, deps: AgentDeps = {}): Agent {
  const gateway = deps.gateway ?? createSupabaseGateway(config.supabaseUrl, config.supabaseAnonKey, config.agentEmail, config.agentPassword);
  const send = deps.send ?? sendToPrinter;
  const sleep = deps.sleep ?? defaultSleep;
  const now = deps.now ?? (() => new Date());
  const makeId = deps.newId ?? newId;
  const version = deps.version ?? '0.0.0';
  const reportRetryDelayMs = deps.reportRetryDelayMs ?? 5000;
  const log = deps.log ?? (() => {});

  const connectivity = new ConnectivityLog(config.stateDir);
  const queues: Record<PrinterName, SerialQueue> = { kitchen: new SerialQueue(), cashier: new SerialQueue() };
  const queueSizes: Record<PrinterName, number> = { kitchen: 0, cashier: 0 };
  const inFlight = new Set<string>();
  const printerStatus: Record<PrinterName, PrinterRuntimeStatus> = {
    kitchen: { online: true, statusVerified: false, paperLow: false, lastError: null },
    cashier: { online: true, statusVerified: false, paperLow: false, lastError: null },
  };
  let lastJob: { jobId: string; printer: PrinterName; outcome: string; error?: string } | null = null;

  let unsubscribe: (() => void) | undefined;
  let pollTimer: NodeJS.Timeout | undefined;
  let heartbeatTimer: NodeJS.Timeout | undefined;
  let healthServer: HealthServer | undefined;
  let stopping = false;
  let started = false;

  // Heartbeat and poll calls fire without being awaited by their caller (timers, the Realtime
  // callback, and the initial calls in start()). Tracking them here lets stop() wait for one
  // still in flight, so its eventual connectivity write is queued before flush() runs.
  const inFlightNetworkCalls = new Set<Promise<unknown>>();

  function trackInFlight<T>(promise: Promise<T>): Promise<T> {
    inFlightNetworkCalls.add(promise);
    promise.finally(() => inFlightNetworkCalls.delete(promise)).catch(() => {});
    return promise;
  }

  async function flushConnectivity(): Promise<void> {
    for (const entry of connectivity.pendingEntries()) {
      try {
        await gateway.recordConnectivityEvent(entry.id, entry.startedAt, entry.endedAt);
        await connectivity.markUploaded(entry.id);
      } catch {
        return;
      }
    }
  }

  async function onNetworkOk(): Promise<void> {
    if (connectivity.isOffline()) await connectivity.markOnline(now(), makeId);
    await flushConnectivity();
  }

  async function onNetworkFail(label: string, error: unknown): Promise<void> {
    log(`${label} failed: ${(error as Error).message}`);
    await connectivity.markOffline(now());
  }

  async function withConnectivity<T>(label: string, fn: () => Promise<T>): Promise<T> {
    try {
      const result = await fn();
      await onNetworkOk();
      return result;
    } catch (error) {
      await onNetworkFail(label, error);
      throw error;
    }
  }

  async function withConnectivitySafe<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
    try {
      return await withConnectivity(label, fn);
    } catch {
      return undefined;
    }
  }

  async function retryForever<T>(label: string, fn: () => Promise<T>): Promise<T> {
    for (;;) {
      try {
        return await withConnectivity(label, fn);
      } catch {
        await sleep(reportRetryDelayMs);
      }
    }
  }

  async function reportForever(id: string, outcome: ReportOutcome, error: string | null): Promise<void> {
    await retryForever(`report ${id}`, () => gateway.reportJob(id, outcome, error));
  }

  function updatePrinterStatus(printer: PrinterName, outcome: PrintOutcome): void {
    if (outcome.outcome === 'printed') {
      printerStatus[printer] = {
        online: true,
        statusVerified: outcome.statusVerified ?? printerStatus[printer].statusVerified,
        paperLow: outcome.paperNearEnd ?? false,
        lastError: null,
      };
      return;
    }
    const online = statusFailureCodes.has(outcome.error);
    printerStatus[printer] = { ...printerStatus[printer], online, lastError: outcome.error };
  }

  async function processJob(job: PendingJob): Promise<void> {
    const claimed = await withConnectivitySafe(`claim ${job.id}`, () => gateway.claimJob(job.id));
    if (!claimed) return;

    const printJobDeps: PrintJobDeps = {
      printers: config.printers,
      ticket: { codePage: config.codePage, columns: config.columns, businessName: config.businessName },
      send,
    };
    const outcome = await runPrintJob({ id: claimed.id, printer: claimed.printer, payload: claimed.payload, reprint: claimed.reprint }, printJobDeps);

    updatePrinterStatus(claimed.printer, outcome);
    lastJob = {
      jobId: claimed.id,
      printer: claimed.printer,
      outcome: outcome.outcome,
      ...(outcome.outcome === 'printed' ? {} : { error: outcome.error }),
    };

    await reportForever(claimed.id, outcome.outcome, outcome.outcome === 'printed' ? null : outcome.error);
  }

  function enqueue(job: PendingJob): void {
    if (stopping || inFlight.has(job.id)) return;
    inFlight.add(job.id);
    queueSizes[job.printer]++;
    queues[job.printer]
      .push(() => processJob(job))
      .finally(() => {
        inFlight.delete(job.id);
        queueSizes[job.printer]--;
      })
      .catch((error: unknown) => log(`job ${job.id} failed unexpectedly: ${(error as Error).message}`));
  }

  async function pollPending(): Promise<void> {
    const jobs = await withConnectivitySafe('poll pending jobs', () => gateway.fetchPendingJobs());
    if (!jobs) return;
    for (const job of jobs) enqueue(job);
  }

  async function recoverStaleJobs(): Promise<void> {
    const ids = await retryForever('startup recovery', () => gateway.fetchPrintingJobIds());
    for (const id of ids) await reportForever(id, 'unknown', 'agent_restarted');
  }

  async function sendHeartbeat(): Promise<void> {
    const printers: Record<PrinterName, Record<string, unknown>> = { kitchen: {}, cashier: {} };
    for (const name of printerNames) {
      const status = printerStatus[name];
      if (queueSizes[name] === 0) {
        const reachable = await probeReachable(config.printers[name]);
        status.online = reachable;
      }
      printers[name] = {
        online: status.online,
        statusVerified: status.statusVerified,
        paperLow: status.paperLow,
        ...(status.lastError ? { lastError: status.lastError } : {}),
      };
    }
    await withConnectivitySafe('heartbeat', () => gateway.recordHeartbeat(version, printers));
  }

  function getStatus(): unknown {
    return {
      version,
      cloud: { online: !connectivity.isOffline() },
      printers: printerStatus,
      queues: { ...queueSizes },
      lastJob,
    };
  }

  async function start(): Promise<void> {
    if (started) return;
    started = true;
    stopping = false;

    await connectivity.load();
    await retryForever('sign in', () => gateway.signIn());
    await recoverStaleJobs();

    unsubscribe = gateway.subscribeJobs(() => void trackInFlight(pollPending()));
    pollTimer = setInterval(() => void trackInFlight(pollPending()), config.pollIntervalMs);
    heartbeatTimer = setInterval(() => void trackInFlight(sendHeartbeat()), config.heartbeatIntervalMs);

    healthServer = createHealthServer(getStatus);
    await healthServer.listen(config.healthPort);

    await trackInFlight(sendHeartbeat());
    await trackInFlight(pollPending());
  }

  async function stop(): Promise<void> {
    if (!started) return;
    stopping = true;
    if (pollTimer) clearInterval(pollTimer);
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    unsubscribe?.();

    // No new heartbeat or poll call can start now; wait for any still running so its eventual
    // connectivity write is queued before flush() below, or the file on disk could miss the
    // outcome of a call that was still in flight when the signal landed.
    await Promise.race([Promise.all(inFlightNetworkCalls), sleep(5000)]);

    // Lets whatever is already printing finish, without accepting new jobs.
    await Promise.race([
      Promise.all([queues.kitchen.push(() => Promise.resolve()), queues.cashier.push(() => Promise.resolve())]),
      sleep(5000),
    ]);

    // Every connectivity write above is now queued; wait for it to actually land on disk.
    await connectivity.flush();

    await healthServer?.close();
    await gateway.close();
    started = false;
  }

  return { start, stop, getStatus };
}
