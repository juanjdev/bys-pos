import { describe, expect, it } from 'vitest';
import { newId } from './ids.ts';
import { drawerOpeningReasons, recordDrawerOpeningInput } from './drawer.ts';

const base = { id: newId() };

describe('drawer opening reasons', () => {
  it('offers the five presets in order', () => {
    expect(drawerOpeningReasons.map((r) => r.label)).toEqual([
      'Pago a proveedor',
      'Compra',
      'Cambio/sencillo',
      'Emergencia',
      'Otro',
    ]);
  });

  it('opens immediately for reasons that move no money', () => {
    expect(recordDrawerOpeningInput.safeParse({ ...base, reason: 'Emergencia' }).success).toBe(true);
    expect(recordDrawerOpeningInput.safeParse({ ...base, reason: 'Otro', note: 'Revisar billete' }).success).toBe(true);
    expect(
      recordDrawerOpeningInput.safeParse({ ...base, reason: 'Emergencia', movement: { id: newId(), amount: 1000, direction: 'out' } })
        .success,
    ).toBe(false);
  });

  it('requires an amount for reasons that move money', () => {
    expect(recordDrawerOpeningInput.safeParse({ ...base, reason: 'Pago a proveedor' }).success).toBe(false);
    expect(
      recordDrawerOpeningInput.safeParse({
        ...base,
        reason: 'Pago a proveedor',
        movement: { id: newId(), amount: 20000, direction: 'out' },
      }).success,
    ).toBe(true);
  });

  it('only lets change go in either direction; payments and purchases take cash out', () => {
    const movement = (direction: 'in' | 'out') => ({ id: newId(), amount: 5000, direction });

    expect(recordDrawerOpeningInput.safeParse({ ...base, reason: 'Compra', movement: movement('in') }).success).toBe(false);
    expect(recordDrawerOpeningInput.safeParse({ ...base, reason: 'Cambio/sencillo', movement: movement('in') }).success).toBe(true);
    expect(recordDrawerOpeningInput.safeParse({ ...base, reason: 'Cambio/sencillo', movement: movement('out') }).success).toBe(true);
  });

  it('rejects reasons outside the presets', () => {
    expect(recordDrawerOpeningInput.safeParse({ ...base, reason: 'Porque sí' }).success).toBe(false);
  });
});
