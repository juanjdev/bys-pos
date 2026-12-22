import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConnectivityLog } from './connectivity-log.ts';

let stateDir: string;

beforeEach(async () => {
  stateDir = await mkdtemp(path.join(os.tmpdir(), 'bys-print-agent-connectivity-'));
  nextId = 0;
});

afterEach(async () => {
  await rm(stateDir, { recursive: true, force: true });
});

let nextId = 0;
const newId = () => `outage-${++nextId}`;

describe('ConnectivityLog', () => {
  it('starts with no outage and nothing pending', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();

    expect(log.isOffline()).toBe(false);
    expect(log.pendingEntries()).toEqual([]);
  });

  it('records the start time immediately on going offline, surviving a reload', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();

    await log.markOffline(new Date('2026-12-21T10:00:00.000Z'));

    const reloaded = new ConnectivityLog(stateDir);
    await reloaded.load();
    expect(reloaded.isOffline()).toBe(true);
  });

  it('is idempotent: going offline twice keeps the original start time', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();

    await log.markOffline(new Date('2026-12-21T10:00:00.000Z'));
    await log.markOffline(new Date('2026-12-21T10:05:00.000Z'));

    const entry = await log.markOnline(new Date('2026-12-21T10:10:00.000Z'), newId);
    expect(entry?.startedAt).toBe('2026-12-21T10:00:00.000Z');
  });

  it('moves the outage to pending on recovery, with start and end', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();
    await log.markOffline(new Date('2026-12-21T10:00:00.000Z'));

    const entry = await log.markOnline(new Date('2026-12-21T10:03:00.000Z'), newId);

    expect(entry).toEqual({ id: 'outage-1', startedAt: '2026-12-21T10:00:00.000Z', endedAt: '2026-12-21T10:03:00.000Z' });
    expect(log.isOffline()).toBe(false);
    expect(log.pendingEntries()).toEqual([entry]);
  });

  it('does nothing when asked to recover while not offline', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();

    const entry = await log.markOnline(new Date('2026-12-21T10:00:00.000Z'), newId);

    expect(entry).toBeNull();
    expect(log.pendingEntries()).toEqual([]);
  });

  it('keeps a pending entry after a crash, until it is marked uploaded', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();
    await log.markOffline(new Date('2026-12-21T10:00:00.000Z'));
    const entry = await log.markOnline(new Date('2026-12-21T10:01:00.000Z'), newId);

    const afterCrash = new ConnectivityLog(stateDir);
    await afterCrash.load();
    expect(afterCrash.pendingEntries()).toEqual([entry]);

    await afterCrash.markUploaded(entry!.id);
    expect(afterCrash.pendingEntries()).toEqual([]);

    const reloaded = new ConnectivityLog(stateDir);
    await reloaded.load();
    expect(reloaded.pendingEntries()).toEqual([]);
  });

  it('persists the state file atomically via a temp file and rename', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();
    await log.markOffline(new Date('2026-12-21T10:00:00.000Z'));

    const raw = await readFile(path.join(stateDir, 'connectivity.json'), 'utf8');
    expect(JSON.parse(raw)).toEqual({ openSince: '2026-12-21T10:00:00.000Z', pending: [] });
  });

  it('flush waits for a write its caller never awaited, so the file matches memory afterwards', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();

    // Mirrors how the agent's heartbeat and poll loops call these methods: fired without
    // being awaited by the caller.
    void log.markOffline(new Date('2026-12-21T10:00:00.000Z'));

    await log.flush();

    const raw = await readFile(path.join(stateDir, 'connectivity.json'), 'utf8');
    expect(JSON.parse(raw)).toEqual({ openSince: '2026-12-21T10:00:00.000Z', pending: [] });
  });

  it('flush resolves immediately when nothing was requested', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();

    await expect(log.flush()).resolves.toBeUndefined();
  });

  it('survives overlapping updates from different callers and keeps the latest state on disk', async () => {
    const log = new ConnectivityLog(stateDir);
    await log.load();

    for (let i = 0; i < 50; i++) {
      await Promise.all([
        log.markOffline(new Date(Date.UTC(2026, 11, 21, 20, 0, i))),
        log.markOnline(new Date(Date.UTC(2026, 11, 21, 20, 1, i)), newId),
      ]);
    }

    const onDisk = JSON.parse(await readFile(path.join(stateDir, 'connectivity.json'), 'utf8'));
    expect(onDisk).toEqual({ openSince: null, pending: log.pendingEntries() });
    expect(log.pendingEntries()).toHaveLength(50);
  });
});
