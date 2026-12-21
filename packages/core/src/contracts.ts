import { z } from 'zod';
import { orderTypes } from './orders.ts';
import { paymentMethods, paymentBalance } from './payments.ts';
import { orderTotal } from './totals.ts';

const id = z.uuidv7();
const ref = z.uuid();
const cop = z.int().nonnegative();
const positiveCop = z.int().positive();
const text = z.string().trim().min(1);
const reason = text.max(200);

export const modifierInput = z.strictObject({
  id,
  modifierId: ref,
  modifierName: text,
  priceDelta: cop,
});

export const lineInput = z.strictObject({
  id,
  productId: ref,
  productName: text,
  unitPrice: cop,
  quantity: z.int().positive(),
  modifiers: z.array(modifierInput),
});

export const paymentInput = z.strictObject({
  id,
  method: z.enum(paymentMethods),
  amount: positiveCop,
});

export const submitTakeawayInput = z
  .strictObject({
    orderId: id,
    roundId: id,
    lines: z.array(lineInput).min(1),
    payments: z.array(paymentInput).min(1),
  })
  .superRefine((input, ctx) => {
    if (paymentBalance(orderTotal(input.lines), input.payments) !== 0) {
      ctx.addIssue({ code: 'custom', path: ['payments'], message: 'Payments must add up to the order total' });
    }
  });

export const openTabInput = z.strictObject({
  orderId: id,
  roundId: id,
  tableNumber: z.int().positive(),
  lines: z.array(lineInput).min(1),
});

export const addRoundInput = z.strictObject({
  orderId: id,
  roundId: id,
  lines: z.array(lineInput).min(1),
});

export const voidLineInput = z.strictObject({
  voidId: id,
  lineId: id,
  reason,
});

export const voidOrderInput = z.strictObject({
  voidId: id,
  orderId: id,
  reason,
});

export const closeTabInput = z.strictObject({
  orderId: id,
  payments: z.array(paymentInput),
});

// Returned in the error detail when a submit was priced with a stale menu, so the cashier
// can refresh the draft with current prices and confirm instead of starting over.
export const menuChangedDetail = z.strictObject({
  products: z.array(z.strictObject({ productId: ref, name: text, price: cop, available: z.boolean() })),
  modifiers: z.array(
    z.strictObject({ productId: ref, modifierId: ref, name: text, priceDelta: cop, available: z.boolean() }),
  ),
});

const ticketLine = z.strictObject({
  quantity: z.int().positive(),
  productName: text,
  modifiers: z.array(text),
});

const receiptLine = ticketLine.extend({ lineTotal: cop });

const tableNumber = z.int().positive().nullable();

export const printJobPayload = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('kitchen_round'),
    orderNumber: text,
    orderType: z.enum(orderTypes),
    tableNumber,
    roundNo: z.int().positive(),
    createdAt: z.iso.datetime(),
    lines: z.array(ticketLine).min(1),
  }),
  z.strictObject({
    kind: z.literal('line_void'),
    orderNumber: text,
    tableNumber,
    roundNo: z.int().positive(),
    reason,
    createdAt: z.iso.datetime(),
    line: ticketLine,
  }),
  z.strictObject({
    kind: z.literal('order_void'),
    orderNumber: text,
    orderType: z.enum(orderTypes),
    tableNumber,
    reason,
    createdAt: z.iso.datetime(),
    rounds: z
      .array(z.strictObject({ roundNo: z.int().positive(), lines: z.array(ticketLine).min(1) }))
      .min(1),
  }),
  z.strictObject({
    kind: z.literal('drawer_kick'),
    createdAt: z.iso.datetime(),
  }),
  z.strictObject({
    kind: z.literal('receipt'),
    orderNumber: text,
    orderType: z.enum(orderTypes),
    tableNumber,
    createdAt: z.iso.datetime(),
    lines: z.array(receiptLine).min(1),
    total: cop,
    payments: z.array(z.strictObject({ method: z.enum(paymentMethods), amount: positiveCop })),
    cashTendered: cop.nullable(),
    openDrawer: z.boolean(),
  }),
]);

export type ModifierInput = z.infer<typeof modifierInput>;
export type LineInput = z.infer<typeof lineInput>;
export type PaymentInput = z.infer<typeof paymentInput>;
export type SubmitTakeawayInput = z.infer<typeof submitTakeawayInput>;
export type OpenTabInput = z.infer<typeof openTabInput>;
export type AddRoundInput = z.infer<typeof addRoundInput>;
export type VoidLineInput = z.infer<typeof voidLineInput>;
export type VoidOrderInput = z.infer<typeof voidOrderInput>;
export type CloseTabInput = z.infer<typeof closeTabInput>;
export type PrintJobPayload = z.infer<typeof printJobPayload>;
export type MenuChangedDetail = z.infer<typeof menuChangedDetail>;
