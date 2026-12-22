import { expect, test, type Page } from '@playwright/test';
import { loginAsCashier, openCashSession, seedLocation, seedMenu, serviceClient } from './fixtures';

test.use({ viewport: { width: 1024, height: 768 } });

async function addProduct(page: Page, productName: string) {
  await page.getByRole('button', { name: new RegExp(productName) }).click();
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
}

async function openTabAt(page: Page, table: string, productName: string) {
  await page.getByRole('button', { name: 'Mesa', exact: true }).click();
  await page.getByRole('button', { name: 'Elegir mesa', exact: true }).click();
  await page.getByRole('button', { name: table, exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar mesa', exact: true }).click();
  await addProduct(page, productName);
  await page.getByRole('button', { name: 'Abrir mesa', exact: true }).click();
  await expect(page.getByText(`Mesa ${table}`)).toBeVisible();
}

// The server handles the request, but the browser is told it failed: what a dropped response looks like.
async function loseNextResponse(page: Page, rpc: string) {
  await page.route(
    `**/rest/v1/rpc/${rpc}`,
    async (route) => {
      await route.fetch();
      await route.abort('failed');
    },
    { times: 1 },
  );
}

test('retrying a round whose response was lost succeeds without creating a second round', async ({ page }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);
  await openTabAt(page, '4', menu.productName);

  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await addProduct(page, menu.productName);
  await loseNextResponse(page, 'add_round');
  await page.getByRole('button', { name: 'Enviar ronda a cocina', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  const retry = page.waitForResponse('**/rest/v1/rpc/add_round');
  await page.getByRole('button', { name: 'Enviar ronda a cocina', exact: true }).click();
  expect((await retry).ok()).toBe(true);
  await expect(page.getByRole('button', { name: 'Enviar ronda a cocina', exact: true })).toBeHidden();

  await expect(page.getByText('2 rondas', { exact: false })).toBeVisible();
  const service = serviceClient();
  const { data: orders } = await service.from('orders').select('id').eq('location_id', location.locationId);
  const { data: rounds } = await service.from('order_rounds').select('id').eq('order_id', orders![0]!.id);
  expect(rounds).toHaveLength(2);
  const { data: jobs } = await service.from('print_jobs').select('payload').eq('order_id', orders![0]!.id);
  expect((jobs ?? []).filter((j) => (j.payload as { kind: string }).kind === 'kitchen_round')).toHaveLength(2);
});

test('retrying "Abrir caja" after a lost response opens the workspace instead of getting stuck', async ({ page }) => {
  const location = await seedLocation();
  await seedMenu(location.locationId);
  await loginAsCashier(page, location, { waitForWorkspace: false });

  await expect(page.getByRole('heading', { name: 'Abre la caja para cobrar' })).toBeVisible();
  await loseNextResponse(page, 'open_cash_session');
  await page.getByRole('button', { name: 'Abrir caja', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Abrir caja', exact: true }).click();

  await expect(page.getByRole('heading', { name: `Bienvenido, ${location.cashierName}` })).toBeVisible();
  const { data: sessions } = await serviceClient().from('cash_sessions').select('id').eq('location_id', location.locationId);
  expect(sessions).toHaveLength(1);
});

test('voiding a line waits for the connection while offline', async ({ page, context }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);
  await openTabAt(page, '5', menu.productName);

  await page.getByRole('button', { name: 'Ver líneas', exact: true }).click();
  await page.getByRole('button', { name: 'Anular línea', exact: true }).first().click();
  await page.getByRole('button', { name: 'Cliente canceló', exact: true }).click();
  await context.setOffline(true);

  await expect(page.getByRole('button', { name: 'Esperando conexión…', exact: true })).toBeDisabled();
  await context.setOffline(false);
  await expect(page.getByRole('button', { name: 'Confirmar anulación', exact: true })).toBeEnabled();
});

test('a menu change that removes every item returns to the menu instead of an empty payment', async ({ page }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);

  await addProduct(page, menu.productName);
  await serviceClient().from('products').update({ active: false }).eq('location_id', location.locationId);
  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
  for (const digit of String(menu.productPrice)) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Agregar pago', exact: true }).click();
  for (const digit of String(menu.productPrice)) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar pago', exact: true }).click();

  await page.getByRole('button', { name: 'Entendido, continuar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Agregar pago', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: /^Cobrar/ })).toBeDisabled();
});
