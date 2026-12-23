import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { AddRoundInput, CloseTabInput, OpenTabInput, SubmitTakeawayInput, VoidLineInput } from '@bys/core';
import { mapPosError } from '../pos-errors';
import type {
  ActiveCashier,
  AddRoundResult,
  AgentHeartbeatStatus,
  KitchenQueueRound,
  MenuCategory,
  OpenTabSummary,
  OrderResult,
  PosDataSource,
  PrintJobState,
  PrintJobStatus,
  VerifyPinResult,
} from '../pos-data-source';

const REALTIME_TABLES = ['print_jobs', 'order_events', 'order_rounds', 'round_status_events', 'agent_heartbeats'] as const;

function toOrderResult(data: { orderId: string; orderNumber: string; state: string; total: number }): OrderResult {
  return { orderId: data.orderId, orderNumber: data.orderNumber, state: data.state as OrderResult['state'], total: data.total };
}

export class SupabaseDataSource implements PosDataSource {
  private readonly supabase: SupabaseClient;

  constructor(supabase: SupabaseClient) {
    this.supabase = supabase;
  }

  async listActiveCashiers(): Promise<ActiveCashier[]> {
    const { data, error } = await this.supabase
      .from('cashiers')
      .select('id, name, role')
      .eq('active', true)
      .order('name', { ascending: true });
    if (error) throw mapPosError(error);
    return (data ?? []) as ActiveCashier[];
  }

  async verifyPin(cashierId: string, pin: string): Promise<VerifyPinResult> {
    const { data, error } = await this.supabase.rpc('verify_pin', { p_cashier_id: cashierId, p_pin: pin });
    if (error) {
      if (error.message === 'pin_locked') return { status: 'locked' };
      throw mapPosError(error);
    }
    if (!data) return { status: 'invalid' };
    return { status: 'ok', cashierSessionId: data as string };
  }

  async endCashierSession(cashierSessionId: string): Promise<void> {
    const { error } = await this.supabase.rpc('end_cashier_session', { p_cashier_session_id: cashierSessionId });
    if (error) throw mapPosError(error);
  }

  async listMenu(): Promise<MenuCategory[]> {
    const [categories, products, modifiers, links] = await Promise.all([
      this.supabase.from('categories').select('id, name, sort_order').eq('active', true).order('sort_order').order('name'),
      // Menu order, not alphabetical (DESIGN.md / the design screens follow the order products
      // were entered in, e.g. "Hamburguesa sencilla, mixta, doble carne, Mixta doble carne, de
      // pollo"): created_at first, id as the tiebreaker for rows created in the same instant.
      this.supabase.from('products').select('id, category_id, name, price, created_at').eq('active', true).order('created_at').order('id'),
      this.supabase.from('modifiers').select('id, name, price_delta').eq('active', true).order('name'),
      this.supabase.from('product_modifiers').select('product_id, modifier_id'),
    ]);
    for (const result of [categories, products, modifiers, links]) {
      if (result.error) throw mapPosError(result.error);
    }

    const modifiersById = new Map((modifiers.data ?? []).map((m) => [m.id as string, m]));
    const modifierIdsByProduct = new Map<string, string[]>();
    for (const link of links.data ?? []) {
      const list = modifierIdsByProduct.get(link.product_id as string) ?? [];
      list.push(link.modifier_id as string);
      modifierIdsByProduct.set(link.product_id as string, list);
    }

    const productsByCategory = new Map<string, MenuCategory['products']>();
    for (const product of products.data ?? []) {
      const modifierIds = modifierIdsByProduct.get(product.id as string) ?? [];
      const productModifiers = modifierIds
        .map((id) => modifiersById.get(id))
        .filter((m): m is NonNullable<typeof m> => m != null)
        .map((m) => ({ id: m.id as string, name: m.name as string, priceDelta: m.price_delta as number }));

      const list = productsByCategory.get(product.category_id as string) ?? [];
      list.push({
        id: product.id as string,
        categoryId: product.category_id as string,
        name: product.name as string,
        price: product.price as number,
        modifiers: productModifiers,
      });
      productsByCategory.set(product.category_id as string, list);
    }

    return (categories.data ?? []).map((category) => ({
      id: category.id as string,
      name: category.name as string,
      products: productsByCategory.get(category.id as string) ?? [],
    }));
  }

