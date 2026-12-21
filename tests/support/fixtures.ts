import { test as base, expect, Page } from '@playwright/test';
import { baseURL } from '../../playwright.config';
import { waitForMapRendered } from './helpers';

export type GirafeOptions = {
  skipOnboarding: boolean;
  /** Admin basic auth (BASICAUTH=True) */
  loggedIn: boolean;
  startPath: string;
};

export type GirafeFixtures = {
  /** Splash screen gone and map drawn */
  page: Page;
};

export const ADMIN = { username: 'admin', password: 'admin' };
const ADMIN_AUTHORIZATION = `Basic ${Buffer.from(`${ADMIN.username}:${ADMIN.password}`).toString('base64')}`;

export const test = base.extend<GirafeOptions & GirafeFixtures>({
  skipOnboarding: [true, { option: true }],
  loggedIn: [false, { option: true }],
  startPath: ['', { option: true }],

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
      // GMF sends no 401 challenge, so the browser never sends the credentials: add the header ourselves.
      // Page routes run before context routes, so patchConfig/patchThemes keep it.
      await page.route(`${new URL(baseURL).origin}/**`, (route) =>
        route.fallback({ headers: { ...route.request().headers(), authorization: ADMIN_AUTHORIZATION } })
      );
    }
    if (skipOnboarding) {
      await page.addInitScript((url) => {
        // Preferences are stored in localStorage under the base URL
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
