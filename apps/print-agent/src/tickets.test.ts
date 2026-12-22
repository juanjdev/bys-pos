import type { PrintJobPayload } from '@bys/core';
import { describe, expect, it } from 'vitest';
import { decodeText } from './escpos.ts';
import { renderTicket, type TicketOptions } from './tickets.ts';

const options: TicketOptions = { codePage: 'cp858', columns: 48, reprint: false, businessName: 'BUENAS Y SANTAS' };
const createdAt = '2026-12-21T18:30:00.000Z';
const render = (payload: PrintJobPayload, extra: Partial<TicketOptions> = {}) => renderTicket(payload, { ...options, ...extra });
const text = (bytes: Uint8Array) => decodeText(bytes, 'cp858');
const endsWith = (bytes: Uint8Array, tail: number[]) => [...bytes.slice(-tail.length)].every((b, i) => b === tail[i]);
const CUT = [0x1d, 0x56, 0x42, 0x00];
const KICK = [0x1b, 0x70, 0x00, 0x19, 0xfa];

describe('kitchen round ticket', () => {
  const round: PrintJobPayload = {
    kind: 'kitchen_round',
    orderNumber: '42',
    orderType: 'dine_in',
    tableNumber: 5,
    roundNo: 2,
    createdAt,
    lines: [
      { quantity: 2, productName: 'Perro caliente', modifiers: ['Sin cebolla'] },
      { quantity: 1, productName: 'Gaseosa', modifiers: [] },
    ],
  };

  it('shows the table, round, Bogota time and only the given items, without prices', () => {
    const ticket = text(render(round));

    expect(ticket).toContain('MESA 5');
    expect(ticket).toContain('Pedido #42 · Ronda 2');
    expect(ticket).toContain('21/12/2026 13:30');
    expect(ticket).toContain('2 x Perro caliente');
    expect(ticket).toContain('- Sin cebolla');
    expect(ticket).toContain('1 x Gaseosa');
    expect(ticket).not.toContain('$');
    expect(ticket).not.toContain('REIMPRESIÓN');
  });

  it('indents modifiers under their item, also when they wrap', () => {
    const ticket = text(
      render({ ...round, lines: [{ quantity: 1, productName: 'Perro caliente', modifiers: ['Sin cebolla y sin salsas de ninguna clase'] }] }, { columns: 32 }),
    );

    expect(ticket).toContain('    - Sin cebolla y sin salsas\n');
    expect(ticket).toContain('\n      de ninguna clase\n');
  });

  it('labels takeaway orders and ends with a cut', () => {
    const bytes = render({ ...round, orderType: 'takeaway', tableNumber: null, roundNo: 1 });

    expect(text(bytes)).toContain('PARA LLEVAR');
    expect(text(bytes)).not.toContain('Ronda');
    expect(endsWith(bytes, CUT)).toBe(true);
  });

  it('marks manual reprints, with the accent encoded for the printer', () => {
    const bytes = render(round, { reprint: true });

    expect(text(bytes)).toContain('*** REIMPRESIÓN ***');
    expect([...bytes]).toContain(0xe0);
  });

  it('wraps long product names to the paper width', () => {
    const ticket = text(
      render({ ...round, lines: [{ quantity: 1, productName: 'Hamburguesa doble con tocineta y queso cheddar extra', modifiers: [] }] }, { columns: 32 }),
    );

    expect(ticket).toContain('1 x Hamburguesa doble con\n');
    expect(ticket).toContain('tocineta y queso cheddar extra');
  });
});

