import { expect, test } from '@playwright/test';
import { hasNoHorizontalScroll, openCashSession, seedLocation } from './fixtures';

const viewports = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

for (const viewport of viewports) {
  test.describe(`estación y PIN (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport });

    test('inicia sesión en la estación, prueba un PIN incorrecto y entra con el correcto', async ({ page }) => {
      const location = await seedLocation();
      // Since step 6, the cashier home needs an open cash session (see
      // features/cash/open-cash-session-form.tsx); this test is about the station/PIN login,
      // not that gate, so it is opened ahead of time.
      await openCashSession(location);

      await page.goto('/cashier');
      await expect(page.getByRole('heading', { name: 'Configuración de la estación' })).toBeVisible();
      // The sign-in form is client-side only (createBrowserClient), unlike the admin login's
      // server action: wait for hydration so the click is handled by React, not the browser's
      // default GET form submission.
      await page.waitForLoadState('networkidle');

      await page.getByLabel('Correo de la estación').fill(location.stationEmail);
      await page.getByLabel('Contraseña').fill(location.stationPassword);
      await page.getByRole('button', { name: 'Configurar estación' }).click();

      await expect(page.getByRole('heading', { name: '¿Quién eres?' })).toBeVisible();
      await page.getByRole('button', { name: location.cashierName, exact: true }).click();

      const keypad = page.getByRole('button', { name: 'Borrar' }).locator('..');
      await expect(keypad).toBeVisible();
      await expect(keypad).toBeInViewport();
      expect(await hasNoHorizontalScroll(page)).toBe(true);

      for (const digit of '0000') {
        await page.getByRole('button', { name: digit, exact: true }).click();
      }
      await expect(page.getByText('PIN incorrecto', { exact: true })).toBeVisible();

      for (const digit of location.cashierPin) {
        await page.getByRole('button', { name: digit, exact: true }).click();
      }
      await expect(page.getByRole('heading', { name: `Bienvenido, ${location.cashierName}` })).toBeVisible();
      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });
  });
}
