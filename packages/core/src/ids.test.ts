import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { newId } from './ids.ts';

describe('ids', () => {
  it('generates time-ordered UUIDv7 values', () => {
    const ids = Array.from({ length: 50 }, () => newId());

    for (const id of ids) expect(z.uuidv7().safeParse(id).success).toBe(true);
    expect([...ids].sort()).toEqual(ids);
  });
});
