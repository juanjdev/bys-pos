import { cashChange, formatCop, type PaymentMethod, type PrintJobPayload } from '@bys/core';
import { TicketBuilder, type CodePage } from './escpos.ts';

export interface TicketOptions {
  codePage: CodePage;
  columns: number;
  reprint: boolean;
  businessName: string;
}

type Payload<K extends PrintJobPayload['kind']> = Extract<PrintJobPayload, { kind: K }>;
type TicketLine = { quantity: number; productName: string; modifiers: string[] };

const methodLabels: Record<PaymentMethod, string> = {
  cash: 'Efectivo',
  card: 'Tarjeta',
  nequi: 'Nequi',
  daviplata: 'Daviplata',
};

const bogotaTime = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

function formatTime(iso: string): string {
  const parts = Object.fromEntries(bogotaTime.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

// Keeps the leading indent; continuation lines hang under the text after a "- " or "+ " marker.
export function wrap(text: string, width: number): string[] {
  const indent = /^\s*/.exec(text)?.[0] ?? '';
  const body = text.slice(indent.length);
  const hanging = indent + (/^[-+] /.test(body) ? '  ' : '');
  const lines: string[] = [];
  let prefix = indent;
  let current = '';
  for (const word of body.split(/\s+/).filter(Boolean)) {
    if (!current) current = prefix + word;
    else if (current.length + 1 + word.length <= width) current += ` ${word}`;
    else {
      lines.push(current);
      prefix = hanging;
      current = prefix + word;
    }
    while (current.length > width) {
      lines.push(current.slice(0, width));
      current = prefix + current.slice(width);
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

function twoColumns(left: string, right: string, columns: number): string[] {
  const lines = wrap(left, columns - right.length - 1);
  const last = lines.pop() ?? '';
  return [...lines, last + ' '.repeat(columns - last.length - right.length) + right];
}

function header(b: TicketBuilder, options: TicketOptions): TicketBuilder {
  b.init();
  if (options.reprint) b.align('center').bold(true).line('*** REIMPRESIÓN ***').bold(false);
  return b;
}

function place(orderType: 'takeaway' | 'dine_in' | null, tableNumber: number | null): string {
  return orderType === 'dine_in' || (orderType === null && tableNumber !== null) ? `MESA ${tableNumber}` : 'PARA LLEVAR';
}

function kitchenLines(b: TicketBuilder, lines: readonly TicketLine[], columns: number) {
  for (const line of lines) {
    b.bold(true).size(1, 2);
    for (const text of wrap(`${line.quantity} x ${line.productName}`, columns)) b.line(text);
    b.size(1, 1).bold(false);
    for (const modifier of line.modifiers) {
      for (const text of wrap(`    - ${modifier}`, columns)) b.line(text);
    }
  }
}

function footer(b: TicketBuilder): Uint8Array {
  return b.feed(3).cut().bytes();
}

function kitchenRound(payload: Payload<'kitchen_round'>, options: TicketOptions): Uint8Array {
  const b = header(new TicketBuilder(options.codePage), options);
  const dineIn = payload.orderType === 'dine_in';
  b.align('center').bold(true).size(2, 2).line(place(payload.orderType, payload.tableNumber)).size(1, 1);
  b.line(dineIn ? `Pedido #${payload.orderNumber} · Ronda ${payload.roundNo}` : `Pedido #${payload.orderNumber}`).bold(false);
  b.line(formatTime(payload.createdAt)).align('left').line('-'.repeat(options.columns));
  kitchenLines(b, payload.lines, options.columns);
  b.line('-'.repeat(options.columns));
  return footer(b);
}

function lineVoid(payload: Payload<'line_void'>, options: TicketOptions): Uint8Array {
  const b = header(new TicketBuilder(options.codePage), options);
  b.align('center').bold(true).size(2, 2).line('ANULADO').size(1, 1);
  b.line(place(null, payload.tableNumber));
  b.line(`Pedido #${payload.orderNumber} · Ronda ${payload.roundNo}`).bold(false);
  b.line(formatTime(payload.createdAt)).align('left').line('-'.repeat(options.columns));
  kitchenLines(b, [payload.line], options.columns);
  b.line('-'.repeat(options.columns));
  for (const text of wrap(`Motivo: ${payload.reason}`, options.columns)) b.line(text);
  return footer(b);
}

function orderVoid(payload: Payload<'order_void'>, options: TicketOptions): Uint8Array {
  const b = header(new TicketBuilder(options.codePage), options);
  b.align('center').bold(true).size(2, 2).line('ANULADO').size(1, 1);
  b.line('PEDIDO COMPLETO').line(place(payload.orderType, payload.tableNumber));
  b.line(`Pedido #${payload.orderNumber}`).bold(false);
  b.line(formatTime(payload.createdAt)).align('left').line('-'.repeat(options.columns));
  for (const round of payload.rounds) {
    b.bold(true).line(`Ronda ${round.roundNo}`).bold(false);
    kitchenLines(b, round.lines, options.columns);
  }
  b.line('-'.repeat(options.columns));
  for (const text of wrap(`Motivo: ${payload.reason}`, options.columns)) b.line(text);
  return footer(b);
}

function receipt(payload: Payload<'receipt'>, options: TicketOptions): Uint8Array {
  const { columns } = options;
  const b = header(new TicketBuilder(options.codePage), options);
  b.align('center').bold(true).size(1, 2).line(options.businessName).size(1, 1).bold(false);
  b.line(`Pedido #${payload.orderNumber}`);
  b.line(payload.orderType === 'dine_in' ? `Mesa ${payload.tableNumber}` : 'Para llevar');
  b.line(formatTime(payload.createdAt)).align('left').line('-'.repeat(columns));

  for (const line of payload.lines) {
    for (const text of twoColumns(`${line.quantity} x ${line.productName}`, formatCop(line.lineTotal), columns)) b.line(text);
    for (const modifier of line.modifiers) {
      for (const text of wrap(`   + ${modifier}`, columns)) b.line(text);
    }
  }

  b.line('-'.repeat(columns)).bold(true);
  for (const text of twoColumns('TOTAL', formatCop(payload.total), columns)) b.line(text);
  b.bold(false);
  for (const payment of payload.payments) {
    for (const text of twoColumns(methodLabels[payment.method], formatCop(payment.amount), columns)) b.line(text);
  }
  if (payload.cashTendered !== null) {
    const cash = payload.payments.filter((p) => p.method === 'cash').reduce((sum, p) => sum + p.amount, 0);
    for (const text of twoColumns('Recibido', formatCop(payload.cashTendered), columns)) b.line(text);
    for (const text of twoColumns('Cambio', formatCop(cashChange(cash, payload.cashTendered)), columns)) b.line(text);
  }

  b.feed(1).align('center').line('¡Gracias por su compra!').align('left').feed(3).cut();
  if (payload.openDrawer) b.kick();
  return b.bytes();
}

export function renderTicket(payload: PrintJobPayload, options: TicketOptions): Uint8Array {
  switch (payload.kind) {
    case 'kitchen_round':
      return kitchenRound(payload, options);
    case 'line_void':
      return lineVoid(payload, options);
    case 'order_void':
      return orderVoid(payload, options);
    case 'receipt':
      return receipt(payload, options);
    case 'drawer_kick':
      return new TicketBuilder(options.codePage).init().kick().bytes();
  }
}
