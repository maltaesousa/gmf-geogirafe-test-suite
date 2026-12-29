import { BrowserContext, expect, Locator, Page, test } from '@playwright/test';
import { patchJsonResponse } from './helpers';

export function searchInput(page: Page): Locator {
  return page.locator('girafe-search input#search');
}

export function searchResults(page: Page): Locator {
  return page.locator('girafe-search #results:not(.hidden) .result > button');
}

export function searchResult(page: Page, label: string | RegExp): Locator {
  return searchResults(page).filter({ hasText: label }).first();
}

export async function search(page: Page, term: string) {
  const input = searchInput(page);
  await input.click();
  await input.fill('');
  await input.pressSequentially(term, { delay: 20 });
  await expect(searchResults(page).first()).toBeVisible();
}

/** Found by its z-index 1010 */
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

/** The demo data has no add_layer search entry, so inject one: returns its label */
export async function addLayerSearchResult(context: BrowserContext, layerName: string): Promise<string> {
  const label = `Layer ${layerName}`;
  test.info().annotations.push({ type: 'simulated', description: `Search entry "${label}" (add_layer without geometry)` });
  await patchJsonResponse(context, '**/search?*', (json, url) => {
    const term = (url.searchParams.get('query') ?? '').toLowerCase();
    if (label.toLowerCase().startsWith(term.slice(0, 3))) {
      json.features.unshift({
        type: 'Feature',
        id: 9999,
        geometry: null,
        properties: { label, layer_name: 'layers', actions: [{ action: 'add_layer', data: layerName }] }
      });
    }
  });
  return label;
}