describe('void tickets', () => {
  it('prints ANULADO with only the voided line, table, round and reason', () => {
    const ticket = text(
      render({
        kind: 'line_void',
        orderNumber: '42',
        tableNumber: 5,
        roundNo: 1,
        reason: 'Se equivocó de pedido',
        createdAt,
        line: { quantity: 1, productName: 'Hamburguesa sencilla', modifiers: ['Sin cebolla'] },
      }),
    );

    expect(ticket).toContain('ANULADO');
    expect(ticket).toContain('MESA 5');
    expect(ticket).toContain('Pedido #42 · Ronda 1');
    expect(ticket).toContain('1 x Hamburguesa sencilla');
    expect(ticket).toContain('Motivo: Se equivocó de pedido');
  });

  it('prints a whole-order ANULADO grouped by round', () => {
    const ticket = text(
      render({
        kind: 'order_void',
        orderNumber: '42',
        orderType: 'dine_in',
        tableNumber: 7,
        reason: 'Cliente se fue',
        createdAt,
        rounds: [
          { roundNo: 2, lines: [{ quantity: 2, productName: 'Gaseosa', modifiers: [] }] },
          { roundNo: 3, lines: [{ quantity: 1, productName: 'Salchipapa', modifiers: [] }] },
        ],
      }),
    );

    expect(ticket).toContain('ANULADO');
    expect(ticket).toContain('PEDIDO COMPLETO');
    expect(ticket.indexOf('Ronda 2')).toBeLessThan(ticket.indexOf('2 x Gaseosa'));
    expect(ticket.indexOf('Ronda 3')).toBeLessThan(ticket.indexOf('1 x Salchipapa'));
    expect(ticket).toContain('Motivo: Cliente se fue');
  });
});

describe('receipt', () => {
  const receipt: PrintJobPayload = {
    kind: 'receipt',
    orderNumber: '42',
    orderType: 'takeaway',
    tableNumber: null,
    createdAt,
    lines: [
      { quantity: 1, productName: 'Hamburguesa sencilla', modifiers: ['Queso extra'], lineTotal: 18000 },
      { quantity: 1, productName: 'Gaseosa', modifiers: [], lineTotal: 4000 },
    ],
    total: 22000,
    payments: [
      { method: 'cash', amount: 12000 },
      { method: 'nequi', amount: 10000 },
    ],
    cashTendered: 20000,
    openDrawer: true,
  };

  it('lists lines, total, payments by method and change on the cash portion', () => {
    const ticket = text(render(receipt));

    expect(ticket).toContain('BUENAS Y SANTAS');
    expect(ticket).toMatch(/1 x Hamburguesa sencilla +\$ 18\.000/);
    expect(ticket).toContain('+ Queso extra');
    expect(ticket).toMatch(/TOTAL +\$ 22\.000/);
    expect(ticket).toMatch(/Efectivo +\$ 12\.000/);
    expect(ticket).toMatch(/Nequi +\$ 10\.000/);
    expect(ticket).toMatch(/Recibido +\$ 20\.000/);
    expect(ticket).toMatch(/Cambio +\$ 8\.000/);
  });

  it('aligns amounts to the right edge of the paper', () => {
    const ticket = text(render(receipt, { columns: 40 }));
    const totalLine = ticket.split('\n').find((l) => l.includes('TOTAL')) ?? '';

    expect(totalLine.replace(/[\x00-\x1f]/g, '').endsWith('$ 22.000')).toBe(true);
    expect(totalLine.replace(/\x1b[\x40-\x7f].?|\x1d!.|[\x00-\x1f]/g, '')).toHaveLength(40);
  });

  it('opens the drawer after cutting only when there is cash', () => {
    expect(endsWith(render(receipt), [...CUT, ...KICK])).toBe(true);

    const card = render({ ...receipt, payments: [{ method: 'card', amount: 22000 }], cashTendered: null, openDrawer: false });
    expect(endsWith(card, CUT)).toBe(true);
    expect(text(card)).not.toContain('Cambio');
  });
});

describe('drawer kick', () => {
  it('only opens the drawer, without printing or cutting', () => {
    const bytes = render({ kind: 'drawer_kick', createdAt });
    expect([...bytes]).toEqual([0x1b, 0x40, 0x1b, 0x74, 0x13, ...KICK]);
  });
});
