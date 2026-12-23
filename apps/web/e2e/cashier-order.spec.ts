import { formatCop } from '@bys/core';
import { expect, test } from '@playwright/test';
import { loginAsCashier, openCashSession, seedLocation, seedMenu, serviceClient } from './fixtures';

// Functional flows (step 6 verify): not a layout check, so these run once at the smaller kiosk
// viewport rather than doubling every scenario at both 1024x768 and 1366x768 like the
// login/PIN specs do.
test.use({ viewport: { width: 1024, height: 768 } });

async function addProduct(page: import('@playwright/test').Page, productName: string, withModifier = false) {
  await page.getByRole('button', { name: new RegExp(productName) }).click();
  if (withModifier) await page.getByLabel('Queso extra').check();
  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
}

async function payExactCash(page: import('@playwright/test').Page, amount: number) {
  await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
  for (const digit of String(amount)) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Agregar pago', exact: true }).click();
  for (const digit of String(amount)) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar pago', exact: true }).click();
}

test('takeaway with a mixed payment creates exactly one order, one kitchen ticket and one receipt', async ({ page }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);

  await addProduct(page, menu.productName);
  await page.getByRole('button', { name: /^Cobrar/ }).click();

  await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
  for (const digit of '10000') await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Agregar pago', exact: true }).click();

  await page.getByRole('button', { name: 'Tarjeta', exact: true }).click();
  for (const digit of '5000') await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Agregar pago', exact: true }).click();

  await expect(page.getByText('Pago completo')).toBeVisible();
  for (const digit of '10000') await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar pago', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Pedido enviado' })).toBeVisible();
  await expect(page.getByText('Ticket de cocina')).toBeVisible();
  await expect(page.getByText('Recibo')).toBeVisible();

  const service = serviceClient();
  const { data: orders } = await service.from('orders').select('id').eq('location_id', location.locationId);
  expect(orders).toHaveLength(1);

  const { data: jobs } = await service.from('print_jobs').select('payload').eq('order_id', orders![0]!.id);
  const kinds = (jobs ?? []).map((j) => (j.payload as { kind: string }).kind).sort();
  expect(kinds).toEqual(['kitchen_round', 'receipt']);
});

