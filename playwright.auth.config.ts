import { execSync } from 'node:child_process';
import { defineConfig } from '@playwright/test';

/**
 * Member login tests against a local Supabase (docs/plans/member-login.md, docs/TESTING.md).
 * Needs Docker and `npx supabase start`. Reads the local addresses and the public (anon) key from
 * `supabase status`; nothing is written to disk. Run with `npm run test:e2e:auth`.
 */
const PORT = 4400;

function localSupabase(): Record<string, string> {
  let out = '';
  try {
    out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    throw new Error('Local Supabase is not running. Start Docker, then run `npx supabase start`.');
  }
  return Object.fromEntries([...out.matchAll(/^([A-Z_]+)="?([^"\r\n]*)"?$/gm)].map((m) => [m[1]!, m[2]!]));
}

const sb = localSupabase();
process.env.MAILPIT_URL = sb.MAILPIT_URL;
// Test-only: tests/e2e/api/LocalSupabase.ts sets up admins and products in the LOCAL database.
process.env.LOCAL_SUPABASE_URL = sb.API_URL;
process.env.LOCAL_SUPABASE_SERVICE_KEY = sb.SERVICE_ROLE_KEY;
process.env.LOCAL_SUPABASE_ANON_KEY = sb.ANON_KEY; // the public key, as the site uses

export default defineConfig({
  testDir: 'tests/e2e/auth',
  fullyParallel: true,
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: process.env.CI ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 900 } } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT}`,
    url: `http://localhost:${PORT}/account/`,
    env: { E2E_DATA: '1', PUBLIC_SUPABASE_URL: sb.API_URL!, PUBLIC_SUPABASE_ANON_KEY: sb.ANON_KEY! },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
