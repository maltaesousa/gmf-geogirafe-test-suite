import { APIRequestContext } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { DEMO, geojsonPayload, getView } from './support/helpers';
import { createFeature, deleteTestFeatures, lv95ToWgs84, point } from './support/editing';
import {
  activateDemoLayer,
  adminRequest,
  dropFileOnMapViewport,
  queryAt,
  querySeedPoint,
  selectionWindow,
  setLanguage,
  useSelectionGrid
} from './support/query';

const [SX, SY] = DEMO.seedPoint;

async function focusedFeatureIds(page: any): Promise<string[]> {
  return page.evaluate(() => (document as any).geogirafe.state.selection.focusedFeatures?.map((f: any) => `${f.getId()}`) ?? []);
}

test.describe('Query window', () => {
  test.describe.configure({ timeout: 180_000 });

  test('#162 Query any layer', async ({ page }) => {
    await activateDemoLayer(page);

    await test.step('1. A popup appears at the bottom right corner of the map with the query results', async () => {
      await querySeedPoint(page);
      const window = selectionWindow(page);
      await expect(window).toBeVisible();
      const box = (await window.boundingBox())!;
      const map = (await page.locator('girafe-map-2d').first().boundingBox())!;
      expect(box.x + box.width / 2, 'in the right half of the map').toBeGreaterThan(map.x + map.width / 2);
      expect(box.y + box.height / 2, 'in the bottom half of the map').toBeGreaterThan(map.y + map.height / 2);
    });

    await test.step('2. Switch between the results, the feature is highlighted without recentering', async () => {
      const centerBefore = (await getView(page)).center;
      const firstFocused = await focusedFeatureIds(page);
      await selectionWindow(page).locator('#next').click();
      await expect.poll(() => focusedFeatureIds(page)).not.toEqual(firstFocused);
      expect((await getView(page)).center, 'No recenter').toEqual(centerBefore);
    });

    await test.step('3. Filter the results within the popup', async () => {
      await expect(selectionWindow(page).locator('input[type="search"], input[placeholder*="ilter"]')).toBeVisible();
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
    await activateDemoLayer(page);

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
    await activateDemoLayer(page);

    await test.step('1. Do a query', async () => {
      await querySeedPoint(page);
    });

    await test.step('2. A magnifier icon allows to recenter the map on the current object', async () => {
      await page.evaluate(() => (document as any).geogirafe.context.mapManager.getMap().getView().setCenter([2600000, 1200000]));
      await selectionWindow(page).locator('button[tip="Zoom to"]').click();
      await expect
        .poll(async () => {
          const { center } = await getView(page);
          return Math.hypot(center[0] - SX, center[1] - SY);
        }, { timeout: 10_000 })
        .toBeLessThan(2000);
    });
  });

  test('#192 Query a feature with numeric attributes', async ({ page }) => {
    const X = 2568000;
    const Y = 1213000;
    // GeoJSON coordinates are in WGS84
    const square = [
      ([[X - 100, Y - 100], [X + 100, Y - 100], [X + 100, Y + 100], [X - 100, Y + 100], [X - 100, Y - 100]] as [number, number][]).map(
        lv95ToWgs84
      )
    ];
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    await test.step('1. Drag and drop a GeoJSON file with numeric attributes', async () => {
      await dropFileOnMapViewport(
        page,
        'numeric.geojson',
        'application/geo+json',
        geojsonPayload([
          {
            type: 'Feature',
            properties: { name: 'pw-192', count: 42, ratio: 3.25 },
            geometry: { type: 'Polygon', coordinates: square }
          }
        ])
      );
    });

    await test.step('2. Query a polygon -> the window opens and the numeric values are displayed, no error', async () => {
      await queryAt(page, [X, Y], 2);
      await expect(selectionWindow(page)).toBeVisible();
      await expect(selectionWindow(page).locator('td.value', { hasText: '42' })).toBeVisible();
      await expect(selectionWindow(page).locator('td.value', { hasText: '3.25' })).toBeVisible();
      expect(errors).toEqual([]);
    });
  });

  test.describe('with test features', () => {
    let api: APIRequestContext;
    const X = 2569000;
    const Y = 1211000;

    test.beforeAll(async ({ playwright }) => {
      api = await adminRequest(playwright);
      await createFeature(api, 'demo01_edit_point', point([X, Y]), {
        // Same origin, the Content Security Policy of the geoportal blocks the other origins
        details: 'pw-221 <iframe src="/static-frontend/about.json"></iframe>'
      });
    });

    test.afterAll(async () => {
      await deleteTestFeatures(api, ['demo01_edit_point'], 'pw-221');
      await api.dispose();
    });

    test('#221 Iframe in query results', async ({ page }) => {
      // The parent polygon covers the test feature
      await activateDemoLayer(page, [...DEMO.overlappingLayers, DEMO.parentLayer]);

      await test.step('1. Query a feature whose attribute contains an iframe -> the iframe is displayed', async () => {
        await queryAt(page, [X, Y], 1);
        const iframe = selectionWindow(page).locator('td.value iframe');
        await expect(iframe).toBeAttached();
        await expect(iframe.contentFrame().locator('body')).not.toBeEmpty();
      });
    });
  });

  test('#231 Get directions to a feature', async ({ page, context }) => {
    await context.route(/(maps\.apple\.com|google\.com|openstreetmap\.org)/, (route) =>
      route.fulfill({ body: '<html>directions</html>', contentType: 'text/html' })
    );
    await activateDemoLayer(page);

    await test.step('1. Query a point feature', async () => {
      await querySeedPoint(page);
      // Focus the point (the parent polygon is the other result)
      for (let i = 0; i < 2 && !(await focusedFeatureIds(page)).some((id) => id.startsWith('demo01')); i++) {
        await selectionWindow(page).locator('#next').click();
      }
      expect(await focusedFeatureIds(page)).toEqual(['demo01_edit_point.1']);
    });

    await test.step('2. Get directions in the window: Apple Maps, Google Maps or OSM open the itinerary', async () => {
      const button = selectionWindow(page).locator('button[tip="Navigate to Selection"]');
      await expect(button).toBeEnabled();
      await button.click();
      const providers = selectionWindow(page).locator('.directions-provider-dropdown-item');
      await expect(providers).toHaveText(['Apple Maps', 'Google Maps', 'OpenStreetMap'].map((t) => new RegExp(t, 'i')));
      const [popup] = await Promise.all([context.waitForEvent('page'), providers.last().click()]);
      expect(popup.url()).toContain('openstreetmap.org/directions');
      expect(popup.url()).toContain('47.0');
              // The map doesn't render in a background tab (requestAnimationFrame paused)
        await page.bringToFront();
    });
  });

  test.describe('with the results in the grid', () => {
    test.beforeEach(async ({ context }) => {
      await useSelectionGrid(context);
    });

    test('#231 Get directions to a feature (grid)', async ({ page, context }) => {
      await context.route(/(maps\.apple\.com|google\.com|openstreetmap\.org)/, (route) =>
        route.fulfill({ body: '<html>directions</html>', contentType: 'text/html' })
      );
      await activateDemoLayer(page);

      await test.step('1. Query a point feature', async () => {
        await querySeedPoint(page);
      });

      await test.step('2. Get directions in the grid', async () => {
        const grid = page.locator('girafe-selection-grid');
        await grid.locator('#header button.gg-tab', { hasText: 'demo01_edit_point' }).click();
        await grid.locator('.tabulator-row').first().click();
        const button = grid.locator('button[tip="Navigate to Selection"]');
        await expect(button).toBeEnabled();
        await button.click();
        const [popup] = await Promise.all([
          context.waitForEvent('page'),
          grid.locator('.directions-provider-dropdown-item').last().click()
        ]);
        expect(popup.url()).toContain('openstreetmap.org/directions');
      });
    });
  });
});
