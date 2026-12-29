import { BrowserContext, expect, Locator, Page, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export const ADMIN = { username: 'admin', password: 'admin' };
export const ADMIN_AUTHORIZATION = `Basic ${Buffer.from(`${ADMIN.username}:${ADMIN.password}`).toString('base64')}`;

/** See data/gmf_data.sql */
export const DEMO = {
  theme: 'demo',
  group: 'demo_edit_layers',
  /** Main layer of the tests */
  layer: 'demo01_edit_point',
  parentLayer: 'demo06_edit_parent',
  /** In tree order */
  layers: [
    'demo01_edit_point',
    'demo02_edit_line',
    'demo03_edit_polygon',
    'demo04_edit_multiline',
    'demo05_edit_multipolygon',
    'demo06_edit_parent'
  ],
  /** Mixed group */
  mixedGroup: 'demo_group',
  privateLayer: 'demo_private',
  privateLayerDisclaimer: 'Demo private data disclaimer',
  /** Only published in EPSG:2056, like in production */
  mapserverLayer: 'demo_mapserver',
  /** gmf_project_bis.qgs, OGC server qgisserver_bis, in the theme demo_bis; same data as parentLayer */
  secondProject: { theme: 'demo_bis', group: 'demo_project_bis_group', layer: 'demo_project_bis', ogcServer: 'qgisserver_bis' },
  /** Layer (also in MapServer) with one point per area and one in no area */
  restriction: {
    theme: 'demo_restriction_theme',
    group: 'demo_restriction_group',
    layer: 'demo_restriction',
    points: { Ouest: [2555000, 1207500], Est: [2565000, 1207500], 'Hors zone': [2575000, 1207500] } as Record<
      string,
      [number, number]
    >
  },
  /** See setup/pytree: tile of 500 m, bounds in the layer 'pytree testing area' */
  pointcloud: {
    name: 'lidar2025',
    center: [2561250, 1212750] as [number, number],
    centerWgs84: [6.9285, 47.0646] as [number, number],
    /** See setup/pytree/pytree.yml */
    groundColor: [160, 82, 40]
  },
  disclaimer: {
    theme: 'demo_disclaimer',
    group: 'demo_disclaimer_group',
    layers: ['demo_mapserver', 'pytree testing area'],
    themeText: 'Demo theme disclaimer',
    link: 'https://geomapfish.org/',
    groupText: 'Demo group disclaimer'
  },
  /** Bars of 20 m side by side, one per date (table demo.demo_time) */
  time: {
    theme: 'demo_time',
    group: 'demo_time_group',
    /** 50 bars, in the middle of their common part */
    line: [
      [2550000, 1205050],
      [2551000, 1205050]
    ] as [number, number][]
  },
  /** Shaded surface model on sitn.ne.ch, 92 GB: never download the whole file */
  cog: { theme: 'demo_cog_theme', group: 'demo_cog_group', layer: 'demo_cog' },
  /** Theme with a default background (functionality default_basemap), translated in setup/locale */
  exclusive: {
    theme: 'demo_exclusive',
    group: 'demo_exclusive_group',
    layers: ['demo_exclusive_points', 'demo_exclusive_lines', 'demo_exclusive_polygons'],
    basemap: 'demo_pixelkarte'
  },
  /** Swisstopo WMTS of the admin group background */
  opacityBasemap: 'demo_swissimage',
  seedPoint: [2558089.71, 1210934.77] as [number, number],
  /** From the QGIS Server OGC API */
  seedPointWgs84: [6.887091, 47.048111] as [number, number],
  seedPointDetails: 'Girafe 2.0',
  seedPointState: 'UNKNOWN',
  /** Covers the seed point */
  parentName: 'The great parent',
  parentPolygon: [2519445.17, 1190607.51, 2589240.82, 1233036.74] as [number, number, number, number]
};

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

/** The splash screen ends before the themes are loaded, which then replace the layertree */
export async function waitForApp(page: Page, timeout = 30_000) {
  await page.locator('div#splash-screen').waitFor({ state: 'detached', timeout });
  await page.waitForFunction(() => (document as any).geogirafe?.state?.application?.isReady === true, undefined, {
    timeout
  });
}

async function waitForMap(page: Page, timeout = 30_000) {
  await page.waitForFunction(() => !!(document as any).geogirafe?.context?.mapManager?.getMap(), undefined, {
    timeout
  });
}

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

export async function mapScreenshot(page: Page) {
  await waitForMapRendered(page, 15_000);
  return page.locator('girafe-map-2d').first().screenshot();
}

/** RGB values of a screenshot */
export async function screenshotPixels(page: Page, screenshot: Buffer): Promise<number[]> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes]));
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    return Array.from(data).filter((_, i) => i % 4 !== 3);
  }, screenshot.toString('base64'));
}

