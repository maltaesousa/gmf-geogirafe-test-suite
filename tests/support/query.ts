import { APIRequestContext, BrowserContext, expect, Page } from '@playwright/test';
import { baseURL } from '../../playwright.config';
import { centerMap, clickOnMap, DEMO, mapCoordinateToPagePixel, patchConfig, treeItem } from './helpers';

/** Activates the demo_edit layer (not active at startup for anonymous users) */
export async function activateDemoLayer(page: Page) {
  await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
  await treeItem(page, DEMO.layer).click();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const layers: any[] = [];
        const walk = (items: any[]) => {
          for (const item of items ?? []) {
            layers.push(item);
            walk(item.children);
          }
        };
        walk(Object.values((document as any).geogirafe.state.layers.layersList));
        return layers.find((l) => l.name === 'demo_edit')?.activeState;
      })
    )
    .toBe('on');
}

export type SelectedFeature = { id: string; properties: Record<string, unknown> };

export async function selectedFeatures(page: Page): Promise<SelectedFeature[]> {
  return page.evaluate(() =>
    (document as any).geogirafe.state.selection.selectedFeatures.map((f: any) => {
      const { geometry: _g, geom: _ge, ...properties } = f.getProperties();
      return { id: `${f.getId()}`, properties };
    })
  );
}

/** Query by a click on the map, retried until the selection has the expected number of features */
export async function queryAt(page: Page, coordinate: [number, number], resolution = 2, expectedCount?: number) {
  await centerMap(page, coordinate, resolution);
  await expect(async () => {
    await clickOnMap(page, coordinate);
    const features = await selectedFeatures(page);
    if (expectedCount === undefined) {
      expect(features.length).toBeGreaterThan(0);
    } else {
      expect(features.length).toBe(expectedCount);
    }
  }).toPass({ timeout: 30_000, intervals: [2000, 3000, 5000] });
}

/** The seed point is inside the parent polygon: a query there gives 2 features of 2 layers */
export async function querySeedPoint(page: Page) {
  await queryAt(page, DEMO.seedPoint, 2, 2);
}

export function selectionWindow(page: Page) {
  return page.locator('girafe-selection-window #draggable');
}

export function selectionGrid(page: Page) {
  return page.locator('girafe-selection-grid #panel');
}

/** Show the query results in the grid instead of the window */
export async function useSelectionGrid(context: BrowserContext) {
  await patchConfig(context, (config) => {
    config.interface = { ...(config.interface ?? {}), defaultSelectionComponent: 'grid' };
  });
}

/** Draws a rectangle with the selection tool (two clicks, Draw interaction with createBox) */
export async function drawSelectionRectangle(page: Page, min: [number, number], max: [number, number]) {
  await page.locator('girafe-selection-tool button#rectangle').click();
  const start = await mapCoordinateToPagePixel(page, min);
  const end = await mapCoordinateToPagePixel(page, max);
  await page.mouse.click(start.x, start.y);
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 3 });
  await page.mouse.click(end.x, end.y);
}

/** Ids of the features of the selection layer of the map that are drawn (style function not empty) */
export async function styledSelectedFeatureIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const map2d = document.querySelector('girafe-map-2d') as any;
    const layer = map2d.selectionLayer;
    const styleFunction = layer.getStyleFunction();
    return layer
      .getSource()
      .getFeatures()
      .filter((f: any) => styleFunction(f, 1))
      .map((f: any) => `${f.getId()}`);
  });
}

/** API context with the admin basic auth, to create test features through the OGC API - Features */
export async function adminRequest(playwright: { request: { newContext: (options: any) => Promise<APIRequestContext> } }) {
  return playwright.request.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}` }
  });
}

export async function setLanguage(page: Page, language: string) {
  await page.evaluate((l) => ((document as any).geogirafe.state.language = l), language);
}

/**
 * Drops a file on the map. The OpenLayers DragAndDrop interaction listens on the map viewport
 * (inside the girafe-map-2d component), the events must be dispatched there.
 */
export async function dropFileOnMapViewport(page: Page, fileName: string, mimeType: string, content: string) {
  const dataTransfer = await page.evaluateHandle(
    ([name, type, text]) => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], name, { type }));
      return dt;
    },
    [fileName, mimeType, content]
  );
  const viewport = page.locator('girafe-map-2d .ol-viewport').first();
  for (const event of ['dragenter', 'dragover', 'drop']) {
    await viewport.dispatchEvent(event, { dataTransfer });
  }
}