  async submitTakeaway(cashierSessionId: string, input: SubmitTakeawayInput, cashTendered?: number): Promise<OrderResult> {
    const { data, error } = await this.supabase.rpc('submit_takeaway', {
      p_cashier_session_id: cashierSessionId,
      p_input: input,
      p_cash_tendered: cashTendered ?? null,
    });
    if (error) throw mapPosError(error);
    return toOrderResult(data);
  }

  async openTab(cashierSessionId: string, input: OpenTabInput): Promise<OrderResult> {
    const { data, error } = await this.supabase.rpc('open_tab', { p_cashier_session_id: cashierSessionId, p_input: input });
    if (error) throw mapPosError(error);
    return toOrderResult(data);
  }

  async addRound(cashierSessionId: string, input: AddRoundInput): Promise<AddRoundResult> {
    const { data, error } = await this.supabase.rpc('add_round', { p_cashier_session_id: cashierSessionId, p_input: input });
    if (error) throw mapPosError(error);
    return { ...toOrderResult(data), roundId: data.roundId, roundNo: data.roundNo };
  }

  async voidLine(cashierSessionId: string, input: VoidLineInput): Promise<OrderResult> {
    const { data, error } = await this.supabase.rpc('void_line', { p_cashier_session_id: cashierSessionId, p_input: input });
    if (error) throw mapPosError(error);
    return toOrderResult(data);
  }

  async closeTab(cashierSessionId: string, input: CloseTabInput, cashTendered?: number): Promise<OrderResult> {
    const { data, error } = await this.supabase.rpc('close_tab', {
      p_cashier_session_id: cashierSessionId,
      p_input: input,
      p_cash_tendered: cashTendered ?? null,
    });
    if (error) throw mapPosError(error);
    return toOrderResult(data);
  }

  async listOpenTabs(): Promise<OpenTabSummary[]> {
    const { data, error } = await this.supabase
      .from('orders')
      .select(
        `id, table_number, series, seq,
         order_events(kind),
         order_rounds(id, round_no),
         order_lines(id, product_name, unit_price, quantity,
           line_voids(id),
           order_line_modifiers(modifier_name, price_delta))`,
      )
      .eq('type', 'dine_in')
      .order('created_at', { ascending: true });
    if (error) throw mapPosError(error);

    interface Row {
      id: string;
      table_number: number;
      series: string;
      seq: number;
      order_events: { kind: string }[];
      order_rounds: { id: string; round_no: number }[];
      order_lines: {
        id: string;
        product_name: string;
        unit_price: number;
        quantity: number;
        // line_id is unique, so PostgREST embeds this as a to-one relationship: null or one row.
        line_voids: { id: string } | null;
        order_line_modifiers: { modifier_name: string; price_delta: number }[];
      }[];
    }
    const rows = (data ?? []) as unknown as Row[];
    const isOpen = (order: Row) => !order.order_events.some((e) => e.kind === 'closed' || e.kind === 'voided');

    return rows.filter(isOpen).map((order) => {
      const lines = order.order_lines.map((line) => ({
        id: line.id,
        productName: line.product_name,
        modifiers: line.order_line_modifiers.map((m) => m.modifier_name),
        voided: line.line_voids != null,
      }));
      const total = order.order_lines
        .filter((line) => line.line_voids == null)
        .reduce((sum, line) => {
          const unit = line.unit_price + line.order_line_modifiers.reduce((s, m) => s + m.price_delta, 0);
          return sum + unit * line.quantity;
        }, 0);

      return {
        orderId: order.id,
        orderNumber: `${order.series}${order.seq}`,
        tableNumber: order.table_number,
        total,
        rounds: order.order_rounds.map((r) => ({ id: r.id, roundNo: r.round_no })).sort((a, b) => a.roundNo - b.roundNo),
        lines,
      };
    });
  }

  async markRoundDelivered(cashierSessionId: string, roundId: string): Promise<void> {
    const { error } = await this.supabase.rpc('mark_round_delivered', {
      p_cashier_session_id: cashierSessionId,
      p_round_id: roundId,
    });
    if (error) throw mapPosError(error);
  }

