import { BrowserContext, expect, Locator, Page } from '@playwright/test';
import { baseURL } from '../../playwright.config';
import { activateDemoLayers } from './demo';
import { centerMap, clickOnMap, DEMO, openPanel, waitForMapRendered } from './helpers';

export async function activateDemoLayer(page: Page) {
  await activateDemoLayers(page);
  await waitForMapRendered(page, 15_000);
}

export async function querySeedPoint(page: Page) {
  await activateDemoLayer(page);
  await centerMap(page, DEMO.seedPoint, 2);
  await queryAt(page, DEMO.seedPoint);
  // QGIS Server WFS GetFeature can be slow
  await expect(selectionWindow(page).locator('td.value', { hasText: DEMO.seedPointDetails })).toBeVisible({ timeout: 30_000 });
}

export async function queryAt(page: Page, coordinate: [number, number]) {
  // Layer metadata (WMS capabilities, WFS description) must be loaded first
  await page.waitForLoadState('networkidle');
  const query = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().includes('mapserv_proxy'), {
    timeout: 30_000
  });
  await clickOnMap(page, coordinate);
  await query;
}

export function selectionWindow(page: Page): Locator {
  return page.locator('girafe-selection-window #draggable');
}

export async function setSelectPreference(page: Page, id: string, value: string) {
  await showUserPreferences(page);
  await page.locator(`girafe-user-preferences select#${id}`).selectOption(value);
}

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

/** From the element center */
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

export function collectErrors(page: Page, errors: string[] = []): string[] {
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

/** Like the page fixture, for when patchConfig/patchThemes must run before loading */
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

/** Requires gmfauth.loginMode = form */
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

export async function closeOnboardingIfVisible(page: Page) {
  const close = page.locator('.driver-popover-close-btn');
  if (await close.isVisible()) {
    await close.click();
    await expect(page.locator('.driver-popover')).toBeHidden();
  }
}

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

export async function isLayerActive(page: Page, name: string): Promise<boolean | undefined> {
  return layerProperty(page, name, 'active');
}
