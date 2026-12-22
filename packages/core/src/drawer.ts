import { z } from 'zod';
import type { CashMovementDirection } from './cash-close.ts';

export interface DrawerOpeningReason {
  label: string;
  movesMoney: boolean;
  directions: readonly CashMovementDirection[];
}

// Presets for the cashier's "Abrir cajón". Reasons that move money record a linked cash movement.
export const drawerOpeningReasons = [
  { label: 'Pago a proveedor', movesMoney: true, directions: ['out'] },
  { label: 'Compra', movesMoney: true, directions: ['out'] },
  { label: 'Cambio/sencillo', movesMoney: true, directions: ['in', 'out'] },
  { label: 'Emergencia', movesMoney: false, directions: [] },
  { label: 'Otro', movesMoney: false, directions: [] },
] as const satisfies readonly DrawerOpeningReason[];

export type DrawerOpeningReasonLabel = (typeof drawerOpeningReasons)[number]['label'];

const reasonLabels = drawerOpeningReasons.map((r) => r.label) as [DrawerOpeningReasonLabel, ...DrawerOpeningReasonLabel[]];

export const recordDrawerOpeningInput = z
  .strictObject({
    id: z.uuidv7(),
    reason: z.enum(reasonLabels),
    note: z.string().trim().max(200).optional(),
    movement: z
      .strictObject({
        id: z.uuidv7(),
        amount: z.int().positive(),
        direction: z.enum(['in', 'out']),
      })
      .optional(),
  })
  .superRefine((input, ctx) => {
    const reason = drawerOpeningReasons.find((r) => r.label === input.reason);
    if (!reason) return;
    if (!reason.movesMoney && input.movement) {
      ctx.addIssue({ code: 'custom', path: ['movement'], message: 'This reason does not move money' });
    }
    if (reason.movesMoney && !input.movement) {
      ctx.addIssue({ code: 'custom', path: ['movement'], message: 'Amount required' });
    }
    if (input.movement && !(reason.directions as readonly string[]).includes(input.movement.direction)) {
      ctx.addIssue({ code: 'custom', path: ['movement', 'direction'], message: 'Direction not allowed for this reason' });
    }
  });

export type RecordDrawerOpeningInput = z.infer<typeof recordDrawerOpeningInput>;
