import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { TestProject } from 'vitest/node';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

// Reads the local stack's URL and keys from the CLI, exactly like supabase/tests/global-setup.ts.
// Values are passed to the integration tests, never printed.
export default function setup(project: TestProject) {
  let raw: string;
  try {
    raw = execFileSync(`${repoRoot}node_modules/.bin/supabase`, ['status', '-o', 'json', '--workdir', repoRoot], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    throw new Error('Local Supabase is not running. Start Docker, then run: pnpm --filter @bys/db start');
  }

  const status = JSON.parse(raw) as Record<string, string | undefined>;
  const url = status.API_URL;
  const anonKey = status.ANON_KEY ?? status.PUBLISHABLE_KEY;
  const serviceKey = status.SERVICE_ROLE_KEY ?? status.SECRET_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error('supabase status did not return the API URL and keys');
  }

  project.provide('supabase', { url, anonKey, serviceKey });
}

declare module 'vitest' {
  export interface ProvidedContext {
    supabase: { url: string; anonKey: string; serviceKey: string };
  }
}
