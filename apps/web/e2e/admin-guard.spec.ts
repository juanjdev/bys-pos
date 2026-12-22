import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type BrowserContext } from '@playwright/test';
import { seedLocation, sessionCookie } from './fixtures';
import { baseURL } from './port';

// Discovers every protected admin route by walking app/(admin)/**/page.tsx, so a new page added
// there without relying on the shared layout's requireAdmin() guard fails this test automatically.
// Route-group folders (in parentheses) do not appear in the URL.
function discoverAdminRoutes(): string[] {
  const adminDir = fileURLToPath(new URL('../app/(admin)', import.meta.url));
  const routes: string[] = [];

  function walk(dir: string, urlPath: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        const isGroup = entry.name.startsWith('(') && entry.name.endsWith(')');
        walk(path.join(dir, entry.name), isGroup ? urlPath : `${urlPath}/${entry.name}`);
      } else if (entry.name === 'page.tsx') {
        routes.push(urlPath || '/');
      }
    }
  }

  walk(adminDir, '');
  return routes;
}

async function signInAs(context: BrowserContext, email: string, password: string) {
  const cookie = await sessionCookie(email, password);
  await context.addCookies([{ ...cookie, url: baseURL }]);
}

const routes = discoverAdminRoutes();

test('at least one protected admin route was discovered', () => {
  expect(routes.length).toBeGreaterThan(0);
});

for (const route of routes) {
  test.describe(`admin route guard: ${route}`, () => {
    test('redirects to the login with no session', async ({ page }) => {
      await page.goto(route);
      await expect(page).toHaveURL(/\/admin\/login$/);
    });

    test('redirects to the login for a station session', async ({ page, context }) => {
      const location = await seedLocation();
      await signInAs(context, location.stationEmail, location.stationPassword);

      await page.goto(route);
      await expect(page).toHaveURL(/\/admin\/login$/);
    });

    test('redirects to the login for a print_agent session', async ({ page, context }) => {
      const location = await seedLocation();
      await signInAs(context, location.agentEmail, location.agentPassword);

      await page.goto(route);
      await expect(page).toHaveURL(/\/admin\/login$/);
    });

    test('is reachable with an admin session', async ({ page, context }) => {
      const location = await seedLocation();
      await signInAs(context, location.ownerEmail, location.ownerPassword);

      await page.goto(route);
      await expect(page).not.toHaveURL(/\/admin\/login$/);
    });
  });
}
