import { defineConfig, devices } from '@playwright/test';
// Resolves app.localhost in Node on Windows
import { BROWSER_ARGS } from './tests/support/localhost-dns';

export const baseURL = process.env.GMF_URL ?? 'https://app.localhost:5757/';

export default defineConfig({
  testDir: 'tests',
  globalSetup: './tests/support/global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // Keep the load on local Docker Desktop reasonable
  workers: 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL,
    actionTimeout: 20_000,
    // Self-signed certificate of the development HAProxy
    ignoreHTTPSErrors: true,
    locale: 'en-US',
    timezoneId: 'Europe/Zurich',
    viewport: { width: 1600, height: 900 },
    // Without the film (screenshots), which takes a third of the run time
    trace: { mode: 'retain-on-failure', screenshots: false, snapshots: true, sources: true },
    screenshot: 'only-on-failure',
    // Service worker requests bypass Playwright routes; the login tests need { serviceWorkers: 'allow' }
    serviceWorkers: 'block',
    launchOptions: { args: BROWSER_ARGS }
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 900 } } }]
});
