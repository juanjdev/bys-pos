'use client';

// The cashier session id lives only on this device: memory first, sessionStorage as backup so
// a page refresh does not force a re-login. "Cambiar cajero" clears both and ends the session
// server-side (see data/pos-data-source.ts: endCashierSession).

export interface CashierSession {
  cashierSessionId: string;
  cashierId: string;
  name: string;
}

const STORAGE_KEY = 'bys-cashier-session';
let memory: CashierSession | null = null;

export function getCashierSession(): CashierSession | null {
  if (memory) return memory;
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    memory = raw ? (JSON.parse(raw) as CashierSession) : null;
  } catch {
    memory = null;
  }
  return memory;
}

export function setCashierSession(session: CashierSession): void {
  memory = session;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // sessionStorage can be unavailable; the in-memory copy still works for this tab.
  }
}

export function clearCashierSession(): void {
  memory = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // see above
  }
}
