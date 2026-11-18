import { BrowserContext, expect, Locator, Page } from '@playwright/test';
import { baseURL } from '../../playwright.config';
import { centerMap, clickOnMap, DEMO, openPanel, treeItem, waitForMapRendered } from './helpers';

/** Expands the demo group and activates the layer demo_edit (no layer is active by default when logged out) */
export async function activateDemoLayer(page: Page) {
  await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
  await treeItem(page, DEMO.layer).click();
  await waitForMapRendered(page, 15_000);
}

/** Queries the seed point of demo_edit (layer activated first), the results are displayed in the selection component */
export async function querySeedPoint(page: Page) {
  await activateDemoLayer(page);
  await centerMap(page, DEMO.seedPoint, 2);
  await queryAt(page, DEMO.seedPoint);
  // The WFS GetFeature of the QGIS Server can be slow
  await expect(selectionWindow(page).locator('td.value', { hasText: DEMO.seedPointDetails })).toBeVisible({ timeout: 30_000 });
}

/** Clicks on the map to query the active layers, and waits for the WFS GetFeature request of the query */
export async function queryAt(page: Page, coordinate: [number, number]) {
  // The layer metadata (WMS capabilities, WFS description) must be loaded before the query
  await page.waitForLoadState('networkidle');
  const query = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('mapserv_proxy'), {
    timeout: 30_000
  });
  await clickOnMap(page, coordinate);
  await query;
}

/** The draggable window of the query results (selection component "window") */
export function selectionWindow(page: Page): Locator {
  return page.locator('girafe-selection-window #draggable');
}

/** Sets a user preference with a select (language, basemap, projection, darkFrontendMode, selectionComponent, ...) */
export async function setSelectPreference(page: Page, id: string, value: string) {
  await showUserPreferences(page);
  await page.locator(`girafe-user-preferences select#${id}`).selectOption(value);
}

/** Opens the user preferences panel if it is not already open */
export async function showUserPreferences(page: Page) {
  const panelVisible = await page.evaluate(() => (document as any).geogirafe.state.interface.userPreferencesPanelVisible);
  if (!panelVisible) {
    await openPanel(page, 'user-preferences-panel');
  }
}

export async function girafeInterface(page: Page): Promise<Record<string, any>> {
  return page.evaluate(() => ({ ...(document as any).geogirafe.state.interface }));
}

export async function boundingBox(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box, 'The element has a bounding box').not.toBeNull();
  return box!;
}

/** Drags with the mouse from the center of an element by an offset */
export async function dragBy(page: Page, locator: Locator, dx: number, dy: number) {
  const box = await boundingBox(locator);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

/** Collects the console errors and the uncaught exceptions of a page */
export function collectErrors(page: Page, errors: string[] = []): string[] {
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/**
 * Opens the application in a new page of the context, like the page fixture does. To be used when the
 * configuration or the themes must be patched (patchConfig, patchThemes) before the application is loaded.
 */
export async function openApp(
  context: BrowserContext,
  {
    path = '',
    skipOnboarding = true,
    beforeGoto
  }: { path?: string; skipOnboarding?: boolean; beforeGoto?: (page: Page) => void } = {}
): Promise<Page> {
  const page = await context.newPage();
  beforeGoto?.(page);
  if (skipOnboarding) {
    await page.addInitScript((url) => {
      if (!window.localStorage.getItem(url)) {
        window.localStorage.setItem(url, JSON.stringify({ onboardingTourAlreadyDone: 'true' }));
      }
    }, baseURL);
  }
  await page.goto(path);
  await page.locator('div#splash-screen').waitFor({ state: 'detached', timeout: 30_000 });
  await waitForMapRendered(page);
  return page;
}

/** Logs in with the GeoMapFish login form (gmfauth.loginMode = form), the application is reloaded afterwards */
export async function loginWithForm(page: Page, username = 'admin', password = 'admin') {
  const errors: string[] = [];
  const onError = (error: Error) => errors.push(error.message);
  page.on('pageerror', onError);
  await page.locator('girafe-oauth #login-btn').click();
  await page.waitForURL(/login\.html/, { timeout: 15_000 }).catch(() => {
    throw new Error(`The login button doesn't open the login form. Page errors: ${errors.join(' | ')}`);
  });
  page.off('pageerror', onError);
  await page.locator('#login').fill(username);
  await page.locator('#password').fill(password);
  await page.locator('input[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.includes('login'));
  await page.locator('div#splash-screen').waitFor({ state: 'detached', timeout: 30_000 });
  await expect
    .poll(() => page.evaluate(() => (document as any).geogirafe?.state?.oauth?.status), { timeout: 30_000 })
    .toBe('loggedIn');
}

/** Closes the onboarding tour if it is displayed */
export async function closeOnboardingIfVisible(page: Page) {
  const close = page.locator('.driver-popover-close-btn');
  if (await close.isVisible()) {
    await close.click();
    await expect(page.locator('.driver-popover')).toBeHidden();
  }
}

/** A property of a layer, searched in the whole layer tree of the state */
export async function layerProperty(page: Page, name: string, property: string): Promise<any> {
  return page.evaluate(
    ([layerName, key]) => {
      const find = (items: any[]): any => {
        for (const item of items ?? []) {
          if (item.name === layerName) {
            return item;
          }
          const child = find(item.children);
          if (child) {
            return child;
          }
        }
        return undefined;
      };
      const value = find((document as any).geogirafe.state.layers.layersList)?.[key];
      return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    },
    [name, property]
  );
}

/** Whether a layer (searched in the whole layer tree of the state) is active */
export async function isLayerActive(page: Page, name: string): Promise<boolean | undefined> {
  return layerProperty(page, name, 'active');
}
