import { BrowserContext, Locator, Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { boundingBox, centerMap, DEMO, dropFileOnMap, geojsonPayload, getView, setLanguage } from './support/helpers';
import { point, polygon } from './support/editing';
import { filterFromTree } from './support/filters';
import { activateDemoLayers } from './support/layertree';
import {
  queryAt,
  querySeedPoint,
  SEED_LAYERS,
  selectedFeatures,
  selectionGrid,
  selectionWindow,
  useSelectionGrid
} from './support/query';

async function focusedFeatureIds(page: Page): Promise<string[]> {
  return page.evaluate(() => (document as any).geogirafe.state.selection.focusedFeatures?.map((f: any) => `${f.getId()}`) ?? []);
}

/** Opens the last provider, OpenStreetMap */
async function openDirections(context: BrowserContext, results: Locator) {
  await context.route(/openstreetmap\.org\/directions/, (route) => route.fulfill({ body: '<html>directions</html>', contentType: 'text/html' }));
  const button = results.locator('button[tip="Navigate to Selection"]');
  await expect(button).toBeEnabled();
  await button.click();
  const providers = results.locator('.directions-provider-dropdown-item');
  await expect(providers).toHaveText([/Apple Maps/i, /Google Maps/i, /OpenStreetMap/i]);
  const [popup] = await Promise.all([context.waitForEvent('page'), providers.last().click()]);
  expect(popup.url()).toMatch(/openstreetmap\.org\/directions.*47\.0/);
}

test.describe('Query window', () => {

  test('#162 Query any layer', async ({ page }) => {
    await activateDemoLayers(page, SEED_LAYERS);

    const details = async () => (await selectedFeatures(page)).map((f) => f.properties.details);
    const queryWithFilter = async (value: string, expectedCount: number) => {
      const request = page.waitForRequest((r) => {
        const body = r.postData() ?? '';
        return body.includes('GetFeature') && body.includes('PropertyIsEqualTo') && body.includes(value);
      });
      await queryAt(page, DEMO.seedPoint, expectedCount);
      await request;
    };

    await test.step('Filter the layer: the filter is sent in the WFS query, only the filtered data is returned', async () => {
      await filterFromTree(page, 'details', 'eq', 'no such value');
      // Only the parent polygon, which isn't filtered
      await queryWithFilter('no such value', 1);
      expect(await details()).not.toContain(DEMO.seedPointDetails);

      await filterFromTree(page, 'details', 'eq', DEMO.seedPointDetails);
      // GeoGirafe queries the filtered layer again by itself: its late result would replace the one of the next query
      await expect.poll(details).toContain(DEMO.seedPointDetails);
      await queryWithFilter(DEMO.seedPointDetails, 2);
      expect(await details()).toContain(DEMO.seedPointDetails);
    });

    await test.step('1. A popup appears at the bottom of the map with the query results', async () => {
      const window = selectionWindow(page);
      await expect(window).toBeVisible();
      const box = await boundingBox(window);
      const map = await boundingBox(page.locator('girafe-map-2d').first());
      expect(Math.abs(map.y + map.height - (box.y + box.height)), 'at the bottom of the map').toBeLessThan(50);
    });

    await test.step('2. Switch between the results, the feature is highlighted without recentering', async () => {
      const centerBefore = (await getView(page)).center;
      const firstFocused = await focusedFeatureIds(page);
      // The click is lost if a late result resets the window
      await expect(async () => {
        await selectionWindow(page).locator('#next').click();
        await expect.poll(() => focusedFeatureIds(page), { timeout: 3_000 }).not.toEqual(firstFocused);
      }).toPass({ timeout: 15_000 });
      expect((await getView(page)).center, 'No recenter').toEqual(centerBefore);
    });

    await test.step('4. Export a CSV of the results per layer', async () => {
      await selectionWindow(page).locator('button[tip="Generate CSV"]').click();
      const options = selectionWindow(page).locator('#layers-dropdown option');
      await expect(options).toHaveCount(2);
      const [download] = await Promise.all([page.waitForEvent('download'), options.first().click()]);
      expect(download.suggestedFilename()).toMatch(/\.csv$/);
    });
  });

  test('#163 WFS result in popup window', async ({ page }) => {
    await activateDemoLayers(page, SEED_LAYERS);

    await test.step('1-2. Do a query: a window is open with the result', async () => {
      await querySeedPoint(page);
      await expect(selectionWindow(page)).toBeVisible();
    });

    await test.step('Only the first feature is open', async () => {
      await expect(selectionWindow(page).locator('#counter input')).toHaveValue('1');
      await expect(selectionWindow(page).locator('#counter')).toContainText('2');
      await expect(selectionWindow(page).locator('td.feature-id')).toHaveCount(1);
    });

    await test.step('3. A specific feature can be displayed', async () => {
      const first = await selectionWindow(page).locator('td.feature-id').innerText();
      await selectionWindow(page).locator('#end').click();
      await expect(selectionWindow(page).locator('#counter input')).toHaveValue('2');
      await expect(selectionWindow(page).locator('td.feature-id')).not.toHaveText(first);
    });

    await test.step('4. Translations are made', async () => {
      await expect(selectionWindow(page).locator('#header .title')).toHaveText('Results');
      await setLanguage(page, 'fr');
      await expect(selectionWindow(page).locator('#header .title')).toHaveText('Résultats');
    });
  });

  test('#182 Recenter map from query window', async ({ page }) => {
    await activateDemoLayers(page, SEED_LAYERS);

    await test.step('1. Do a query', async () => {
      await querySeedPoint(page);
    });

    await test.step('2. A magnifier icon allows to recenter the map on the current object', async () => {
      await centerMap(page, [2600000, 1200000]);
      await selectionWindow(page).locator('button[tip="Zoom to"]').click();
      await expect
        .poll(async () => {
          const { center } = await getView(page);
          return Math.hypot(center[0] - DEMO.seedPoint[0], center[1] - DEMO.seedPoint[1]);
        })
        .toBeLessThan(2000);
    });
  });

  test('#192 Query a feature with numeric attributes', async ({ page }) => {
    const [x, y] = [2568000, 1213000];
    const square = polygon([[x - 100, y - 100], [x + 100, y - 100], [x + 100, y + 100], [x - 100, y + 100]]);
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await test.step('1. Drag and drop a GeoJSON file with numeric attributes', async () => {
      await dropFileOnMap(
        page,
        'numeric.geojson',
        'application/geo+json',
        geojsonPayload([
          {
            type: 'Feature',
            properties: { name: 'pw-192', count: 42, ratio: 3.25 },
            geometry: square
          }
        ])
      );
    });

    await test.step('2. Query a polygon -> the window opens and the numeric values are displayed, no error', async () => {
      await queryAt(page, [x, y], 1);
      await expect(selectionWindow(page)).toBeVisible();
      await expect(selectionWindow(page).locator('td.value', { hasText: '42' })).toBeVisible();
      await expect(selectionWindow(page).locator('td.value', { hasText: '3.25' })).toBeVisible();
      expect(errors).toEqual([]);
    });
  });

  test('#221 Iframe in query results', async ({ page, testFeatures }) => {
    await testFeatures.create(DEMO.layer, point(testFeatures.center), {
      // Same origin: the geoportal CSP blocks the others
      details: `${testFeatures.details} <iframe src="/static-frontend/about.json"></iframe>`
    });
    await activateDemoLayers(page);

    await test.step('1. Query a feature whose attribute contains an iframe -> the iframe is displayed', async () => {
      await queryAt(page, testFeatures.center, 1, 1);
      const iframe = selectionWindow(page).locator('td.value iframe');
      await expect(iframe).toBeAttached();
      await expect(iframe.contentFrame().locator('body')).not.toBeEmpty();
    });
  });

  test('#231 Get directions to a feature', async ({ page, context }) => {
    await activateDemoLayers(page, SEED_LAYERS);

    await test.step('1. Query a point feature', async () => {
      await querySeedPoint(page);
      // The parent polygon is the other result
      for (let i = 0; i < 2 && !(await focusedFeatureIds(page)).some((id) => id.startsWith('demo01')); i++) {
        await selectionWindow(page).locator('#next').click();
      }
      expect(await focusedFeatureIds(page)).toEqual(['demo01_edit_point.1']);
    });

    await test.step('2. Get directions in the window: Apple Maps, Google Maps or OSM open the itinerary', () =>
      openDirections(context, selectionWindow(page)));
  });

  test.describe('with the results in the grid', () => {
    test.beforeEach(async ({ context }) => {
      await useSelectionGrid(context);
    });

    test('#231 Get directions to a feature (grid)', async ({ page, context }) => {
      await activateDemoLayers(page, SEED_LAYERS);

      await test.step('1. Query a point feature', async () => {
        await querySeedPoint(page);
        await selectionGrid(page).locator('#header button.gg-tab', { hasText: DEMO.layer }).click();
        await selectionGrid(page).locator('.tabulator-row').first().click();
      });

      await test.step('2. Get directions in the grid', () => openDirections(context, selectionGrid(page)));
    });
  });
});
