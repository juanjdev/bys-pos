import { menuChangedDetail, type MenuChangedDetail } from '@bys/core';

// Every write RPC raises a plain Postgres exception whose message is one of these codes (see
// supabase/migrations/*.sql). This is the one place that turns a code into Spanish copy the
// cashier screen can show directly, so a new error code is mapped once, not wherever it happens
// to surface.
const MESSAGES: Record<string, string> = {
  payment_mismatch: 'Los pagos no suman el total del pedido.',
  table_has_open_tab: 'Esta mesa ya tiene una cuenta abierta.',
  table_required: 'Ingresa el número de mesa.',
  no_open_cash_session: 'Abre la caja para cobrar.',
  tab_not_open: 'Esta cuenta ya no está abierta.',
  reason_required: 'Escribe un motivo para anular.',
  insufficient_cash: 'El efectivo entregado es menor al total en efectivo.',
  line_not_found: 'No se encontró esa línea del pedido.',
  cashier_session_required: 'Tu sesión expiró. Vuelve a ingresar tu PIN.',
  not_allowed: 'Tu sesión expiró. Vuelve a ingresar tu PIN.',
  cash_session_already_open: 'Ya hay una caja abierta.',
  duplicate_id: 'Ocurrió un problema al enviar el pedido. Intenta de nuevo.',
  round_not_found: 'No se encontró esa ronda.',
  order_voided: 'Este pedido fue anulado.',
  print_job_not_found: 'No se encontró el trabajo de impresión.',
};

const DEFAULT_MESSAGE = 'No se pudo completar la operación. Intenta de nuevo.';

export type PosErrorCode = 'menu_changed' | (string & {});

export class PosError extends Error {
  readonly code: PosErrorCode;
  readonly menuChanged?: MenuChangedDetail;

  constructor(code: PosErrorCode, message: string, menuChanged?: MenuChangedDetail) {
    super(message);
    this.name = 'PosError';
    this.code = code;
    if (menuChanged) this.menuChanged = menuChanged;
  }
}

interface RawPostgrestError {
  message: string;
  details?: string | null;
}

// Supabase surfaces a `raise exception 'code' using detail = '...'` as { message: code, details }.
export function mapPosError(error: RawPostgrestError): PosError {
  const code = error.message;

  if (code === 'menu_changed') {
    try {
      const detail = menuChangedDetail.parse(JSON.parse(error.details ?? '{}'));
      return new PosError(code, 'El precio o la disponibilidad de algunos productos cambió.', detail);
    } catch {
      return new PosError(code, 'El precio o la disponibilidad de algunos productos cambió.');
    }
  }

  return new PosError(code, MESSAGES[code] ?? DEFAULT_MESSAGE);
}
