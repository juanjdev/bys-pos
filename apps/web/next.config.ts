import type { NextConfig } from 'next';

// Kept portable on purpose: no Vercel-only features (KV, Blob, Edge Config, Cron, @vercel/* SDKs),
// so the app can move to another host at step 10 without code changes.
const nextConfig: NextConfig = {
  // Lets the Playwright dev server (apps/web/playwright.config.ts) connect over 127.0.0.1
  // without the dev-only cross-origin warning; has no effect in production.
  allowedDevOrigins: ['127.0.0.1', 'localhost'],
  // The cashier rail's "Salir" button sits bottom-left (DESIGN.md "Layout"), the dev indicator's
  // own default corner; without this it overlaps and swallows clicks under `next dev` (including
  // Playwright's). Dev-only, no effect in production.
  devIndicators: { position: 'top-right' },
};

export default nextConfig;
