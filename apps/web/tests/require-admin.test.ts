import { beforeAll, describe, expect, it } from 'vitest';
import { resolveAdminActor } from '../features/auth/resolve-admin-actor';
import { anonClient, createLocation, type Fixture } from './fixture';

let f: Fixture;

beforeAll(async () => {
  f = await createLocation();
});

describe('resolveAdminActor', () => {
  it('rejects when there is no session', async () => {
    expect(await resolveAdminActor(anonClient())).toBeNull();
  });

  it('rejects a station session', async () => {
    expect(await resolveAdminActor(f.station)).toBeNull();
  });

  it('rejects a print_agent session', async () => {
    expect(await resolveAdminActor(f.agent)).toBeNull();
  });

  it('accepts an admin session', async () => {
    const actor = await resolveAdminActor(f.owner);
    expect(actor).toEqual({ userId: expect.any(String), displayName: 'Papá' });
  });
});
