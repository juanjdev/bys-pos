import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { loginAsCashier, openCashSession, seedLocation, seedMenu, serviceClient } from './fixtures';

// Review finding: hover styles must be gated behind @media (hover: hover) (Tailwind 4's hover:
// variant already is -- confirmed directly in the built CSS, see the report), so a touch screen
// never keeps a hover outline on the last tapped tile. `hasTouch: true` makes Chromium report
// `(hover: none)` / `(hover: hover): false`, the same as a real touchscreen with no mouse.
test.use({ hasTouch: true, viewport: { width: 1024, height: 768 } });

test('a tapped product tile keeps its default border, not the hover one', async ({ page }) => {
  const location = await seedLocation();
  const menu = await seedMenu(location.locationId);
  await openCashSession(location);

  // A second, modifier-free product: tapping it adds it in one tap instead of opening the
  // modifier picker dialog, which is what this test needs to check.
  const productName = 'Gaseosa personal';
  const { error } = await serviceClient()
    .from('products')
    .insert({ id: randomUUID(), location_id: location.locationId, category_id: menu.categoryId, name: productName, price: 3_500 });
  if (error) throw new Error(error.message);

  await loginAsCashier(page, location);

  const isHoverCapable = await page.evaluate(() => matchMedia('(hover: hover)').matches);
  expect(isHoverCapable).toBe(false);

  const tile = page.getByRole('button', { name: new RegExp(productName) });
  const defaultBorderColor = await tile.evaluate((el) => getComputedStyle(el).borderColor);

  await tile.tap();

  // Re-query: adding the product changes the tile's content (quantity badge) but not its
  // identity as the same button.
  const afterTap = page.getByRole('button', { name: new RegExp(productName) });
  const borderAfterTap = await afterTap.evaluate((el) => getComputedStyle(el).borderColor);
  expect(borderAfterTap).toBe(defaultBorderColor);
});
