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
  locationId: string;
  stationEmail: string;
  stationPassword: string;
  agentEmail: string;
  agentPassword: string;
  ownerEmail: string;
  ownerPassword: string;
  nonAdminEmail: string;
  nonAdminPassword: string;
  cashierId: string;
  cashierName: string;
  cashierPin: string;
}

// Seeds one fresh location with a station account, an admin (owner), a print agent account and
// an active cashier, the same way supabase/tests/fixture.ts and apps/web/tests/fixture.ts do for
// Vitest.
export async function seedLocation(): Promise<SeededLocation> {
  const { url, anonKey, serviceKey } = supabaseEnv();
  const service: SupabaseClient = createClient(url, serviceKey, clientOptions);
  const password = 'Playwright-password-2026';
  const locationId = randomUUID();

  const { error: locationError } = await service.from('locations').insert({ id: locationId, name: 'Buenas y Santas (e2e)' });
  if (locationError) throw new Error(locationError.message);

  async function createMember(role: 'station' | 'admin' | 'print_agent', displayName: string) {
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
  const agent = await createMember('print_agent', 'Agente');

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
    locationId,
    stationEmail: station.email,
    stationPassword: station.password,
    agentEmail: agent.email,
    agentPassword: agent.password,
    ownerEmail: owner.email,
    ownerPassword: owner.password,
    nonAdminEmail: station.email,
    nonAdminPassword: station.password,
    cashierId,
    cashierName,
    cashierPin,
  };
}

