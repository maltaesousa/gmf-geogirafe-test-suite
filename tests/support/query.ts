import { APIRequestContext, BrowserContext, expect, Page } from '@playwright/test';
import { baseURL } from '../../playwright.config';
import { activateDemoLayers } from './demo';
import { centerMap, clickOnMap, DEMO, mapCoordinateToPagePixel, patchConfig } from './helpers';

export async function activateDemoLayer(page: Page, overlapping?: string[]) {
  await activateDemoLayers(page, overlapping);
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

/** Retried; each click waits for its result, else a late result resets the window */
export async function queryAt(page: Page, coordinate: [number, number], resolution = 2, expectedCount?: number) {
  await centerMap(page, coordinate, resolution);
  await expect(async () => {
    await clickOnMap(page, coordinate);
    const count = expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 8_000 });
    if (expectedCount === undefined) {
      await count.toBeGreaterThan(0);
    } else {
      await count.toBe(expectedCount);
    }
  }).toPass({ timeout: 30_000 });
}

/** Returns the point and its parent polygon */
export async function querySeedPoint(page: Page) {
  await queryAt(page, DEMO.seedPoint, 2, 2);
}

export function selectionWindow(page: Page) {
  return page.locator('girafe-selection-window #draggable');
}

export function selectionGrid(page: Page) {
  return page.locator('girafe-selection-grid #panel');
}

export async function useSelectionGrid(context: BrowserContext) {
  await patchConfig(context, (config) => {
    config.interface = { ...(config.interface ?? {}), defaultSelectionComponent: 'grid' };
  });
}

export async function drawSelectionRectangle(page: Page, min: [number, number], max: [number, number]) {
  await page.locator('girafe-selection-tool button#rectangle').click();
  const start = await mapCoordinateToPagePixel(page, min);
  const end = await mapCoordinateToPagePixel(page, max);
  await page.mouse.click(start.x, start.y);
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 3 });
  await page.mouse.click(end.x, end.y);
}

/** Features whose style function isn't empty */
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

/** The OL DragAndDrop interaction listens on the viewport */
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
