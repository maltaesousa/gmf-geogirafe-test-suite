import { BrowserContext, expect, Locator, Page, test } from '@playwright/test';
import { patchConfig } from './helpers';

export function searchInput(page: Page): Locator {
  return page.locator('girafe-search input#search');
}

/** The visible search results (buttons with the result label) */
export function searchResults(page: Page): Locator {
  return page.locator('girafe-search #results:not(.hidden) .result > button');
}

export function searchResult(page: Page, label: string | RegExp): Locator {
  return searchResults(page).filter({ hasText: label }).first();
}

/** Types a search term and waits for the results to be displayed */
export async function search(page: Page, term: string) {
  const input = searchInput(page);
  await input.click();
  await input.fill('');
  await input.pressSequentially(term, { delay: 20 });
  await expect(searchResults(page).first()).toBeVisible();
}

/** Features and stroke color of the layer used by the search to display the results (z-index 1010) */
export async function searchResultLayer(page: Page) {
  return page.evaluate(() => {
    const map = (document as any).geogirafe.context.mapManager.getMap();
    const layer = map
      .getLayers()
      .getArray()
      .find((l: any) => l.getZIndex?.() === 1010 && l.getSource?.()?.getFeatures);
    if (!layer) {
      return null;
    }
    const style = layer.getStyle();
    const strokeColor = typeof style === 'function' || !style?.getStroke ? null : style.getStroke()?.getColor();
    return {
      count: layer.getSource().getFeatures().length as number,
      labels: layer
        .getSource()
        .getFeatures()
        .map((f: any) => f.get('label')) as string[],
      strokeColor: strokeColor as string | null
    };
  });
}

/** Names of the layers and groups in the layer tree, depth first */
export async function layerTreeNames(page: Page): Promise<{ name: string; active: string; depth: number }[]> {
  return page.evaluate(() => {
    const result: { name: string; active: string; depth: number }[] = [];
    const walk = (layers: any[], depth: number) => {
      for (const layer of layers ?? []) {
        result.push({ name: layer.name, active: layer.activeState, depth });
        walk(layer.children, depth + 1);
      }
    };
    walk((document as any).geogirafe.state.layers.layersList, 0);
    return result;
  });
}

/**
 * The demo data has no search entry adding a layer without geometry. Add one to the GeoMapFish search
 * responses (same format as the backend), to test the add_layer action.
 */
export async function addLayerSearchResult(context: BrowserContext, label: string, layerName: string) {
  await context.route('**/search?*', async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch();
    const json = await response.json();
    const term = (url.searchParams.get('query') ?? '').toLowerCase();
    if (label.toLowerCase().startsWith(term.slice(0, 3))) {
      json.features.unshift({
        type: 'Feature',
        id: 9999,
        geometry: null,
        properties: { label, layer_name: 'layers', actions: [{ action: 'add_layer', data: layerName }] }
      });
    }
    await route.fulfill({ response, json });
  });
}

/** Names of the themes of the layer tree, in the displayed order */
export async function displayedThemes(page: Page): Promise<string[]> {
  return page.locator('girafe-tree-view-theme > #container > header span.gg-tree-label').allInnerTexts();
}

/** The search results are displayed with a marker only with search.objectPreview */
export async function enableObjectPreview(context: BrowserContext) {
  test.info().annotations.push({ type: 'configuration', description: 'search.objectPreview = true (as on the production instance)' });
  await patchConfig(context, (config) => {
    config.search.objectPreview = true;
  });
}

/** Active state of a layer in a given theme of the layer tree (the same layer can be in several themes) */
export async function layerStateInTheme(page: Page, themeName: string, layerName: string): Promise<string | undefined> {
  return page.evaluate(
    ([theme, layer]) => {
      const find = (items: any[], name: string): any => {
        for (const item of items ?? []) {
          if (item.name === name) {
            return item;
          }
          const child = find(item.children, name);
          if (child) {
            return child;
          }
        }
        return undefined;
      };
      const themeLayer = find((document as any).geogirafe.state.layers.layersList, theme);
      return find(themeLayer?.children, layer)?.activeState as string | undefined;
    },
    [themeName, layerName]
  );
}

/**
 * With BASICAUTH the application requests are not authenticated (the admin has to change his password before
 * the login form opens a session). Fetch /themes from Playwright, with the basic auth credentials of the context
 * (loggedIn option), so the application gets the themes of the admin, with the private layer.
 */
export async function loadThemesWithCredentials(context: BrowserContext) {
  test.info().annotations.push({ type: 'workaround', description: '/themes loaded with the basic auth credentials of the admin' });
  await patchConfig(context, () => undefined);
  await context.route('**/themes?*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response });
  });
}