// The cookie name @supabase/supabase-js derives by default: `sb-<project-ref>-auth-token`,
// where the ref is the first label of the API host (see SupabaseClient's defaultStorageKey).
// For the local stack that host is 127.0.0.1, so the ref is "127".
function authCookieName(url: string): string {
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`;
}

export interface SessionCookie {
  name: string;
  value: string;
}

// Signs in without going through a browser form, so tests can check what a role's *session*
// is allowed to see (station, print_agent) even when that role has no login UI of its own (the
// print agent only ever authenticates from apps/print-agent, never through this web app).
// @supabase/ssr stores the session as a cookie encoded the same way createBrowserClient would
// (cookieEncoding defaults to "base64url": a "base64-" prefix plus the base64url JSON), so
// injecting this cookie before the first request is equivalent to a real sign-in.
export async function sessionCookie(email: string, password: string): Promise<SessionCookie> {
  const { url, anonKey } = supabaseEnv();
  const client = createClient(url, anonKey, clientOptions);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(error?.message ?? 'sign-in failed');

  const value = `base64-${Buffer.from(JSON.stringify(data.session), 'utf8').toString('base64url')}`;
  return { name: authCookieName(url), value };
}

export interface SeededMenu {
  categoryId: string;
  categoryName: string;
  productId: string;
  productName: string;
  productPrice: number;
  modifierId: string;
  modifierName: string;
  modifierPrice: number;
}

// One category, one product with one linked modifier: enough for the order flows under test.
export async function seedMenu(locationId: string): Promise<SeededMenu> {
  const service = serviceClient();
  const categoryId = randomUUID();
  const productId = randomUUID();
  const modifierId = randomUUID();
  const categoryName = 'Hamburguesas';
  const productName = 'Sencilla';
  const productPrice = 15000;
  const modifierName = 'Queso extra';
  const modifierPrice = 3000;

  const { error: categoryError } = await service.from('categories').insert({ id: categoryId, location_id: locationId, name: categoryName });
  if (categoryError) throw new Error(categoryError.message);

  const inserts = await Promise.all([
    service.from('products').insert({ id: productId, location_id: locationId, category_id: categoryId, name: productName, price: productPrice }),
    service.from('modifiers').insert({ id: modifierId, location_id: locationId, name: modifierName, price_delta: modifierPrice }),
  ]);
  for (const result of inserts) if (result.error) throw new Error(result.error.message);

  const { error } = await service.from('product_modifiers').insert({ product_id: productId, modifier_id: modifierId, location_id: locationId });
  if (error) throw new Error(error.message);

  return { categoryId, categoryName, productId, productName, productPrice, modifierId, modifierName, modifierPrice };
}

// Opens a cash session the same way the cashier screen does (verify_pin, then
// open_cash_session), so order/payment flows do not each have to drive the "Abrir caja" UI.
export async function openCashSession(location: SeededLocation, openingAmount = 0): Promise<void> {
  const { url, anonKey } = supabaseEnv();
  const station = createClient(url, anonKey, clientOptions);
  const signIn = await station.auth.signInWithPassword({ email: location.stationEmail, password: location.stationPassword });
  if (signIn.error) throw new Error(signIn.error.message);

  const { data: cashierSessionId, error: pinError } = await station.rpc('verify_pin', {
    p_cashier_id: location.cashierId,
    p_pin: location.cashierPin,
  });
  if (pinError || !cashierSessionId) throw new Error(pinError?.message ?? 'verify_pin did not return a session id');

  const { error } = await station.rpc('open_cash_session', {
    p_id: randomUUID(),
    p_cashier_session_id: cashierSessionId,
    p_opening_amount: openingAmount,
  });
  if (error) throw new Error(error.message);
}

// Drives the real station login + PIN flow (see station-pin.spec.ts), landing on /cashier/home
// with the given cashier signed in.
export async function loginAsCashier(
  page: import('@playwright/test').Page,
  location: SeededLocation,
  options: { waitForWorkspace?: boolean } = {},
): Promise<void> {
  await page.goto('/cashier');
  await page.waitForLoadState('networkidle');
  await page.getByLabel('Correo de la estación').fill(location.stationEmail);
  await page.getByLabel('Contraseña').fill(location.stationPassword);
  await page.getByRole('button', { name: 'Configurar estación' }).click();

  await page.getByRole('heading', { name: '¿Quién eres?' }).waitFor();
  await page.getByRole('button', { name: location.cashierName, exact: true }).click();
  for (const digit of location.cashierPin) {
    await page.getByRole('button', { name: digit, exact: true }).click();
  }
  if (options.waitForWorkspace === false) return;
  // Since step 2, the cashier shell's header title ("Nuevo pedido") replaces the old
  // "Bienvenido, {name}" heading; the cashier's name now lives in the header's subtitle line
  // instead.
  await page.getByRole('heading', { name: 'Nuevo pedido' }).waitFor();
}

export async function hasNoHorizontalScroll(page: { evaluate: <T>(fn: () => T) => Promise<T> }): Promise<boolean> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  return overflow.scrollWidth <= overflow.clientWidth;
}

export interface TextOverflow {
  tag: string;
  className: string;
  text: string;
  scrollWidth: number;
  clientWidth: number;
}

/**
 * Finds every element whose own text is wider than its box (the DESIGN.md
 * anti-slop rule "No truncated text"), ignoring elements that scroll on
 * purpose (e.g. the data table's horizontal-scroll wrapper) and the one
 * component the design doc explicitly allows to clip after two lines (the
 * product tile name). Shared by e2e/dev-ui.spec.ts and e2e/cashier-overflow.spec.ts.
 */
export async function findTextOverflow(page: { evaluate: <T>(fn: () => T) => Promise<T> }): Promise<TextOverflow[]> {
  return page.evaluate(() => {
    const offenders: TextOverflow[] = [];
    const all = document.querySelectorAll<HTMLElement>('body *');
    for (const el of all) {
      const hasDirectText = Array.from(el.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 0,
      );
      if (!hasDirectText) continue;
      if (el.classList.contains('line-clamp-2')) continue;
      if (el.scrollWidth > el.clientWidth + 1) {
        offenders.push({
          tag: el.tagName,
          className: el.className,
          text: (el.textContent ?? '').trim().slice(0, 80),
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
        });
      }
    }
    return offenders;
  });
}
