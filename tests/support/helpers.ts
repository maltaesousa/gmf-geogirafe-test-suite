import { BrowserContext, expect, Locator, Page } from '@playwright/test';

/** Data of the demo environment, see data/*.sql */
export const DEMO = {
  theme: 'demo',
  /** Group of the editable demo layers, one layer per table of the demo schema */
  group: 'demo_edit_layers',
  /** The points (demo01_edit_point), the main demo layer of the tests */
  layer: 'demo01_edit_point',
  /** The parent polygons (demo06_edit_parent) */
  parentLayer: 'demo06_edit_parent',
  /** All the layers of the group, in the tree order */
  layers: [
    'demo01_edit_point',
    'demo02_edit_line',
    'demo03_edit_polygon',
    'demo04_edit_multiline',
    'demo05_edit_multipolygon',
    'demo06_edit_parent'
  ],
  /** Layers with demo features overlapping the test fixtures: the polygon "Yes !" covers the seed point and the query areas */
  overlappingLayers: ['demo03_edit_polygon'],
  /** Group of the private and MapServer layers (mixed group) */
  mixedGroup: 'demo_group',
  privateLayer: 'demo_private',
  privateLayerDisclaimer: 'Demo private data disclaimer',
  /** Public layer of the OGC server MapServer, only published in EPSG:2056 (like in production) */
  mapserverLayer: 'demo_mapserver',
  /** The point "Girafe 2.0" of demo01_edit_point (state UNKNOWN, no code), in EPSG:2056 */
  seedPoint: [2558089.71, 1210934.77] as [number, number],
  seedPointDetails: 'Girafe 2.0',
  seedPointState: 'UNKNOWN',
  /** The polygon "The great parent" of demo06_edit_parent, it covers the seed point */
  parentName: 'The great parent',
  parentPolygon: [2519445.17, 1190607.51, 2589240.82, 1233036.74] as [number, number, number, number]
};

/** The right toolbar buttons, by their tip attribute */
export type PanelTip =
  | 'drawing-panel'
  | 'selection-tool-panel'
  | 'external-entry'
  | 'print-panel'
  | 'advanced-filter-panel'
  | 'share-panel'
  | 'layout-panel'
  | 'help'
  | 'about-panel'
  | 'user-preferences-panel'
  | 'edit-panel';

export function toolbarButton(page: Page, tip: PanelTip | string): Locator {
  return page.locator(`button[tip="${tip}"]`).first();
}

export async function openPanel(page: Page, tip: PanelTip | string) {
  await toolbarButton(page, tip).click();
}

export async function waitForMap(page: Page, timeout = 30_000) {
  await page.waitForFunction(() => !!(document as any).geogirafe?.context?.mapManager?.getMap(), undefined, {
    timeout
  });
}

/** Waits until the OpenLayers map has fully rendered (rendercomplete), or the timeout */
export async function waitForMapRendered(page: Page, timeout = 30_000) {
  await waitForMap(page, timeout);
  await page.evaluate(
    (t) =>
      new Promise<void>((resolve) => {
        const map = (document as any).geogirafe.context.mapManager.getMap();
        const timer = setTimeout(resolve, t);
        map.once('rendercomplete', () => {
          clearTimeout(timer);
          resolve();
        });
        map.render();
      }),
    timeout
  );
}

/** Pixel position in the page of a map coordinate (EPSG:2056 by default, the map projection) */
export async function mapCoordinateToPagePixel(page: Page, coordinate: [number, number]) {
  const pixel = await page.evaluate((c) => {
    const map = (document as any).geogirafe.context.mapManager.getMap();
    const p = map.getPixelFromCoordinate(c);
    const rect = map.getViewport().getBoundingClientRect();
    return p ? [rect.left + p[0], rect.top + p[1]] : null;
  }, coordinate);
  if (!pixel) {
    throw new Error(`The coordinate ${coordinate} is not on the map`);
  }
  return { x: pixel[0], y: pixel[1] };
}

