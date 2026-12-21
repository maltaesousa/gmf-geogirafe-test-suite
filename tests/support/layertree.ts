import { BrowserContext, expect, Locator, Page, test } from '@playwright/test';
import { ADMIN } from './fixtures';
import { BROWSER_ARGS } from './localhost-dns';

/** ignoreHTTPSErrors doesn't apply to the service worker script (needed by the authentication) */
export const IGNORE_CERTIFICATE_ERRORS = { launchOptions: { args: BROWSER_ARGS } };

export function treeElement(page: Page, name: string): Locator {
  return page
    .locator('girafe-tree-view-theme, girafe-tree-view-group, girafe-tree-view-item')
    .filter({ has: page.locator(`:scope > #container > header span.gg-tree-label[i18n="${name}"]`) })
    .first();
}

export function treeButton(page: Page, name: string, tip: string): Locator {
  return treeElement(page, name).locator(`:scope > #container > header button[tip="${tip}"]`).first();
}

/** Tools are only visible on hover */
export async function clickTreeButton(page: Page, name: string, tip: string) {
  await treeElement(page, name).locator(':scope > #container > header').first().hover();
  await treeButton(page, name, tip).click();
}

export async function expandGroup(page: Page, name: string) {
  const expanded = () =>
    page.evaluate(
      (n) => (document as any).geogirafe.state.layers.layersList.flatMap(function flat(l: any): any[] {
        return [l, ...(l.children ?? []).flatMap(flat)];
      }).find((l: any) => l.name === n)?.isExpanded,
      name
    );
  // A click during a tree reload (e.g. after login) is lost, so retry
  await expect(async () => {
    if (!(await expanded())) {
      await treeButton(page, name, 'Expand / Collapse').click();
    }
    await expect.poll(expanded, { timeout: 2_000 }).toBe(true);
  }).toPass({ timeout: 15_000 });
}

export async function layerState<T>(page: Page, name: string, property: string): Promise<T> {
  return page.evaluate(
    ([n, p]) => {
      const flat = (l: any): any[] => [l, ...(l.children ?? []).flatMap(flat)];
      const layer = (document as any).geogirafe.state.layers.layersList.flatMap(flat).find((l: any) => l.name === n);
      return layer?.[p];
    },
    [name, property]
  );
}

/** Depth first */
export async function treeNames(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const flat = (l: any): any[] => [l, ...(l.children ?? []).flatMap(flat)];
    return (document as any).geogirafe.state.layers.layersList.flatMap(flat).map((l: any) => l.name);
  });
}

export async function loginWithForm(page: Page) {
  await page.locator('girafe-oauth #login-btn').click();
  await page.waitForURL(/login\.html/);
  await page.locator('#login').fill(ADMIN.username);
  await page.locator('#password').fill(ADMIN.password);
  await page.locator('input[type="submit"]').click();
  await page.waitForURL(/authentified=true/);
  await page.locator('div#splash-screen').waitFor({ state: 'detached' });
  await expect(page.locator('girafe-oauth button.logged-in')).toBeVisible();
}

export async function answerConfirm(page: Page, answer: 'Yes' | 'No') {
  await page.locator(`girafe-modals .confirm-buttons button[i18n="${answer}"]`).click();
}

export async function wmsLayersOnMap(page: Page): Promise<{ layers: string; opacity: number }[]> {
  return page.evaluate(() => {
    const result: { layers: string; opacity: number }[] = [];
    const walk = (layer: any) => {
      if (!layer.getVisible()) {
        return;
      }
      if (typeof layer.getLayers === 'function') {
        layer.getLayers().forEach(walk);
        return;
      }
      const params = layer.getSource?.()?.getParams?.();
      if (params?.LAYERS) {
        result.push({ layers: String(params.LAYERS), opacity: layer.getOpacity() });
      }
    };
    (document as any).geogirafe.context.mapManager.getMap().getLayers().forEach(walk);
    return result;
  });
}


export async function activateLayer(page: Page, name: string) {
  if (!(await layerState<boolean>(page, name, 'active'))) {
    await treeElement(page, name).locator(':scope > #container > header button[tip="Activate / Deactivate"]').first().click();
  }
  await expect.poll(() => layerState<boolean>(page, name, 'active')).toBe(true);
}

export async function deactivateLayer(page: Page, name: string) {
  if (await layerState<boolean>(page, name, 'active')) {
    await treeElement(page, name).locator(':scope > #container > header button[tip="Activate / Deactivate"]').first().click();
  }
  await expect.poll(() => layerState<boolean>(page, name, 'active')).toBe(false);
}

export function setMetadata(themes: any, name: string, metadata: Record<string, unknown>, findTreeItems: (t: any, n: string) => any[]) {
  for (const item of findTreeItems(themes, name)) {
    item.metadata = { ...(item.metadata ?? {}), ...metadata };
  }
}

export function annotateSimulation(description: string) {
  test.info().annotations.push({ type: 'simulated', description });
}

/** Applies patchThemes/patchConfig routes registered after the page fixture */
export async function reloadApp(page: Page) {
  await page.reload();
  await page.locator('div#splash-screen').waitFor({ state: 'detached' });
  await page.waitForFunction(() => (document as any).geogirafe?.state?.themes?.isLoaded === true);
}

/** The browser only sends credentials after a 401 challenge, which GMF never sends */
export async function basicAuthInBrowser(context: BrowserContext, baseURL: string) {
  const authorization = `Basic ${Buffer.from(`${ADMIN.username}:${ADMIN.password}`).toString('base64')}`;
  await context.route(`${new URL(baseURL).origin}/**`, async (route) => {
    await route.fallback({ headers: { ...route.request().headers(), authorization } });
  });
}

export async function openThemeSelector(page: Page) {
  if (!(await page.locator('girafe-theme-select #active-themes').isVisible())) {
    await page.locator('girafe-theme-select > button[tip="Theme selection"]').click();
  }
  await expect(page.locator('girafe-theme-select #active-themes')).toBeVisible();
}

export async function chooseTheme(page: Page, name: string, tab: 'all' | 'favorites' | 'custom' = 'all') {
  await openThemeSelector(page);
  await page.locator(`girafe-theme-select #choose-themes-type-${tab}`).click();
  await page.locator('girafe-theme-select .theme-card').filter({ has: page.locator(`span.theme-name[i18n="${name}"]`) }).click();
}

export async function createCustomTheme(page: Page, name: string) {
  await openThemeSelector(page);
  await page.locator('girafe-theme-select #choose-themes-type-custom').click();
  await page.locator('girafe-theme-select .theme-card', { hasText: 'Create custom theme' }).click();
  await page.locator('girafe-modals #input-text').fill(name);
  await page.locator('girafe-modals .confirm-buttons:visible button[i18n="Ok"]').click();
}
