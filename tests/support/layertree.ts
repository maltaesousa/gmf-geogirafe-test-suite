import { expect, Locator, Page } from '@playwright/test';
import { ADMIN, DEMO, waitForApp } from './helpers';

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
  const expanded = () => layerState<boolean>(page, name, 'isExpanded');
  // A click during a tree reload (e.g. after login) is lost, so retry
  await expect(async () => {
    if (!(await expanded())) {
      await treeButton(page, name, 'Expand / Collapse').click();
    }
    await expect.poll(expanded, { timeout: 2_000 }).toBe(true);
  }).toPass({ timeout: 15_000 });
}

/** Property of the first theme, group or layer of the tree with this name */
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

/** Active states by path in the tree (theme/group/layer): a layer can be in several themes */
export async function layerStates(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const states: Record<string, string> = {};
    const walk = (layers: any[], path: string) => {
      for (const layer of layers ?? []) {
        const name = `${path}${layer.name}`;
        states[name] = layer.activeState;
        walk(layer.children, `${name}/`);
      }
    };
    walk((document as any).geogirafe.state.layers.layersList, '');
    return states;
  });
}

/** Depth first */
export async function treeNames(page: Page): Promise<string[]> {
  return Object.keys(await layerStates(page)).map((path) => path.split('/').at(-1)!);
}

export async function loginWithForm(page: Page, user = ADMIN) {
  await page.locator('girafe-oauth #login-btn').click();
  await page.waitForURL(/login\.html/);
  await page.locator('#login').fill(user.username);
  await page.locator('#password').fill(user.password);
  await page.locator('input[type="submit"]').click();
  await page.waitForURL(/authentified=true/);
  await waitForApp(page);
  await expect(page.locator('girafe-oauth button.logged-in')).toBeVisible();
}

export async function answerConfirm(page: Page, answer: 'Yes' | 'No') {
  await page.locator(`girafe-modals .confirm-buttons button[i18n="${answer}"]`).click();
}

/** Visible layers, with the state of their image ('error' when the GetMap was refused) */
export async function wmsLayersOnMap(page: Page): Promise<{ layers: string; opacity: number; image: string }[]> {
  return page.evaluate(() => {
    const states = ['idle', 'loading', 'loaded', 'error', 'empty'];
    const result: { layers: string; opacity: number; image: string }[] = [];
    const walk = (layer: any) => {
      if (!layer.getVisible()) {
        return;
      }
      if (typeof layer.getLayers === 'function') {
        layer.getLayers().forEach(walk);
        return;
      }
      const source = layer.getSource?.();
      const layers = source?.getParams?.()?.LAYERS;
      if (layers) {
        result.push({ layers: String(layers), opacity: layer.getOpacity(), image: states[source.image?.getState()] ?? 'none' });
      }
    };
    (document as any).geogirafe.context.mapManager.getMap().getLayers().forEach(walk);
    return result;
  });
}

async function setLayerActive(page: Page, name: string, active: boolean) {
  if ((await layerState<boolean>(page, name, 'active')) !== active) {
    await treeButton(page, name, 'Activate / Deactivate').click();
  }
  await expect.poll(() => layerState<boolean>(page, name, 'active')).toBe(active);
}

export const activateLayer = (page: Page, name: string) => setLayerActive(page, name, true);
export const deactivateLayer = (page: Page, name: string) => setLayerActive(page, name, false);

/** Without the layer demo03_edit_polygon, whose features cover the ones of the tests */
export async function activateDemoLayers(page: Page, layers: string[] = [DEMO.layer]) {
  await expandGroup(page, DEMO.group);
  for (const layer of layers) {
    await activateLayer(page, layer);
  }
}

export async function openThemeSelector(page: Page) {
  if (!(await page.locator('girafe-theme-select #active-themes').isVisible())) {
    await page.locator('girafe-theme-select > button[tip="Theme selection"]').click();
  }
  await expect(page.locator('girafe-theme-select #active-themes')).toBeVisible();
}

export function themeCard(page: Page, name: string): Locator {
  return page.locator('girafe-theme-select .theme-card').filter({ has: page.locator(`span.theme-name[i18n="${name}"]`) });
}

export async function chooseTheme(page: Page, name: string, tab: 'all' | 'custom' = 'all') {
  await openThemeSelector(page);
  await page.locator(`girafe-theme-select #choose-themes-type-${tab}`).click();
  await themeCard(page, name).click();
}

/** From top to bottom of the layertree */
export function displayedThemes(page: Page): Promise<string[]> {
  return page.locator('girafe-tree-view-theme > #container > header span.gg-tree-label').allInnerTexts();
}

export async function removeAllLayers(page: Page) {
  await page.locator('girafe-tree-view button[tip="Remove all layers"]').click();
  await expect.poll(() => treeNames(page)).toEqual([]);
}

export async function createCustomTheme(page: Page, name: string) {
  await openThemeSelector(page);
  await page.locator('girafe-theme-select #choose-themes-type-custom').click();
  await page.locator('girafe-theme-select .theme-card', { hasText: 'Create custom theme' }).click();
  await page.locator('girafe-modals #input-text').fill(name);
  await page.locator('girafe-modals .confirm-buttons:visible button[i18n="Ok"]').click();
}
