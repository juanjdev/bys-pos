import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { newId } from '@bys/core';
import { inject } from 'vitest';

const env = inject('supabase');
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
const password = 'Fixture-password-2026';

export const service = createClient(env.url, env.serviceKey, clientOptions);

export function anonClient(): SupabaseClient {
  return createClient(env.url, env.anonKey, clientOptions);
}

// Same credentials as `service`; a separate instance per test keeps auth.admin calls isolated.
export function adminClient(): SupabaseClient {
  return createClient(env.url, env.serviceKey, clientOptions);
}

async function must<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data;
}

interface Member {
  email: string;
  password: string;
  client: SupabaseClient;
}

async function createMember(locationId: string, role: 'station' | 'print_agent' | 'admin', displayName: string): Promise<Member> {
  const email = `${role}-${newId()}@test.local`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  await must(
    service.from('members').insert({ user_id: created.data.user.id, location_id: locationId, role, display_name: displayName }),
  );

  const client = anonClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(signIn.error.message);
  return { email, password, client };
}

export async function createLocation() {
  const locationId = newId();
  await must(service.from('locations').insert({ id: locationId, name: 'Buenas y Santas (test)' }));

  const station = await createMember(locationId, 'station', 'Caja');
  const owner = await createMember(locationId, 'admin', 'Papá');
  const agent = await createMember(locationId, 'print_agent', 'Agente');

  const cashierId = newId();
  const inactiveCashierId = newId();
  await must(owner.client.rpc('upsert_cashier', { p_id: cashierId, p_name: 'Marta', p_role: 'cashier', p_pin: '1234' }));
  await must(
    owner.client.rpc('upsert_cashier', { p_id: inactiveCashierId, p_name: 'Retirado', p_role: 'cashier', p_pin: '5555', p_active: false }),
  );

  return {
    locationId,
    station: station.client,
    stationEmail: station.email,
    stationPassword: station.password,
    owner: owner.client,
    ownerEmail: owner.email,
    ownerPassword: owner.password,
    agent: agent.client,
    agentEmail: agent.email,
    agentPassword: agent.password,
    cashierId,
    cashierName: 'Marta',
    inactiveCashierId,
  };
}

export type Fixture = Awaited<ReturnType<typeof createLocation>>;

export async function call<T = unknown>(client: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  return must(client.rpc(fn, args)) as Promise<T>;
}

// A minimal menu for order tests: one category, one product with one linked modifier.
export async function seedMenu(locationId: string) {
  const categoryId = newId();
  const productId = newId();
  const modifierId = newId();

  await must(service.from('categories').insert({ id: categoryId, location_id: locationId, name: 'Hamburguesas' }));
  await must(
    service.from('products').insert({ id: productId, location_id: locationId, category_id: categoryId, name: 'Sencilla', price: 15000 }),
  );
  await must(service.from('modifiers').insert({ id: modifierId, location_id: locationId, name: 'Queso extra', price_delta: 3000 }));
  await must(service.from('product_modifiers').insert({ product_id: productId, modifier_id: modifierId, location_id: locationId }));

  return { categoryId, productId, productName: 'Sencilla', productPrice: 15000, modifierId, modifierName: 'Queso extra', modifierPrice: 3000 };
}

// Verifies the fixture cashier's PIN against the station client, the same way the cashier
// screen does, to get a cashier_session_id the order RPCs require.
export async function cashierSession(f: Fixture, pin = '1234'): Promise<string> {
  const sessionId = await must(f.station.rpc('verify_pin', { p_cashier_id: f.cashierId, p_pin: pin }));
  if (!sessionId) throw new Error('verify_pin did not return a session id');
  return sessionId as string;
}