test('a tab with 2 rounds and 1 voided line prints 2 kitchen tickets plus 1 void ticket, and the total excludes the void', async ({
  page,
}) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);

  await page.getByRole('radio', { name: 'Mesa', exact: true }).click();
  await page.getByRole('button', { name: 'Elegir mesa', exact: true }).click();
  await page.getByRole('button', { name: '7', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar mesa', exact: true }).click();

  await addProduct(page, menu.productName);
  await page.getByRole('button', { name: 'Abrir mesa', exact: true }).click();

  await expect(page.getByText('Mesa 7')).toBeVisible();
  await expect(page.getByText('1 ronda', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: 'Agregar', exact: true }).click();
  await addProduct(page, menu.productName);
  await page.getByRole('button', { name: 'Enviar ronda a cocina', exact: true }).click();

  await expect(page.getByText('2 rondas', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: 'Ver líneas', exact: true }).click();
  // Void the second line (round 2's); the first line stays, so the total keeps only its price.
  await page.getByRole('button', { name: 'Anular línea', exact: true }).nth(1).click();
  await page.getByRole('button', { name: 'Cliente canceló', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar anulación', exact: true }).click();

  await expect(page.getByText('Anulada', { exact: true })).toBeVisible();
  await expect(page.getByText(formatCop(menu.productPrice), { exact: false })).toBeVisible();

  const service = serviceClient();
  const { data: orders } = await service.from('orders').select('id').eq('location_id', location.locationId);
  expect(orders).toHaveLength(1);

  const { data: jobs } = await service.from('print_jobs').select('payload').eq('order_id', orders![0]!.id);
  const kinds = (jobs ?? []).map((j) => (j.payload as { kind: string }).kind).sort();
  expect(kinds).toEqual(['kitchen_round', 'kitchen_round', 'line_void']);
});

test('a network drop keeps the draft; once back online, the submit is not duplicated', async ({ page, context }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);

  await addProduct(page, menu.productName);
  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await page.getByRole('button', { name: 'Efectivo', exact: true }).click();
  for (const digit of String(menu.productPrice)) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: 'Agregar pago', exact: true }).click();
  for (const digit of String(menu.productPrice)) await page.getByRole('button', { name: digit, exact: true }).click();

  await context.setOffline(true);
  await expect(page.getByText(/^Sin conexión\. El pedido se guarda/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Esperando conexión…', exact: true })).toBeVisible();

  // The draft is written to localStorage on every change (features/orders/draft.ts), so it is
  // already saved at this point; prove it directly instead of reloading while still offline
  // (Chromium's network emulation blocks the same-origin navigation a reload needs too, since
  // this SPA has no offline-serving cache).
  const draftWhileOffline = await page.evaluate(() => localStorage.getItem('bys-order-draft'));
  expect(draftWhileOffline).toContain(menu.productId);

  await context.setOffline(false);
  await page.reload();
  await page.waitForLoadState('networkidle');
  const draftAfterReload = await page.evaluate(() => localStorage.getItem('bys-order-draft'));
  expect(draftAfterReload).toBe(draftWhileOffline);
  // The draft (lines, type, table) survived, but the in-progress payment step did not -- it was
  // never persisted, only the order being built was (features/orders/draft.ts). Pay again with
  // the same product still in the cart; submit_takeaway reuses the same draft.orderId, so even
  // if the earlier, never-sent attempt had somehow reached the server this would not duplicate it.
  // Since step 2 the cart line shows the name and quantity separately (CartLine), not "1× name".
  const cartLine = page.locator('li', { hasText: menu.productName });
  await expect(cartLine).toBeVisible();
  await expect(cartLine.getByText('1', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await payExactCash(page, menu.productPrice);
  await expect(page.getByRole('heading', { name: 'Pedido enviado' })).toBeVisible();

  const service = serviceClient();
  const { data: orders } = await service.from('orders').select('id').eq('location_id', location.locationId);
  expect(orders).toHaveLength(1);
});

test('the kitchen queue shows a round, and "Entregado" removes it', async ({ page }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);

  await page.getByRole('radio', { name: 'Mesa', exact: true }).click();
  await page.getByRole('button', { name: 'Elegir mesa', exact: true }).click();
  await page.getByRole('button', { name: '3', exact: true }).click();
  await page.getByRole('button', { name: 'Confirmar mesa', exact: true }).click();
  await addProduct(page, menu.productName);
  await page.getByRole('button', { name: 'Abrir mesa', exact: true }).click();

  await page.getByRole('button', { name: 'Cocina', exact: true }).click();
  await expect(page.getByText('Mesa 3', { exact: false })).toBeVisible();

  await page.getByRole('button', { name: 'Entregado', exact: true }).click();
  await expect(page.getByText('No hay rondas en cocina.')).toBeVisible();
});

test('"Reimprimir" creates a new reprint job linked to the original', async ({ page }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);

  await addProduct(page, menu.productName);
  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await payExactCash(page, menu.productPrice);
  await expect(page.getByRole('heading', { name: 'Pedido enviado' })).toBeVisible();

  const service = serviceClient();
  const { data: orders } = await service.from('orders').select('id').eq('location_id', location.locationId);
  const orderId = orders![0]!.id;
  const { data: receiptJob } = await service.from('print_jobs').select('id').eq('order_id', orderId).eq('printer', 'cashier').single();

  // No print agent runs in these tests, so the job would stay "pending" forever; simulate the
  // agent reporting a failure, the normal path to a manual reprint.
  const { error } = await service.from('print_jobs').update({ status: 'unknown' }).eq('id', receiptJob!.id);
  if (error) throw new Error(error.message);

  await expect(page.getByRole('button', { name: 'Reimprimir', exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Reimprimir', exact: true }).first().click();

  await expect
    .poll(async () => {
      const { data } = await service.from('print_jobs').select('id').eq('reprint_of', receiptJob!.id);
      return data?.length ?? 0;
    })
    .toBe(1);
});

test('menu_changed refreshes the price and resubmits after confirmation', async ({ page }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);
  await loginAsCashier(page, location);

  await addProduct(page, menu.productName);

  const service = serviceClient();
  const newPrice = menu.productPrice + 2000;
  const { error } = await service.from('products').update({ price: newPrice }).eq('id', menu.productId);
  if (error) throw new Error(error.message);

  await page.getByRole('button', { name: /^Cobrar/ }).click();
  await payExactCash(page, menu.productPrice);

  await expect(page.getByRole('heading', { name: 'El menú cambió' })).toBeVisible();
  await expect(page.getByText(new RegExp(`cambió a ${formatCop(newPrice).replace(/[.$]/g, '\\$&')}`))).toBeVisible();
  await page.getByRole('button', { name: 'Entendido, continuar', exact: true }).click();

  await expect(page.getByText(`Total: ${formatCop(newPrice)}`)).toBeVisible();
  await payExactCash(page, newPrice);

  await expect(page.getByRole('heading', { name: 'Pedido enviado' })).toBeVisible();

  const { data: orders } = await service.from('orders').select('id, order_lines(unit_price)').eq('location_id', location.locationId);
  expect(orders).toHaveLength(1);
  expect(orders![0]!.order_lines[0]!.unit_price).toBe(newPrice);
});
