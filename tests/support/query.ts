import { BrowserContext, expect, Page } from '@playwright/test';
import { centerMap, clickOnMap, DEMO, mapCoordinateToPagePixel, patchConfig } from './helpers';

export type SelectedFeature = { id: string; properties: Record<string, unknown> };

export async function selectedFeatures(page: Page): Promise<SelectedFeature[]> {
  return page.evaluate(() =>
    (document as any).geogirafe.state.selection.selectedFeatures.map((f: any) => {
      const { geometry: _g, geom: _ge, boundedBy: _b, ...properties } = f.getProperties();
      return { id: `${f.getId()}`, properties };
    })
  );
}

/** Retried; each click waits for its result, else a late result resets the window */
export async function queryAt(page: Page, coordinate: [number, number], expectedCount: number, resolution = 2) {
  await centerMap(page, coordinate, resolution);
  await expect(async () => {
    await clickOnMap(page, coordinate);
    await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 8_000 }).toBe(expectedCount);
  }).toPass({ timeout: 30_000 });
}

/** Layers with a feature at the seed point */
export const SEED_LAYERS = [DEMO.layer, DEMO.parentLayer];

/** With the SEED_LAYERS active: returns the point and its parent polygon */
export async function querySeedPoint(page: Page) {
  await queryAt(page, DEMO.seedPoint, SEED_LAYERS.length);
}

export function selectionWindow(page: Page) {
  return page.locator('girafe-selection-window #draggable');
}

export function selectionGrid(page: Page) {
  return page.locator('girafe-selection-grid #panel');
}

export async function useSelectionGrid(context: BrowserContext) {
  await patchConfig(context, { interface: { defaultSelectionComponent: 'grid' } });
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
