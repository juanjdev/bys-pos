// The cashier UI depends on this port, never on Supabase directly (see CLAUDE.md / plan Architecture).
// M1 implements it with SupabaseDataSource (data/supabase/pos-data-source.ts); M2 adds AgentDataSource
// for the offline fallback, without the UI changing.

import type { AddRoundInput, CloseTabInput, OpenTabInput, PaymentMethod, SubmitTakeawayInput, VoidLineInput } from '@bys/core';

export interface ActiveCashier {
  id: string;
  name: string;
  role: 'cashier' | 'admin';
}

export type VerifyPinResult =
  | { status: 'ok'; cashierSessionId: string }
  | { status: 'invalid' }
  | { status: 'locked' };

export interface MenuModifier {
  id: string;
  name: string;
  priceDelta: number;
}

export interface MenuProduct {
  id: string;
  categoryId: string;
  name: string;
  price: number;
  modifiers: MenuModifier[];
}

export interface MenuCategory {
  id: string;
  name: string;
  products: MenuProduct[];
}

export interface OrderResult {
  orderId: string;
  orderNumber: string;
  state: 'open' | 'closed' | 'voided';
  total: number;
}

export interface AddRoundResult extends OrderResult {
  roundId: string;
  roundNo: number;
}

export interface OpenTabRound {
  id: string;
  roundNo: number;
}

export interface OpenTabLine {
  id: string;
  productName: string;
  modifiers: string[];
  voided: boolean;
}

export interface OpenTabSummary {
  orderId: string;
  orderNumber: string;
  tableNumber: number;
  total: number;
  rounds: OpenTabRound[];
  lines: OpenTabLine[];
}

export interface KitchenQueueLine {
  quantity: number;
  productName: string;
  modifiers: string[];
}

export interface KitchenQueueRound {
  roundId: string;
  orderId: string;
  orderNumber: string;
  tableNumber: number | null;
  roundNo: number;
  createdAt: string;
  lines: KitchenQueueLine[];
}

export type PrintJobKind = 'kitchen_round' | 'line_void' | 'order_void' | 'drawer_kick' | 'receipt';
export type PrintJobState = 'pending' | 'printing' | 'printed' | 'failed' | 'unknown';

export interface PrintJobStatus {
  id: string;
  orderId: string | null;
  printer: 'kitchen' | 'cashier';
  kind: PrintJobKind;
  status: PrintJobState;
  reprint: boolean;
  reprintOf: string | null;
  createdAt: string;
}

// Mirrors the shape apps/print-agent/src/agent.ts sends to record_heartbeat (p_printers), keyed
// by printer name ("kitchen" | "cashier").
export interface PrinterHeartbeatStatus {
  online: boolean;
  statusVerified: boolean;
  paperLow: boolean;
  lastError?: string;
}

export interface AgentHeartbeatStatus {
  seenAt: string;
  printers: Record<string, PrinterHeartbeatStatus>;
}

export interface PosDataSource {
  listActiveCashiers(): Promise<ActiveCashier[]>;
  verifyPin(cashierId: string, pin: string): Promise<VerifyPinResult>;
  endCashierSession(cashierSessionId: string): Promise<void>;

  listMenu(): Promise<MenuCategory[]>;

  submitTakeaway(cashierSessionId: string, input: SubmitTakeawayInput, cashTendered?: number): Promise<OrderResult>;
  openTab(cashierSessionId: string, input: OpenTabInput): Promise<OrderResult>;
  addRound(cashierSessionId: string, input: AddRoundInput): Promise<AddRoundResult>;
  voidLine(cashierSessionId: string, input: VoidLineInput): Promise<OrderResult>;
  closeTab(cashierSessionId: string, input: CloseTabInput, cashTendered?: number): Promise<OrderResult>;

  listOpenTabs(): Promise<OpenTabSummary[]>;
  markRoundDelivered(cashierSessionId: string, roundId: string): Promise<void>;
  listKitchenQueue(): Promise<KitchenQueueRound[]>;

  listPrintJobs(orderIds: string[]): Promise<PrintJobStatus[]>;
  requestReprint(cashierSessionId: string, reprintId: string, jobId: string): Promise<void>;
  listAgentHeartbeats(): Promise<AgentHeartbeatStatus[]>;

  hasOpenCashSession(): Promise<boolean>;
  openCashSession(cashierSessionId: string, id: string, openingAmount: number): Promise<void>;

  // Fires on any change to the realtime-published tables (print_jobs, order_events,
  // order_rounds, round_status_events, agent_heartbeats). The UI refetches on every call
  // instead of trying to patch its own state from the payload; returns an unsubscribe function.
  subscribeToChanges(onChange: () => void, onConnectionChange?: (connected: boolean) => void): () => void;
}

export type { PaymentMethod };