  async listKitchenQueue(): Promise<KitchenQueueRound[]> {
    const { data, error } = await this.supabase
      .from('order_rounds')
      .select(
        `id, round_no, created_at,
         order:orders!inner(id, table_number, series, seq, order_events(kind)),
         round_status_events(status),
         order_lines(quantity, product_name, order_line_modifiers(modifier_name))`,
      )
      .order('created_at', { ascending: true });
    if (error) throw mapPosError(error);

    // Cast past postgrest-js's select-string type inference: it does not handle the `order:`
    // alias on an !inner embed well, so this shapes the response explicitly instead.
    interface Row {
      id: string;
      round_no: number;
      created_at: string;
      order: { id: string; table_number: number | null; series: string; seq: number; order_events: { kind: string }[] };
      round_status_events: { status: string }[];
      order_lines: { quantity: number; product_name: string; order_line_modifiers: { modifier_name: string }[] }[];
    }
    const rows = (data ?? []) as unknown as Row[];

    return rows
      .filter((round) => !round.round_status_events.some((s) => s.status === 'entregado'))
      .filter((round) => !round.order.order_events.some((e) => e.kind === 'voided'))
      .map((round) => ({
        roundId: round.id,
        orderId: round.order.id,
        orderNumber: `${round.order.series}${round.order.seq}`,
        tableNumber: round.order.table_number,
        roundNo: round.round_no,
        createdAt: round.created_at,
        lines: round.order_lines.map((l) => ({
          quantity: l.quantity,
          productName: l.product_name,
          modifiers: l.order_line_modifiers.map((m) => m.modifier_name),
        })),
      }));
  }

  async listPrintJobs(orderIds: string[]): Promise<PrintJobStatus[]> {
    if (orderIds.length === 0) return [];
    const { data, error } = await this.supabase
      .from('print_jobs')
      .select('id, order_id, printer, payload, status, reprint, reprint_of, created_at')
      .in('order_id', orderIds)
      .order('created_at', { ascending: true });
    if (error) throw mapPosError(error);

    return (data ?? []).map((job) => ({
      id: job.id as string,
      orderId: job.order_id as string | null,
      printer: job.printer as PrintJobStatus['printer'],
      kind: (job.payload as { kind: PrintJobStatus['kind'] }).kind,
      status: job.status as PrintJobState,
      reprint: job.reprint as boolean,
      reprintOf: job.reprint_of as string | null,
      createdAt: job.created_at as string,
    }));
  }

  async requestReprint(cashierSessionId: string, reprintId: string, jobId: string): Promise<void> {
    const { error } = await this.supabase.rpc('request_reprint', {
      p_id: reprintId,
      p_cashier_session_id: cashierSessionId,
      p_job_id: jobId,
    });
    if (error) throw mapPosError(error);
  }

  async listAgentHeartbeats(): Promise<AgentHeartbeatStatus[]> {
    const { data, error } = await this.supabase.from('agent_heartbeats').select('seen_at, printers');
    if (error) throw mapPosError(error);
    return (data ?? []).map((row) => ({
      seenAt: row.seen_at as string,
      printers: (row.printers ?? {}) as AgentHeartbeatStatus['printers'],
    }));
  }

  async hasOpenCashSession(): Promise<boolean> {
    const { data, error } = await this.supabase
      .from('cash_sessions')
      .select('id, cash_closes(id)')
      .order('created_at', { ascending: false })
      .limit(1);
    if (error) throw mapPosError(error);
    // cash_session_id is unique on cash_closes, so PostgREST embeds it as a to-one relationship.
    const latest = data?.[0] as { id: string; cash_closes: { id: string } | null } | undefined;
    return latest != null && latest.cash_closes == null;
  }

  async openCashSession(cashierSessionId: string, id: string, openingAmount: number): Promise<void> {
    const { error } = await this.supabase.rpc('open_cash_session', {
      p_id: id,
      p_cashier_session_id: cashierSessionId,
      p_opening_amount: openingAmount,
    });
    if (error) throw mapPosError(error);
  }

  subscribeToChanges(onChange: () => void, onConnectionChange?: (connected: boolean) => void): () => void {
    let channel: RealtimeChannel | null = this.supabase.channel('pos-changes');
    for (const table of REALTIME_TABLES) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table }, () => onChange());
    }
    channel.subscribe((status) => {
      onConnectionChange?.(status === 'SUBSCRIBED');
    });

    return () => {
      if (channel) void this.supabase.removeChannel(channel);
      channel = null;
    };
  }
}
