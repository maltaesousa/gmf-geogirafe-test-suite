import { defineConfig, devices } from '@playwright/test';
// app.localhost is resolved by the browsers but not by Node on Windows
import './tests/support/localhost-dns';

// URL of the geoportal installed by install.ps1
export const baseURL = process.env.GMF_URL ?? 'https://app.localhost:5757/';

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // The geoportal runs on the local Docker Desktop, keep the load reasonable
  workers: 4,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL,
    // Self-signed certificate of the development HAProxy
    ignoreHTTPSErrors: true,
    locale: 'en-US',
    timezoneId: 'Europe/Zurich',
    viewport: { width: 1600, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // The requests of a service worker are not routed by Playwright (patchConfig, patchThemes, loggedIn).
    // The GeoGirafe login needs it: use { serviceWorkers: 'allow' } in these tests.
    serviceWorkers: 'block',
    // ignoreHTTPSErrors doesn't apply to the service worker script
    launchOptions: { args: ['--ignore-certificate-errors'] }
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1600, height: 900 } } }]
});
