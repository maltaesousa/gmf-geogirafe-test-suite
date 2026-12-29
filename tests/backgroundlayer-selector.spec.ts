import { test, expect } from './support/fixtures';
import type { Page } from '@playwright/test';
import {
  boundingBox,
  centerMap,
  DEMO,
  expectImagesToDiffer,
  getState,
  mapScreenshot,
  screenshotPixels,
  waitForMapRendered
} from './support/helpers';
import { activateLayer, expandGroup, layerState, wmsLayersOnMap } from './support/layertree';

async function selectBasemap(page: Page, name: string) {
  await page.locator('girafe-basemap button[tip="Select basemap"]').click();
  await page.locator(`girafe-basemap #container button:has(span[i18n="${name}"])`).click();
}

async function activeBasemapNames(page: Page): Promise<string[]> {
  return page.evaluate(() => (document as any).geogirafe.state.activeBasemaps.map((b: any) => b.name));
}

/** Non-transparent pixels */
async function drawnPixels(page: Page): Promise<number> {
  return page.evaluate(() => {
    let count = 0;
    for (const canvas of document.querySelector('girafe-map-2d')!.shadowRoot!.querySelectorAll<HTMLCanvasElement>(
      '.ol-layer canvas'
    )) {
      const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      for (let i = 3; i < data.length; i += 4 * 16) {
        if (data[i] > 0) {
          count++;
        }
      }
    }
    return count;
  });
}

/** RGB of the pixels in the centre of the map, away from the basemap menu */
async function mapPixels(page: Page): Promise<number[]> {
  await waitForMapRendered(page, 15_000);
  const box = await boundingBox(page.locator('girafe-map-2d').first());
  const size = 300;
  return screenshotPixels(
    page,
    await page.screenshot({
      clip: { x: box.x + (box.width - size) / 2, y: box.y + (box.height - size) / 2, width: size, height: size }
    })
  );
}

/** Mean difference per colour channel (0-255) */
function pixelsDistance(a: number[], b: number[]): number {
  return a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;
}

test.describe('Backgroundlayer selector', () => {
  test('#16 Background layers selection', async ({ page }) => {
    await test.step('Open the desktop application: the default background is displayed', async () => {
      await expect.poll(() => activeBasemapNames(page)).toEqual(['OpenStreetMap']);
    });

    await test.step('Select another background: the background changes', async () => {
      const before = await mapScreenshot(page);
      await selectBasemap(page, 'Empty');
      await expect.poll(() => activeBasemapNames(page)).toEqual(['Empty']);
      expectImagesToDiffer(before, await mapScreenshot(page), 'The map background has changed');
    });

    await test.step('Select the first background again', async () => {
      await selectBasemap(page, 'OpenStreetMap');
      await expect.poll(() => activeBasemapNames(page)).toEqual(['OpenStreetMap']);
    });
  });

  test('#17 Select the blank layer: blank background', async ({ page }) => {
    await test.step('Select the Blank background', async () => {
      await selectBasemap(page, 'Empty');
      await expect.poll(() => activeBasemapNames(page)).toEqual(['Empty']);
    });

    await test.step('Without any active layer, nothing is drawn on the map', async () => {
      await mapScreenshot(page);
      await expect.poll(() => drawnPixels(page)).toBe(0);
    });
  });

  test('#244 Basemaps with opacity', async ({ page }) => {
    const container = page.locator('girafe-basemap #container .basemap-container');
    const slider = container.filter({ hasText: DEMO.opacityBasemap }).locator('input[type="range"]');

    /** Real click on the slider, returns the opacity that was set */
    const setOpacity = async (opacity: number) => {
      const { width, height } = await boundingBox(slider);
      await slider.click({ position: { x: Math.min(Math.max(width * opacity, 1), width - 1), y: height / 2 } });
      const value = Number(await slider.inputValue());
      expect(Math.abs(value - opacity)).toBeLessThan(0.1);
      return value;
    };

    /** The aerial image is drawn over the main basemap, according to its opacity */
    const checkOpacity = async (mainBasemap: string) => {
      await setOpacity(0);
      const main = await mapPixels(page);

      await setOpacity(1);
      await expect.poll(() => activeBasemapNames(page)).toEqual([mainBasemap, DEMO.opacityBasemap]);
      await expect
        .poll(async () => pixelsDistance(await mapPixels(page), main), { message: 'The aerial image is displayed' })
        .toBeGreaterThan(30);
      // Until all its tiles are displayed
      let aerial = await mapPixels(page);
      await expect
        .poll(async () => {
          const previous = aerial;
          aerial = await mapPixels(page);
          return pixelsDistance(aerial, previous);
        })
        .toBeLessThan(0.1);

      const opacity = await setOpacity(0.5);
      const blend = main.map((value, i) => value * (1 - opacity) + aerial[i] * opacity);
      await expect
        .poll(async () => pixelsDistance(await mapPixels(page), blend), { message: 'Both basemaps are visible' })
        .toBeLessThan(5);

      await setOpacity(0);
      await expect
        .poll(async () => pixelsDistance(await mapPixels(page), main), { message: 'The aerial image is hidden' })
        .toBeLessThan(5);
    };

    await centerMap(page, DEMO.seedPoint, 8);

    await test.step('Only the configured basemap has an opacity slider', async () => {
      await page.locator('girafe-basemap button[tip="Select basemap"]').click();
      await expect(slider).toBeVisible();
      await expect(container.locator('input[type="range"]')).toHaveCount(1);
    });

    await test.step('Change the opacity over OpenStreetMap', () => checkOpacity('OpenStreetMap'));

    await test.step('Change the opacity over a basemap in another projection', async () => {
      await container.filter({ hasText: 'Swisstopo Vector-Tiles' }).locator('button').click();
      await expect.poll(() => getState(page, 'projection')).toBe('EPSG:3857');
      // The menu closes when a main basemap is selected
      await page.locator('girafe-basemap button[tip="Select basemap"]').click();
      await checkOpacity('Swisstopo Vector-Tiles');
    });
  });

  // The MapServer WMS is only published in EPSG:2056 (as in production): a GetMap in EPSG:3857 fails
  test('Layers stay visible with the Swisstopo vector tiles background', async ({ page }) => {
    /** Screenshots can't tell: the vector tiles never render identically */
    const expectLayerOnMap = async () => {
      expect(await layerState(page, DEMO.mapserverLayer, 'active'), 'The layer is checked in the layer tree').toBe(true);
      await expect
        .poll(() => wmsLayersOnMap(page), { message: 'The WMS image is loaded and drawn over the background' })
        .toEqual([{ layers: DEMO.mapserverLayer, opacity: 1, image: 'loaded' }]);
    };

    await test.step('Check a layer in the layer tree: the layer is displayed on the map', async () => {
      await centerMap(page, DEMO.seedPoint, 8);
      await expandGroup(page, DEMO.mixedGroup);
      await activateLayer(page, DEMO.mapserverLayer);
      await expectLayerOnMap();
    });

    await test.step('Select the Swisstopo Vector-Tiles background', async () => {
      await selectBasemap(page, 'Swisstopo Vector-Tiles');
      await expect.poll(() => activeBasemapNames(page)).toEqual(['Swisstopo Vector-Tiles']);
      await expect.poll(() => getState(page, 'projection')).toBe('EPSG:3857');
      await waitForMapRendered(page);
    });

    await test.step('The layer is still displayed on the map', expectLayerOnMap);
  });
});