/** Centers the map on a coordinate, optionally at a given resolution */
export async function centerMap(page: Page, center: [number, number], resolution?: number) {
  await page.evaluate(
    ([c, r]) => {
      const view = (document as any).geogirafe.context.mapManager.getMap().getView();
      view.setCenter(c);
      if (r) {
        view.setResolution(r);
      }
    },
    [center, resolution] as [[number, number], number | undefined]
  );
  await waitForMapRendered(page);
}

export async function clickOnMap(
  page: Page,
  coordinate: [number, number],
  options?: { modifiers?: ('Control' | 'Shift' | 'Alt')[]; button?: 'left' | 'right'; clickCount?: number }
) {
  const { x, y } = await mapCoordinateToPagePixel(page, coordinate);
  await page.mouse.move(x, y);
  for (const key of options?.modifiers ?? []) {
    await page.keyboard.down(key);
  }
  await page.mouse.click(x, y, { button: options?.button ?? 'left', clickCount: options?.clickCount ?? 1 });
  for (const key of options?.modifiers ?? []) {
    await page.keyboard.up(key);
  }
}

export async function getView(page: Page) {
  return page.evaluate(() => {
    const view = (document as any).geogirafe.context.mapManager.getMap().getView();
    return { center: view.getCenter() as number[], resolution: view.getResolution() as number, rotation: view.getRotation() as number };
  });
}

/** PNG of the map viewport, to compare the map before and after an action */
export async function mapScreenshot(page: Page) {
  await waitForMapRendered(page, 15_000);
  return page.locator('girafe-map-2d').first().screenshot();
}

export function expectImagesToDiffer(before: Buffer, after: Buffer, message?: string) {
  expect(Buffer.compare(before, after) !== 0, message ?? 'The map has changed').toBe(true);
}

/** The label button of a layer or a group in the layer tree */
export function treeItem(page: Page, name: string): Locator {
  return page.locator(`girafe-tree-view span[i18n="${name}"]`).first();
}

export async function selectTheme(page: Page, themeName: string) {
  await page.locator('girafe-theme-select > button[tip="Theme selection"]').click();
  await page.locator(`girafe-theme-select div[role="button"] span[i18n="${themeName}"]`).first().click();
}

/** Builds a GeoJSON file payload to drop on the map */
export function geojsonPayload(features: object[]) {
  return JSON.stringify({ type: 'FeatureCollection', features });
}

/**
 * Drops a file on the map, like a drag and drop from the desktop. The OpenLayers DragAndDrop interaction
 * listens on the map viewport (inside the girafe-map-2d component). GeoJSON coordinates must be in WGS84.
 */
export async function dropFileOnMap(page: Page, fileName: string, mimeType: string, content: string) {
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

/**
 * Rewrites a JSON response of the application. Call it before the page is loaded,
 * e.g. in test.beforeEach(async ({ context }) => ...), the page fixture loads the application afterwards.
 */
export async function patchJsonResponse(context: BrowserContext, urlGlob: string, mutate: (json: any) => void) {
  await context.route(urlGlob, async (route) => {
    const response = await route.fetch();
    const json = await response.json();
    mutate(json);
    await route.fulfill({ response, json });
  });
}

/** Rewrites the GeoGirafe configuration (front/public/config.json), to test a configuration option */
export async function patchConfig(context: BrowserContext, mutate: (config: any) => void) {
  await patchJsonResponse(context, '**/static-frontend/config.json*', mutate);
}

/** Rewrites the themes returned by GeoMapFish, e.g. to add a metadata on a layer */
export async function patchThemes(context: BrowserContext, mutate: (themes: any) => void) {
  await patchJsonResponse(context, '**/themes?*', mutate);
}

/** All the tree items (themes, groups, layers) of a /themes response with the given name */
export function findTreeItems(themes: any, name: string): any[] {
  const found: any[] = [];
  const walk = (items: any[]) => {
    for (const item of items ?? []) {
      if (item.name === name) {
        found.push(item);
      }
      walk(item.children);
    }
  };
  walk(themes.themes);
  walk(themes.background_layers);
  return found;
}

/** The OGC API - Features endpoint of the demo QGIS Server (working URL, with basic auth) */
export const OAPIF_URL = 'mapserv_proxy/qgisserver/ogcapi';
