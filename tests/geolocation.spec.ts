import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, DEMO, getView } from './support/helpers';

// The browser position: the seed point (EPSG:2056 2558000, 1211000) in WGS 84
test.use({
  permissions: ['geolocation'],
  geolocation: { longitude: 6.885904, latitude: 47.048692, accuracy: 20 }
});

/** The features of the geolocation overlay (position and accuracy) */
async function geolocationFeatures(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const types: string[] = [];
    const map = (document as any).geogirafe.context.mapManager.getMap();
    for (const layer of map.getAllLayers()) {
      for (const feature of layer.getSource?.()?.getFeatures?.() ?? []) {
        const type = feature.get('type');
        if (type === 'position' || type === 'accuracy') {
          types.push(type);
        }
      }
    }
    return types.sort();
  });
}

async function distanceToPosition(page: Page) {
  const { center } = await getView(page);
  return Math.hypot(center[0] - DEMO.seedPoint[0], center[1] - DEMO.seedPoint[1]);
}

test.describe('Geolocation', () => {
  test('#89 Activate desktop geolocalisation', async ({ page }) => {
    const locate = page.locator('girafe-map-2d button[tip="Locate user"]');
    const disable = page.locator('girafe-map-2d button[tip="Disable locate user"]');

    await test.step('Click on the geolocalisation button: the location is updated on the map with an overlay', async () => {
      // The map starts centered on the seed point: move it away first
      await centerMap(page, [DEMO.seedPoint[0] - 5000, DEMO.seedPoint[1] + 3000]);
      expect(await distanceToPosition(page)).toBeGreaterThan(50);
      await locate.click();
      await expect.poll(() => geolocationFeatures(page)).toEqual(['accuracy', 'position']);
      await expect.poll(() => distanceToPosition(page)).toBeLessThan(5);
      await expect(disable).toBeVisible();
    });

    await test.step('Pan the map and click on the geolocalisation button again: the map is centered back', async () => {
      await page.evaluate(() => {
        const view = (document as any).geogirafe.context.mapManager.getMap().getView();
        const [x, y] = view.getCenter();
        view.setCenter([x + 3000, y - 2000]);
      });
      await expect.poll(() => distanceToPosition(page)).toBeGreaterThan(1000);
      await locate.click();
      await expect.poll(() => distanceToPosition(page)).toBeLessThan(5);
    });

    await test.step('Close the tool: the map overlay is removed', async () => {
      // The tool is closed with its own button ("Disable locate user")
      await disable.click();
      await expect.poll(() => geolocationFeatures(page)).toEqual([]);
      await expect(disable).toBeHidden();
    });
  });
});
