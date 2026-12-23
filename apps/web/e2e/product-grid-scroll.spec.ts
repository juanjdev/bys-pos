import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { loginAsCashier, openCashSession, seedLocation, serviceClient } from './fixtures';

// Review finding: the product grid must scroll so the last row (Bebidas, or whatever the last
// category is) ends fully visible with the screen's own bottom padding below it, not flush
// against the scroll container's edge, at both kiosk sizes.
const viewports = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

// Enough rows (6+ at 4 columns) to guarantee the grid overflows the 768px-tall viewport and
// actually needs to scroll.
async function seedManyProducts(locationId: string, count: number): Promise<string> {
  const service = serviceClient();
  const categoryId = randomUUID();
  const { error: categoryError } = await service.from('categories').insert({ id: categoryId, location_id: locationId, name: 'Catálogo', sort_order: 1 });
  if (categoryError) throw new Error(categoryError.message);

  for (let i = 1; i <= count; i++) {
    const { error } = await service
      .from('products')
      .insert({ id: randomUUID(), location_id: locationId, category_id: categoryId, name: `Producto ${i}`, price: 1_000 * i });
    if (error) throw new Error(error.message);
  }
  return `Producto ${count}`;
}

for (const viewport of viewports) {
  test.describe(`product grid scroll (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport });

    test('scrolled all the way down, the last tile has the screen bottom padding below it', async ({ page }) => {
      const location = await seedLocation();
      const lastProductName = await seedManyProducts(location.locationId, 24);
      await openCashSession(location);
      await loginAsCashier(page, location);

      await page.getByRole('button', { name: new RegExp(lastProductName) }).waitFor();

      const gap = await page.evaluate((name) => {
        const button = Array.from(document.querySelectorAll('button')).find((el) => el.textContent?.includes(name));
        if (!button) throw new Error(`tile for "${name}" not found`);
        let scroller: HTMLElement | null = button.parentElement;
        while (scroller && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
        if (!scroller) throw new Error('no scrollable ancestor found');

        scroller.scrollTop = scroller.scrollHeight;
        const tileBottom = button.getBoundingClientRect().bottom;
        const scrollerBottom = scroller.getBoundingClientRect().bottom;
        return scrollerBottom - tileBottom;
      }, lastProductName);

      // pb-8 (32px) in the design system; allow a little rounding slack.
      expect(gap).toBeGreaterThanOrEqual(24);
    });
  });
}
