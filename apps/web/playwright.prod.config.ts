import { defineConfig, devices } from '@playwright/test';
import { supabaseEnv } from './e2e/fixtures';
import { PORT, baseURL } from './e2e/port';

const env = supabaseEnv();

// Review finding: run the overflow/truncation check against a production build too, not just
// `next dev` (playwright.config.ts). Only the cashier-overflow spec runs here -- it's the one
// check this duplicate server is for; e2e/dev-ui.spec.ts already skips itself outside
// development (/dev/ui 404s in production) and the rest of the suite doesn't need a second,
// slower run against a build.
//
// NEXT_PUBLIC_* env vars are inlined into the client bundle at build time, so the build and the
// server it starts must see the same Supabase URL/keys; this config always builds immediately
// before starting, rather than reusing a build made with different (or no) env.
export default defineConfig({
  testDir: './e2e',
  testMatch: 'cashier-overflow.spec.ts',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  use: {
    baseURL,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm exec next build && pnpm exec next start --port ${PORT}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: env.url,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: env.anonKey,
      SUPABASE_SERVICE_ROLE_KEY: env.serviceKey,
    },
  },
});