export function expectImagesToDiffer(before: Buffer, after: Buffer, message?: string) {
  expect(Buffer.compare(before, after) !== 0, message ?? 'The map has changed').toBe(true);
}

export function treeItem(page: Page, name: string): Locator {
  return page.locator(`girafe-tree-view span[i18n="${name}"]`).first();
}

export function geojsonPayload(features: object[]) {
  return JSON.stringify({ type: 'FeatureCollection', features });
}

/** GeoJSON coordinates must be in WGS84 */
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

/** Clicks and reads the downloaded file, without its BOM */
export async function readDownload(page: Page, button: Locator) {
  const [file] = await Promise.all([page.waitForEvent('download'), button.click()]);
  return { name: file.suggestedFilename(), text: (await readFile(await file.path(), 'utf-8')).replace(/^\ufeff/, '') };
}

/** GeoGirafe switches hide their checkbox (display: none): click its label */
export async function setSwitch(input: Locator, checked = true) {
  if ((await input.isChecked()) !== checked) {
    await input.locator('xpath=ancestor::label[1]').click();
  }
  await expect(input).toBeChecked({ checked });
}

/** Value of geogirafe.state at this path, e.g. "print.scale" */
export async function getState<T = any>(page: Page, path: string): Promise<T> {
  return page.evaluate((p) => {
    const value = p.split('.').reduce((object, key) => object?.[key], (document as any).geogirafe.state);
    return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
  }, path);
}

export async function selectBasemap(page: Page, name: string) {
  await page.locator('girafe-basemap button[tip="Select basemap"]').click();
  await page.locator(`girafe-basemap #container button:has(span[i18n="${name}"])`).click();
}

export async function activeBasemapNames(page: Page): Promise<string[]> {
  return page.evaluate(() => (document as any).geogirafe.state.activeBasemaps.map((b: any) => b.name));
}

export async function setLanguage(page: Page, language: string) {
  await page.evaluate((l) => ((document as any).geogirafe.state.language = l), language);
}

export async function boundingBox(locator: Locator) {
  const box = await locator.boundingBox();
  expect(box, 'The element has a bounding box').not.toBeNull();
  return box!;
}

function annotate(description: string) {
  test.info().annotations.push({ type: 'simulated', description });
}

/** Like the other patch functions, call it before the page is loaded: in beforeEach, or before openApp */
export async function patchJsonResponse(context: BrowserContext, urlGlob: string, mutate: (json: any, url: URL) => void) {
  await context.route(urlGlob, async (route) => {
    // route.fetch sometimes fails to decompress the gzipped response of gunicorn
    const response = await route.fetch({ maxRetries: 2, headers: { ...route.request().headers(), 'accept-encoding': 'identity' } });
    const json = await response.json();
    mutate(json, new URL(route.request().url()));
    await route.fulfill({ response, json });
  });
}

function merge(target: any, patch: any) {
  for (const [key, value] of Object.entries<any>(patch)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      merge((target[key] ??= {}), value);
    } else {
      target[key] = value;
    }
  }
}

/** @param patch values merged into config.json, or a function modifying it */
export async function patchConfig(context: BrowserContext, patch: object | ((config: any) => void)) {
  annotate(`config.json: ${typeof patch === 'function' ? patch : JSON.stringify(patch)}`);
  await patchJsonResponse(context, '**/static-frontend/config.json*', (config) =>
    typeof patch === 'function' ? patch(config) : merge(config, patch)
  );
}

export async function patchThemes(context: BrowserContext, mutate: (themes: any) => void) {
  await patchJsonResponse(context, '**/themes?*', mutate);
}

/** Simulates another configuration of the theme, group or layer in the admin */
export async function patchTreeItem(context: BrowserContext, name: string, patch: { metadata?: object; [property: string]: unknown }) {
  annotate(`${name}: ${JSON.stringify(patch)}`);
  await patchThemes(context, (themes) => {
    const walk = (items: any[] = []) => {
      for (const item of items) {
        if (item.name === name) {
          merge(item, patch);
        }
        walk(item.children);
      }
    };
    walk(themes.themes);
  });
}

/** QGIS Server OAPIF, needs basic auth */
export const OAPIF_URL = 'mapserv_proxy/qgisserver/ogcapi';
