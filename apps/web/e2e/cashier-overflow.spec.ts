import { expect, test } from '@playwright/test';
import { findTextOverflow, hasNoHorizontalScroll, loginAsCashier, openCashSession, seedLocation, seedMenu, serviceClient } from './fixtures';

// Review finding: removing the blanket `whitespace-nowrap` from Button must not let a long or
// changing label ("Cobrar $ …", "Esperando conexión…") overflow or truncate at 1024px
// (DESIGN.md anti-slop "No truncated text"). Runs against both the dev server
// (playwright.config.ts) and a production build (playwright.prod.config.ts, see
// package.json's test:e2e:prod-overflow) -- unlike /dev/ui, these are the real cashier screens,
// so this spec must pass under both.
const viewports = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

for (const viewport of viewports) {
  test.describe(`Nuevo pedido, overflow at the worst case (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport });

    test('a very long total and "Esperando conexión…" never overflow or truncate', async ({ page, context }) => {
      const location = await seedLocation();
      const menu = await seedMenu(location.locationId);
      await openCashSession(location);

      // Worst-case total: a near-maximum COP price, so "Cobrar $ …" is as long as this menu
      // can make it.
      const { error } = await serviceClient().from('products').update({ price: 999_999_999 }).eq('id', menu.productId);
      if (error) throw new Error(error.message);

      await loginAsCashier(page, location);

      await page.getByRole('button', { name: new RegExp(menu.productName) }).click();
      await page.getByRole('button', { name: 'Agregar', exact: true }).click();
      await expect(page.getByRole('button', { name: /^Cobrar/ })).toBeVisible();

      expect(await hasNoHorizontalScroll(page)).toBe(true);
      expect(await findTextOverflow(page)).toEqual([]);

      // Dine-in's "Abrir mesa" action (a 44px header action, DESIGN.md's size rule) turns into
      // "Esperando conexión…" while offline; that longer, changing label must still fit.
      await page.getByRole('radio', { name: 'Mesa', exact: true }).click();
      await page.getByRole('button', { name: 'Elegir mesa', exact: true }).click();
      await page.getByRole('button', { name: '9', exact: true }).click();
      await page.getByRole('button', { name: 'Confirmar mesa', exact: true }).click();
      await context.setOffline(true);

      await expect(page.getByRole('button', { name: 'Esperando conexión…', exact: true })).toBeVisible();
      expect(await hasNoHorizontalScroll(page)).toBe(true);
      expect(await findTextOverflow(page)).toEqual([]);

      await context.setOffline(false);
    });
  });
}
