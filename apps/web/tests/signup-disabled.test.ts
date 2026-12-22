import { describe, expect, it } from 'vitest';
import { newId } from '@bys/core';
import { anonClient } from './fixture';

describe('sign-up', () => {
  it('is disabled for anonymous sign-up', async () => {
    const client = anonClient();
    const { error } = await client.auth.signUp({ email: `new-${newId()}@test.local`, password: 'Whatever-2026' });
    expect(error).not.toBeNull();
  });
});
