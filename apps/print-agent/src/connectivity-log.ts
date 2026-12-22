import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface ConnectivityEntry {
  id: string;
  startedAt: string;
  endedAt: string;
}

interface ConnectivityState {
  openSince: string | null;
  pending: ConnectivityEntry[];
}

const emptyState: ConnectivityState = { openSince: null, pending: [] };

function fileName(stateDir: string): string {
  return path.join(stateDir, 'connectivity.json');
}

async function readState(stateDir: string): Promise<ConnectivityState> {
  try {
    const raw = await readFile(fileName(stateDir), 'utf8');
    const parsed = JSON.parse(raw) as Partial<ConnectivityState>;
    return { openSince: parsed.openSince ?? null, pending: parsed.pending ?? [] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { ...emptyState, pending: [] };
    throw error;
  }
}

// Writes the whole state atomically: a temp file in the same directory, then a rename.
async function writeState(stateDir: string, state: ConnectivityState): Promise<void> {
  await mkdir(stateDir, { recursive: true });
  const target = fileName(stateDir);
  const tmp = `${target}.tmp-${randomUUID()}`;
  await writeFile(tmp, JSON.stringify(state), 'utf8');
  await rename(tmp, target);
}

// Tracks whether the agent can reach Supabase, so a crash during an outage never loses its
// start time, and recovery uploads the completed entry once and only once.
export class ConnectivityLog {
  readonly #stateDir: string;
  #state: ConnectivityState = emptyState;
  #loaded = false;
  #writes: Promise<void> = Promise.resolve();

  constructor(stateDir: string) {
    this.#stateDir = stateDir;
  }

  async load(): Promise<void> {
    this.#state = await readState(this.#stateDir);
    this.#loaded = true;
  }

  // Several callers (both print queues, heartbeat, polling) update the log concurrently.
  // Writes run one at a time and each writes the state as it is then, so the file ends at the latest state.
  #persist(): Promise<void> {
    const write = this.#writes.then(() => writeState(this.#stateDir, this.#state));
    this.#writes = write.catch(() => {});
    return write;
  }

  #assertLoaded(): void {
    if (!this.#loaded) throw new Error('ConnectivityLog.load() was not called');
  }

  isOffline(): boolean {
    this.#assertLoaded();
    return this.#state.openSince !== null;
  }

  async markOffline(now: Date): Promise<void> {
    this.#assertLoaded();
    if (this.#state.openSince !== null) return;
    this.#state = { ...this.#state, openSince: now.toISOString() };
    await this.#persist();
  }

  async markOnline(now: Date, newId: () => string): Promise<ConnectivityEntry | null> {
    this.#assertLoaded();
    if (this.#state.openSince === null) return null;
    const entry: ConnectivityEntry = { id: newId(), startedAt: this.#state.openSince, endedAt: now.toISOString() };
    this.#state = { openSince: null, pending: [...this.#state.pending, entry] };
    await this.#persist();
    return entry;
  }

  pendingEntries(): readonly ConnectivityEntry[] {
    this.#assertLoaded();
    return this.#state.pending;
  }

  async markUploaded(id: string): Promise<void> {
    this.#assertLoaded();
    const pending = this.#state.pending.filter((entry) => entry.id !== id);
    if (pending.length === this.#state.pending.length) return;
    this.#state = { ...this.#state, pending };
    await this.#persist();
  }

  // Waits for every write already requested by the time this is called, even one whose
  // caller never awaited it (the agent's heartbeat and poll loops fire without awaiting).
  // Lets a graceful shutdown make sure the file on disk matches memory before the process exits.
  async flush(): Promise<void> {
    await this.#writes;
  }
}
