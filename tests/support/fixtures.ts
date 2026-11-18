import { test as base, expect, Page } from '@playwright/test';
import { baseURL } from '../../playwright.config';
import { waitForMapRendered } from './helpers';

export type GirafeOptions = {
  /** Mark the onboarding tour as done, so it doesn't hide the application */
  skipOnboarding: boolean;
  /** Send the basic auth credentials of the admin user (BASICAUTH=True) with every request */
  loggedIn: boolean;
  /** Path (relative to the base URL) opened by the page fixture */
  startPath: string;
};

export type GirafeFixtures = {
  /** The application loaded: splash screen gone and initial map drawn */
  page: Page;
};

export const ADMIN = { username: 'admin', password: 'admin' };
const ADMIN_AUTHORIZATION = `Basic ${Buffer.from(`${ADMIN.username}:${ADMIN.password}`).toString('base64')}`;

export const test = base.extend<GirafeOptions & GirafeFixtures>({
  skipOnboarding: [true, { option: true }],
  loggedIn: [false, { option: true }],
  startPath: ['', { option: true }],

  // API requests of the tests (only to the geoportal), with the basic auth when logged in
  request: async ({ playwright, loggedIn }, use) => {
    const request = await playwright.request.newContext({
      baseURL,
      ignoreHTTPSErrors: true,
      extraHTTPHeaders: loggedIn ? { Authorization: ADMIN_AUTHORIZATION } : undefined
    });
    await use(request);
    await request.dispose();
  },

  page: async ({ page, loggedIn, skipOnboarding, startPath }, use) => {
    if (loggedIn) {
      // The browser sends the basic auth credentials only after a 401 challenge, and GeoMapFish doesn't send
      // one, so add the header on the requests to the geoportal (only, not to the external services).
      // The page routes run before the context routes (patchConfig, patchThemes), the header is kept.
      await page.route(`${new URL(baseURL).origin}/**`, (route) =>
        route.fallback({ headers: { ...route.request().headers(), authorization: ADMIN_AUTHORIZATION } })
      );
    }
    if (skipOnboarding) {
      await page.addInitScript((url) => {
        // The application stores its preferences in the local storage, with the base URL as key
        if (!window.localStorage.getItem(url)) {
          window.localStorage.setItem(url, JSON.stringify({ onboardingTourAlreadyDone: 'true' }));
        }
      }, baseURL);
    }
    await page.goto(startPath);
    await page.locator('div#splash-screen').waitFor({ state: 'detached' });
    await waitForMapRendered(page);
    await use(page);
  }
});

export { expect };
