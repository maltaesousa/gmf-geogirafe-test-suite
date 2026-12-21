import { BrowserContext, Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { baseURL } from '../playwright.config';
import { DEMO } from './support/helpers';
import { collectErrors } from './support/ui';
import { BROWSER_ARGS } from './support/localhost-dns';

const APP = new URL(baseURL).origin;
const OTHER_DOMAIN = 'https://other-site.localhost';
const ICON = `${APP}/static-frontend/api/parking.png`;
const [X, Y] = DEMO.seedPoint;

/**
 * Serves, at origin/pw-api.html, a web page that includes the GeoGirafe API as documented in api.html,
 * with a <geogirafe-map> element with the given attributes.
 */
async function openApiPage(context: BrowserContext, attributes: string, origin = APP, errors: string[] = []): Promise<Page> {
  const html = `<!doctype html><html><head>
    <script type="module" crossorigin src="${APP}/static-frontend/geogirafe-api.js"></script>
    <link rel="stylesheet" href="${APP}/static-frontend/geogirafe-api.css" />
    </head><body style="margin: 0">
    <div style="position: relative; width: 800px; height: 600px">
      <geogirafe-map ${attributes} style="position: absolute; width: 100%; height: 100%"></geogirafe-map>
    </div></body></html>`;
  await context.route(`${origin}/pw-api.html`, (route) => route.fulfill({ contentType: 'text/html', body: html }));
  const page = await context.newPage();
  collectErrors(page, errors);
  await page.goto(`${origin}/pw-api.html`);
  await expect
    .poll(() => page.evaluate(() => !!(document.querySelector('geogirafe-map') as any)?.context?.mapManager?.getMap()), {
      message: `The map of the API is created. Errors: ${errors.join(' | ')}`,
      timeout: 30_000
    })
    .toBe(true);
  return page;
}

type MarkerInfo = { position: number[]; src: string; width?: number; anchorFraction?: number[]; loaded: boolean };

/** The markers drawn on the map of the API */
async function apiMarkers(page: Page): Promise<MarkerInfo[]> {
  return page.evaluate(() => {
    const map = (document.querySelector('geogirafe-map') as any).context.mapManager.getMap();
    const markers: any[] = [];
    for (const layer of map.getAllLayers()) {
      for (const feature of layer.getSource?.()?.getFeatures?.() ?? []) {
        if (feature.get('mapMarker')) {
          const icon = feature.getStyle().getImage();
          markers.push({
            position: feature.getGeometry().getCoordinates(),
            src: icon.getSrc(),
            width: icon.getWidth?.(),
            // The anchor relative to the icon size (OpenLayers gives it in pixels of the original image)
            anchorFraction: icon.getAnchor?.() && icon.getSize?.() ? icon.getAnchor().map((a: number, i: number) => a / icon.getSize()[i]) : undefined,
            // ImageState.LOADED
            loaded: icon.getImageState() === 2
          });
        }
      }
    }
    return markers;
  });
}

/** Pixel position in the page of a map coordinate of the API map */
async function apiPixel(page: Page, coordinate: number[]) {
  return page.evaluate((c) => {
    const element = document.querySelector('geogirafe-map') as any;
    const map = element.context.mapManager.getMap();
    const pixel = map.getPixelFromCoordinate(c);
    const rect = map.getViewport().getBoundingClientRect();
    return { x: rect.left + pixel[0], y: rect.top + pixel[1] };
  }, coordinate);
}

const apiShadow = (page: Page) => page.locator('geogirafe-map');

// The page of another domain is simulated by Playwright: disable the Chromium protection of the local network
// (the geoportal runs on localhost), the CORS rules still apply
test.use({
  launchOptions: {
    args: [
      ...BROWSER_ARGS,
      '--disable-features=LocalNetworkAccessChecks,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests'
    ]
  }
});

test.describe('API', () => {
  test('#225 API markers from a text file', async ({ context }) => {
    // Tab separated files: point, title, description, icon, size and offset
    const newFormat = [
      'point\ttitle\tdescription\ticon\ticonSize\ticonOffset',
      `${X},${Y}\tNew marker\tNew format description\t${ICON}\t32,32\t-16,-32`
    ].join('\n');
    // Old (MapBS) format: the coordinates are in the reverse order, and the offset refers to the size of the
    // original image (24x24): -12,-24 is the bottom center
    const oldFormat = [
      'point\ttitle\tdescription\ticon\ticonSize\ticonOffset',
      `${Y + 500},${X + 500}\tOld marker\tOld format description\t${ICON}\t32,32\t-12,-24`
    ].join('\n');
    await context.route(`${APP}/pw-markers.txt`, (route) => route.fulfill({ contentType: 'text/plain', body: newFormat }));
    await context.route(`${APP}/pw-markers-legacy.txt`, (route) =>
      route.fulfill({ contentType: 'text/plain', body: oldFormat })
    );

    for (const [format, file, position, title, description] of [
      ['new', 'pw-markers.txt', [X, Y], 'New marker', 'New format description'],
      ['old (MapBS)', 'pw-markers-legacy.txt', [X + 500, Y + 500], 'Old marker', 'Old format description']
    ] as const) {
      const page = await openApiPage(context, `center="${X},${Y}" zoom="5" markersfile="${APP}/${file}"`);

      await test.step(`1. markersfile with the ${format} format: the markers are displayed with the given icon, size and offset`, async () => {
        await expect.poll(async () => (await apiMarkers(page)).length).toBe(1);
        const [marker] = await apiMarkers(page);
        expect(marker.position).toEqual(position);
        expect(marker.src).toBe(ICON);
        expect(marker.width).toBe(32);
        // offset -16,-32 for a 32x32 icon: anchored at the bottom center
        expect(marker.anchorFraction).toEqual([0.5, 1]);
        await expect.poll(async () => (await apiMarkers(page))[0].loaded, 'The icon is loaded').toBe(true);
      });

      await test.step(`2. Hover / click on the ${format} marker: a tooltip with title and description is shown`, async () => {
        // The icon is anchored at its bottom center
        const { x, y } = await apiPixel(page, [...position]);
        await page.mouse.move(x, y - 10);
        await page.mouse.click(x, y - 10);
        const tooltip = apiShadow(page).locator('girafe-custom-context-menu .map-info-contextmenu');
        await expect(tooltip).toBeVisible();
        await expect(tooltip).toContainText(title);
        await expect(tooltip).toContainText(description);
      });
      await page.close();
    }
  });

  test('#226 Marker size and offset', async ({ context, page }) => {
    await test.step('1. The markers attribute with size and offset: the markers have the right size and position', async () => {
      const apiPage = await openApiPage(context, `center="${X},${Y}" zoom="5" markers="${X},${Y}|${ICON}|32,32|-8,12"`);
      await expect.poll(async () => (await apiMarkers(apiPage)).length).toBeGreaterThan(0);
      expect
        .soft((await apiMarkers(apiPage)).length, 'One marker drawn on the map (one marker in the markers attribute)')
        .toBe(1);
      const [marker] = await apiMarkers(apiPage);
      expect(marker.position).toEqual([X, Y]);
      expect(marker.width).toBe(32);
      // offset -8,12 for a 32x32 icon
      expect(marker.anchorFraction).toEqual([0.25, 0.375]);
      await expect.poll(async () => (await apiMarkers(apiPage))[0].loaded, 'The icon is loaded').toBe(true);
    });

    await test.step('2. Same with the permalink parameters map_marker_size and map_marker_offset', async () => {
      await page.goto(
        `?map_x=${X}&map_y=${Y}&map_zoom=5&map_marker=${encodeURIComponent(ICON)}&map_marker_size=32,32&map_marker_offset=-8,12`
      );
      await page.locator('div#splash-screen').waitFor({ state: 'detached', timeout: 30_000 });
      await expect
        .poll(() => page.evaluate(() => JSON.parse(JSON.stringify((document as any).geogirafe.state.position.markers))))
        .toEqual([{ imageUrl: ICON, position: [X, Y], size: [32, 32], offset: [-8, 12] }]);
    });
  });

  test('#227 API from another domain', async ({ context }) => {
    const errors: string[] = [];
    const failed: string[] = [];
    context.on('response', (response) => {
      if (response.status() >= 400 && response.url().startsWith(OTHER_DOMAIN)) {
        failed.push(`${response.status()} ${response.url()}`);
      }
    });

    let page: Page;
    await test.step('1. Include the API in a page hosted on another domain', async () => {
      page = await openApiPage(
        context,
        `center="${X},${Y}" zoom="5" basemapselector markers="${X},${Y}|${ICON}|32,32|-16,-32"`,
        OTHER_DOMAIN,
        errors
      );
    });

    await test.step('The map is displayed with its styles and images (no relative URL errors)', async () => {
      await expect(apiShadow(page).locator('girafe-map-2d #ol-map canvas').first()).toBeVisible({ timeout: 30_000 });
      await expect(apiShadow(page).locator('girafe-basemap')).toBeVisible();
      await expect.poll(async () => (await apiMarkers(page))[0]?.loaded, 'The marker icon is loaded').toBe(true);
      // The styles of the API are applied (e.g. the zoom buttons of the map)
      const zoomIn = apiShadow(page).locator('girafe-map-2d button[title="Zoom in"]');
      await expect(zoomIn).toBeVisible();
      expect(await zoomIn.evaluate((button) => getComputedStyle(button).position)).not.toBe('static');
      expect(failed, 'Resources requested on the domain of the page instead of the API').toEqual([]);
      expect(errors.filter((e) => /CORS|Cross-Origin|blocked/i.test(e)), 'CORS errors').toEqual([]);
    });
  });

  test('#228 API features', async ({ context }) => {
    const page = await openApiPage(
      context,
      [
        `center="${X},${Y}"`,
        'zoom="5"',
        `crosshair="${X - 500},${Y}"`,
        `tooltip="${X + 500},${Y}|API title|Hello from the API"`,
        `markers="${X},${Y - 500}|${ICON}|32,32|-16,-32"`,
        `layers="${DEMO.layer}"`,
        'basemapselector',
        'searchbar',
        'selectionbox'
      ].join(' ')
    );
    const shadow = apiShadow(page);
    const state = <T>(fn: string) =>
      page.evaluate((f) => new Function('state', `return ${f}`)((document.querySelector('geogirafe-map') as any).context.stateManager.state), fn) as Promise<T>;

    await test.step('Crosshair', async () => {
      const crosshairPoints = () => page.evaluate(() => {
        const map = (document.querySelector('geogirafe-map') as any).context.mapManager.getMap();
        const coordinates: number[][] = [];
        for (const layer of map.getAllLayers()) {
          for (const feature of layer.getSource?.()?.getFeatures?.() ?? []) {
            if (!feature.get('mapMarker') && feature.getGeometry()?.getType() === 'Point') {
              coordinates.push(feature.getGeometry().getCoordinates());
            }
          }
        }
        return coordinates;
      });
      await expect.poll(crosshairPoints).toContainEqual([X - 500, Y]);
    });

    await test.step('Tooltip', async () => {
      const tooltip = shadow.locator('girafe-custom-context-menu .map-info-contextmenu');
      await expect(tooltip).toBeVisible();
      await expect(tooltip).toContainText('API title');
      await expect(tooltip).toContainText('Hello from the API');
    });

    await test.step('Markers', async () => {
      await expect.poll(async () => (await apiMarkers(page)).map((m) => m.position)).toContainEqual([X, Y - 500]);
    });

    await test.step('Layers', async () => {
      await expect
        .poll(() =>
          page.evaluate((name) => {
            const map = (document.querySelector('geogirafe-map') as any).context.mapManager.getMap();
            return JSON.stringify(map.getAllLayers().map((l: any) => l.getSource?.()?.getParams?.()?.LAYERS ?? ''));
          }, DEMO.layer)
        )
        .toContain('demo01_edit_point');
    });

    await test.step('Basemap selector', async () => {
      await expect(shadow.locator('girafe-basemap')).toBeVisible();
      await shadow.locator('girafe-basemap button[tip="Select basemap"]').click();
      await shadow.locator('girafe-basemap button', { hasText: 'Blank' }).click();
      await expect
        .poll(() => state<string[]>('state.activeBasemaps.map((b) => b.name)'))
        .toEqual(['Empty']);
    });

    await test.step('Search bar', async () => {
      const search = shadow.locator('girafe-search input').first();
      await expect(search).toBeVisible();
      await search.fill(DEMO.seedPointDetails);
      await expect(shadow.locator('girafe-search').getByText(DEMO.seedPointDetails).first()).toBeVisible({ timeout: 15_000 });
      await search.fill('');
    });

    await test.step('Selection box: a query displays the result in a window', async () => {
      const { x, y } = await apiPixel(page, [X, Y]);
      await page.mouse.click(x, y);
      await expect(shadow.locator('girafe-selection-window #draggable')).toBeVisible({ timeout: 30_000 });
      await expect(shadow.locator('girafe-selection-window td.value', { hasText: DEMO.seedPointDetails })).toBeVisible();
    });
  });
});
