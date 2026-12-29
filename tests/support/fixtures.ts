import { APIRequestContext, BrowserContext, test as base, expect, Page, PlaywrightWorkerArgs } from '@playwright/test';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { baseURL } from '../../playwright.config';
import { TestFeatures } from './editing';
import { ADMIN_AUTHORIZATION, waitForApp, waitForMapRendered } from './helpers';

export type GirafeOptions = {
  /** Admin basic auth (BASICAUTH=True) */
  loggedIn: boolean;
  startPath: string;
};

export type GirafeFixtures = {
  /** Splash screen gone and map drawn */
  page: Page;
  testFeatures: TestFeatures;
};

const TILES_DIR = path.join(__dirname, '../../.cache/osm');

/** Kept on the disk: a hanging OpenStreetMap tile blocks rendercomplete, and all the tests load the same ones */
async function cacheOsmTiles(context: BrowserContext) {
  await context.route('https://tile.openstreetmap.org/**', async (route) => {
    const file = path.join(TILES_DIR, new URL(route.request().url()).pathname.slice(1).replaceAll('/', '-'));
    try {
      let body: Buffer | undefined = await readFile(file).catch(() => undefined);
      if (!body) {
        const response = await route.fetch({ timeout: 5_000 });
        body = await response.body();
        if (response.ok()) {
          await mkdir(TILES_DIR, { recursive: true });
          // The other workers never see a partial file
          const partial = `${file}.${process.pid}`;
          await writeFile(partial, body);
          await rename(partial, file);
        }
      }
      await route.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body });
    } catch {
      await route.abort().catch(() => undefined);
    }
  });
}

/** To call before the page is loaded */
export async function skipOnboardingTour(page: Page) {
  await page.addInitScript((url) => {
    // Preferences are stored in localStorage under the URL of the interface
    for (const key of [url, `${url}mobile`]) {
      if (!window.localStorage.getItem(key)) {
        window.localStorage.setItem(key, JSON.stringify({ onboardingTourAlreadyDone: 'true' }));
      }
    }
  }, baseURL);
}

/** Like the page fixture, for when the configuration must be patched before, or for another page */
export async function openApp(
  context: BrowserContext,
  {
    path = '',
    loggedIn = false,
    skipOnboarding = true,
    beforeGoto
  }: { path?: string; loggedIn?: boolean; skipOnboarding?: boolean; beforeGoto?: (page: Page) => void } = {}
): Promise<Page> {
  const page = await context.newPage();
  beforeGoto?.(page);
  if (loggedIn) {
    // GMF sends no 401 challenge, so the browser never sends the credentials: add the header ourselves.
    // Page routes run before context routes, so patchConfig/patchThemes keep it.
    await page.route(`${new URL(baseURL).origin}/**`, (route) =>
      route.fallback({ headers: { ...route.request().headers(), authorization: ADMIN_AUTHORIZATION } })
    );
  }
  if (skipOnboarding) {
    await skipOnboardingTour(page);
  }
  await page.goto(path);
  await waitForApp(page);
  await waitForMapRendered(page);
  return page;
}

function newRequest(playwright: PlaywrightWorkerArgs['playwright'], loggedIn: boolean): Promise<APIRequestContext> {
  return playwright.request.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: loggedIn ? { Authorization: ADMIN_AUTHORIZATION } : undefined
  });
}

export const test = base.extend<GirafeOptions & GirafeFixtures>({
  loggedIn: [false, { option: true }],
  startPath: ['', { option: true }],

  request: async ({ playwright, loggedIn }, use) => {
    const request = await newRequest(playwright, loggedIn);
    await use(request);
    await request.dispose();
  },

  testFeatures: async ({ playwright }, use, testInfo) => {
    const request = await newRequest(playwright, true);
    const features = new TestFeatures(request, testInfo.parallelIndex);
    await use(features);
    await features.deleteAll();
    await request.dispose();
  },

  context: async ({ context }, use) => {
    await cacheOsmTiles(context);
    await use(context);
  },

  page: async ({ context, loggedIn, startPath }, use) => {
    await use(await openApp(context, { path: startPath, loggedIn }));
  }
});

export { expect };
