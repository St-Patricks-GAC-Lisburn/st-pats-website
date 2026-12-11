import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests against the built site, using the frozen test data in tests/e2e/data
 * (E2E_DATA=1): the same pages and results on every run. See docs/TESTING.md.
 */
const PORT = 4400;

export default defineConfig({
  testDir: 'tests/e2e',
  // Member login needs a local Supabase: playwright.auth.config.ts (npm run test:e2e:auth).
  testIgnore: ['**/auth/**'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Locally, use the installed Chrome (no browser download); CI installs Playwright's Chromium.
    channel: process.env.CI ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'mobile', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 900 } } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT}`,
    url: `http://localhost:${PORT}/`,
    env: { E2E_DATA: '1' },
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
