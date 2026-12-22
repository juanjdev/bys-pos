import { expect, test } from '@playwright/test';
import { hasNoHorizontalScroll, seedLocation } from './fixtures';

const viewports = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

for (const viewport of viewports) {
  test.describe(`admin login (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport });

    test('redirects an anonymous visitor to the admin login', async ({ page }) => {
      await page.goto('/admin');
      await expect(page).toHaveURL(/\/admin\/login$/);
      await expect(page.getByRole('heading', { name: 'Administración' })).toBeVisible();
      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });

    test('refuses a non-admin account and never reaches the dashboard', async ({ page }) => {
      const location = await seedLocation();

      await page.goto('/admin/login');
      await page.getByLabel('Correo').fill(location.nonAdminEmail);
      await page.getByLabel('Contraseña').fill(location.nonAdminPassword);
      await page.getByRole('button', { name: 'Ingresar' }).click();

      await expect(page.getByText('Correo o contraseña incorrectos.', { exact: true })).toBeVisible();
      await expect(page).toHaveURL(/\/admin\/login$/);
      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });
  });
}
