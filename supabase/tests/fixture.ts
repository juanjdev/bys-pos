import { spawn } from 'node:child_process';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { newId, type LineInput, type PaymentInput } from '@bys/core';
import { expect, inject } from 'vitest';

const env = inject('supabase');
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };
const password = 'Fixture-password-2026';

export const service = createClient(env.url, env.serviceKey, clientOptions);

export function anonClient(): SupabaseClient {
  return createClient(env.url, env.anonKey, clientOptions);
}

async function must<T>(promise: PromiseLike<{ data: T; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(error.message);
  return data;
}

async function createMember(locationId: string, role: 'station' | 'print_agent' | 'admin', displayName: string) {
  const email = `${role}-${newId()}@test.local`;
  const created = await service.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) throw new Error(created.error.message);
  await must(
    service.from('members').insert({ user_id: created.data.user.id, location_id: locationId, role, display_name: displayName }),
  );

  const client = anonClient();
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw new Error(signIn.error.message);
  return client;
}

export interface MenuProduct {
  id: string;
  name: string;
  price: number;
}

export interface MenuModifier {
  id: string;
  name: string;
  priceDelta: number;
}

export async function createLocation() {
  const locationId = newId();
  await must(service.from('locations').insert({ id: locationId, name: 'Buenas y Santas (test)' }));

  const station = await createMember(locationId, 'station', 'Caja');
  const owner = await createMember(locationId, 'admin', 'Papá');
  const agent = await createMember(locationId, 'print_agent', 'Agente');

  const cashierId = newId();
  const adminCashierId = newId();
  await must(owner.rpc('upsert_cashier', { p_id: cashierId, p_name: 'Marta', p_role: 'cashier', p_pin: '1234' }));
  await must(owner.rpc('upsert_cashier', { p_id: adminCashierId, p_name: 'Don Luis', p_role: 'admin', p_pin: '9999' }));

  const categoryId = newId();
  const burger: MenuProduct = { id: newId(), name: 'Hamburguesa sencilla', price: 15000 };
  const hotDog: MenuProduct = { id: newId(), name: 'Perro caliente', price: 9000 };
  const soda: MenuProduct = { id: newId(), name: 'Gaseosa', price: 4000 };
  const extraCheese: MenuModifier = { id: newId(), name: 'Queso extra', priceDelta: 3000 };
  const noOnion: MenuModifier = { id: newId(), name: 'Sin cebolla', priceDelta: 0 };

  await must(service.from('categories').insert({ id: categoryId, location_id: locationId, name: 'Comidas' }));
  await must(
    service.from('products').insert(
      [burger, hotDog, soda].map((p) => ({ id: p.id, location_id: locationId, category_id: categoryId, name: p.name, price: p.price })),
    ),
  );
  await must(
    service.from('modifiers').insert(
      [extraCheese, noOnion].map((m) => ({ id: m.id, location_id: locationId, name: m.name, price_delta: m.priceDelta })),
    ),
  );
  await must(
    service.from('product_modifiers').insert([
      { product_id: burger.id, modifier_id: extraCheese.id, location_id: locationId },
      { product_id: burger.id, modifier_id: noOnion.id, location_id: locationId },
      { product_id: hotDog.id, modifier_id: noOnion.id, location_id: locationId },
    ]),
  );

  const cashierSession = await must(station.rpc('verify_pin', { p_cashier_id: cashierId, p_pin: '1234' }));
  const adminSession = await must(station.rpc('verify_pin', { p_cashier_id: adminCashierId, p_pin: '9999' }));

  return {
    locationId,
    station,
    owner,
    agent,
    cashierId,
    adminCashierId,
    cashierSession: cashierSession as string,
    adminSession: adminSession as string,
    menu: { burger, hotDog, soda, extraCheese, noOnion },
  };
}

export type Fixture = Awaited<ReturnType<typeof createLocation>>;

export function line(product: MenuProduct, quantity = 1, modifiers: MenuModifier[] = []): LineInput {
  return {
    id: newId(),
    productId: product.id,
    productName: product.name,
    unitPrice: product.price,
    quantity,
    modifiers: modifiers.map((m) => ({ id: newId(), modifierId: m.id, modifierName: m.name, priceDelta: m.priceDelta })),
  };
}

export function pay(method: PaymentInput['method'], amount: number): PaymentInput {
  return { id: newId(), method, amount };
}

export async function call<T = unknown>(client: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  return must(client.rpc(fn, args)) as Promise<T>;
}

export async function expectRpcError(client: SupabaseClient, fn: string, args: Record<string, unknown>, code: string) {
  const { error } = await client.rpc(fn, args);
  expect(error?.message).toBe(code);
}

export async function openCash(f: Fixture, openingAmount = 100000, session = f.cashierSession) {
  const id = newId();
  await call(f.station, 'open_cash_session', { p_id: id, p_cashier_session_id: session, p_opening_amount: openingAmount });
  return id;
}

export async function closeCash(f: Fixture, countedAmount: number, session = f.cashierSession) {
  return call<Record<string, unknown>>(f.station, 'close_cash_session', {
    p_id: newId(),
    p_cashier_session_id: session,
    p_counted_amount: countedAmount,
  });
}

export async function takeaway(f: Fixture, lines: LineInput[], payments: PaymentInput[], cashTendered?: number) {
  const orderId = newId();
  const result = await call<{ orderId: string; orderNumber: string; total: number }>(f.station, 'submit_takeaway', {
    p_cashier_session_id: f.cashierSession,
    p_input: { orderId, roundId: newId(), lines, payments },
    p_cash_tendered: cashTendered ?? null,
  });
  return result;
}

export async function printJobs(locationId: string, orderId?: string) {
  let query = service.from('print_jobs').select('*').eq('location_id', locationId).order('created_at');
  if (orderId) query = query.eq('order_id', orderId);
  return must(query) as Promise<{ id: string; printer: string; payload: { kind: string } & Record<string, unknown>; status: string; reprint: boolean }[]>;
}

// Holds the location's cash lock from a separate connection, so tests can check which functions wait for it.
export function holdCashLock(locationId: string, seconds: number): Promise<void> {
  const sql = `begin; select pg_advisory_xact_lock(hashtextextended('cash:${locationId}', 0)); select pg_sleep(${seconds}); commit;`;
  const child = spawn('docker', ['exec', '-i', 'supabase_db_bys-pos', 'psql', '-U', 'postgres', '-d', 'postgres', '-q', '-c', sql], {
    stdio: 'ignore',
  });
  return new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`psql exited with ${code}`))));
  });
}
