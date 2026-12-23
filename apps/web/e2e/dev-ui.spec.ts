import { expect, test } from '@playwright/test';
import { findTextOverflow, hasNoHorizontalScroll } from './fixtures';

const viewports = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

for (const viewport of viewports) {
  test.describe(`/dev/ui (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport });

    test('renders every component with no truncated or overflowing text', async ({ page }) => {
      const response = await page.goto('/dev/ui');
      // /dev/ui 404s outside development (app/(dev)/dev/ui/page.tsx), so this
      // spec only works against `next dev` (what playwright.config.ts's
      // webServer runs). Skip with a clear reason instead of failing on a
      // missing heading when run against a production build (see
      // e2e/cashier-overflow.spec.ts, which runs against both).
      test.skip(response?.status() === 404, '/dev/ui only exists in development; run against `next dev`, not a production build.');
      await expect(page.getByRole('heading', { name: 'Sistema de diseño — Buenas y Santas POS' })).toBeVisible();

      expect(await hasNoHorizontalScroll(page)).toBe(true);
      expect(await findTextOverflow(page)).toEqual([]);
    });
  });
}
