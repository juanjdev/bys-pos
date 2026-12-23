import { expect, test } from '@playwright/test';
import { hasNoHorizontalScroll, openCashSession, seedLocation, serviceClient } from './fixtures';

const LOCKED_MESSAGE = 'Este cajero quedó bloqueado por varios PIN incorrectos. Espera unos minutos e intenta de nuevo.';
const MAX_PIN_ATTEMPTS = 8;

const viewports = [
  { width: 1024, height: 768 },
  { width: 1366, height: 768 },
];

async function openStation(page: import('@playwright/test').Page, location: Awaited<ReturnType<typeof seedLocation>>) {
  await page.goto('/cashier');
  // See station-pin.spec.ts: the sign-in form only works once React has hydrated.
  await page.waitForLoadState('networkidle');

  await page.getByLabel('Correo de la estación').fill(location.stationEmail);
  await page.getByLabel('Contraseña').fill(location.stationPassword);
  await page.getByRole('button', { name: 'Configurar estación' }).click();

  await expect(page.getByRole('heading', { name: '¿Quién eres?' })).toBeVisible();
}

for (const viewport of viewports) {
  test.describe(`sesión de cajero (${viewport.width}x${viewport.height})`, () => {
    test.use({ viewport });

    test('"Salir" (antes "Cambiar cajero") termina la sesión en el servidor y vuelve a la lista de cajeros', async ({ page }) => {
      // Fresh location and cashier for this test, so it never shares lockout or session state
      // with the others.
      const location = await seedLocation();
      const service = serviceClient();
      // Since step 6, the cashier home needs an open cash session; this test is about
      // "Cambiar cajero" ending the session, not that gate, so it is opened ahead of time.
      await openCashSession(location);

      await openStation(page, location);
      await page.getByRole('button', { name: location.cashierName, exact: true }).click();
      for (const digit of location.cashierPin) {
        await page.getByRole('button', { name: digit, exact: true }).click();
      }
      await expect(page.getByRole('heading', { name: 'Nuevo pedido' })).toBeVisible();
      await expect(page.getByText(location.cashierName, { exact: false })).toBeVisible();

      const { data: openSession, error: openError } = await service
        .from('cashier_sessions')
        .select('id, ended_at')
        .eq('cashier_id', location.cashierId)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();
      if (openError) throw new Error(openError.message);
      expect(openSession.ended_at).toBeNull();

      const storedBefore = await page.evaluate(() => sessionStorage.getItem('bys-cashier-session'));
      expect(storedBefore).not.toBeNull();

      // The rail's "Salir" nav item is the step 2 cashier shell's equivalent of the old
      // "Cambiar cajero" button: it ends the cashier session the same way.
      await page.getByRole('button', { name: 'Salir' }).click();

      await expect(page.getByRole('heading', { name: '¿Quién eres?' })).toBeVisible();
      expect(await hasNoHorizontalScroll(page)).toBe(true);

      const storedAfter = await page.evaluate(() => sessionStorage.getItem('bys-cashier-session'));
      expect(storedAfter).toBeNull();

      const { data: endedSession, error: endedError } = await service
        .from('cashier_sessions')
        .select('ended_at')
        .eq('id', openSession.id)
        .single();
      if (endedError) throw new Error(endedError.message);
      expect(endedSession.ended_at).not.toBeNull();
    });

    test('bloquea el PIN tras varios intentos fallidos y muestra el mensaje en español', async ({ page }) => {
      // A fresh cashier (from a fresh seedLocation), so this run's lockout never depends on, or
      // leaks into, another test's attempts.
      const location = await seedLocation();
      const wrongPin = location.cashierPin === '0000' ? '1111' : '0000';

      await openStation(page, location);
      await page.getByRole('button', { name: location.cashierName, exact: true }).click();

      const lockedText = page.getByText(LOCKED_MESSAGE, { exact: true });
      const invalidText = page.getByText('PIN incorrecto', { exact: true });

      let locked = false;
      for (let attempt = 0; attempt < MAX_PIN_ATTEMPTS && !locked; attempt++) {
        for (const digit of wrongPin) {
          await page.getByRole('button', { name: digit, exact: true }).click();
        }
        await expect(invalidText.or(lockedText)).toBeVisible();
        locked = await lockedText.isVisible();
      }

      expect(locked).toBe(true);
      expect(await hasNoHorizontalScroll(page)).toBe(true);
    });
  });
}
