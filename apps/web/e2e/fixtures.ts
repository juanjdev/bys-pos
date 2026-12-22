import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

function status(): Record<string, string | undefined> {
  const raw = execFileSync(`${repoRoot}node_modules/.bin/supabase`, ['status', '-o', 'json', '--workdir', repoRoot], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(raw) as Record<string, string | undefined>;
}

// Reads the local stack's URL and keys from the CLI, exactly like tests/global-setup.ts.
// Values are passed to the dev server and the seeding client, never printed.
export function supabaseEnv() {
  const s = status();
  const url = s.API_URL;
  const anonKey = s.ANON_KEY ?? s.PUBLISHABLE_KEY;
  const serviceKey = s.SERVICE_ROLE_KEY ?? s.SECRET_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error('supabase status did not return the API URL and keys');
  }
  return { url, anonKey, serviceKey };
}

// A service-role client for assertions against the database directly (e.g. checking that a
// session was ended server-side), never used to drive the app itself.
export function serviceClient(): SupabaseClient {
  const { url, serviceKey } = supabaseEnv();
  return createClient(url, serviceKey, clientOptions);
}

export interface SeededLocation {
  stationEmail: string;
  stationPassword: string;
  nonAdminEmail: string;
  nonAdminPassword: string;
  cashierId: string;
  cashierName: string;
  cashierPin: string;
}

// Seeds one fresh location with a station account, an admin (owner) and an active cashier,
// the same way supabase/tests/fixture.ts and apps/web/tests/fixture.ts do for Vitest.
export async function seedLocation(): Promise<SeededLocation> {
  const { url, anonKey, serviceKey } = supabaseEnv();
  const service: SupabaseClient = createClient(url, serviceKey, clientOptions);
  const password = 'Playwright-password-2026';
  const locationId = randomUUID();

  const { error: locationError } = await service.from('locations').insert({ id: locationId, name: 'Buenas y Santas (e2e)' });
  if (locationError) throw new Error(locationError.message);

  async function createMember(role: 'station' | 'admin', displayName: string) {
    const email = `${role}-${randomUUID()}@test.local`;
    const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
    if (created.error || !created.data.user) throw new Error(created.error?.message ?? 'createUser failed');

    const { error } = await service
      .from('members')
      .insert({ user_id: created.data.user.id, location_id: locationId, role, display_name: displayName });
    if (error) throw new Error(error.message);
    return { email, password };
  }

  const station = await createMember('station', 'Caja');
  const owner = await createMember('admin', 'Papá');

  const ownerClient: SupabaseClient = createClient(url, anonKey, clientOptions);
  const signIn = await ownerClient.auth.signInWithPassword({ email: owner.email, password: owner.password });
  if (signIn.error) throw new Error(signIn.error.message);

  const cashierId = randomUUID();
  const cashierName = 'Marta';
  const cashierPin = '1234';
  const { error: cashierError } = await ownerClient.rpc('upsert_cashier', {
    p_id: cashierId,
    p_name: cashierName,
    p_role: 'cashier',
    p_pin: cashierPin,
  });
  if (cashierError) throw new Error(cashierError.message);

  // The station account is a real, non-admin member: reused to check that the admin login
  // refuses a correct password on the wrong role.
  return {
    stationEmail: station.email,
    stationPassword: station.password,
    nonAdminEmail: station.email,
    nonAdminPassword: station.password,
    cashierId,
    cashierName,
    cashierPin,
  };
}

export async function hasNoHorizontalScroll(page: { evaluate: <T>(fn: () => T) => Promise<T> }): Promise<boolean> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  return overflow.scrollWidth <= overflow.clientWidth;
}
