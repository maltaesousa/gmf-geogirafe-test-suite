import { test, expect } from './support/fixtures';
import type { Page } from '@playwright/test';
import { DEMO, centerMap, mapScreenshot, expectImagesToDiffer, screenshotPixels, waitForMapRendered } from './support/helpers';
import { activateLayer, expandGroup } from './support/layertree';

async function selectBasemap(page: Page, name: string) {
  await page.locator('girafe-basemap button[tip="Select basemap"]').click();
  await page.locator(`girafe-basemap #container button:has(span[i18n="${name}"])`).click();
}

async function activeBasemapNames(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Object.values<any>((document as any).geogirafe.state.activeBasemaps ?? {}).map((b) => b.name)
  );
}

/** Leaves only */
async function activeTreeLayers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const flat = (l: any): any[] => [l, ...(l.children ?? []).flatMap(flat)];
    return (document as any).geogirafe.state.layers.layersList
      .flatMap(flat)
      .filter((l: any) => !l.children?.length && l.active)
      .map((l: any) => l.name);
  });
}

/** 'error' when the GetMap was refused: screenshots can't tell, the vector tiles never render identically */
async function wmsImagesOnMap(page: Page): Promise<{ layers: string; image: string }[]> {
  await waitForMapRendered(page, 15_000);
  return page.evaluate(() => {
    const states = ['idle', 'loading', 'loaded', 'error', 'empty'];
    const result: { layers: string; image: string }[] = [];
    const walk = (layer: any) => {
      if (!layer.getVisible()) {
        return;
      }
      if (typeof layer.getLayers === 'function') {
        layer.getLayers().forEach(walk);
        return;
      }
      const source = layer.getSource?.();
      const layers = source?.getParams?.()?.LAYERS;
      if (layers) {
        result.push({ layers: String(layers), image: states[source.image?.getState()] ?? 'none' });
      }
    };
    (document as any).geogirafe.context.mapManager.getMap().getLayers().forEach(walk);
    return result;
  });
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
  const box = (await page.locator('girafe-map-2d').first().boundingBox())!;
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
      const { width, height } = (await slider.boundingBox())!;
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
      const aerial = await mapPixels(page);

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
      await expect.poll(() => page.evaluate(() => (document as any).geogirafe.state.projection)).toBe('EPSG:3857');
      // The menu closes when a main basemap is selected
      await page.locator('girafe-basemap button[tip="Select basemap"]').click();
      await checkOpacity('Swisstopo Vector-Tiles');
    });
  });

  // The MapServer WMS is only published in EPSG:2056 (as in production): a GetMap in EPSG:3857 fails
  test('Layers stay visible with the Swisstopo vector tiles background', async ({ page }) => {
    let treeLayers: string[] = [];
    let wmsLayers: string[] = [];

    await test.step('Check a layer in the layer tree: the layer is displayed on the map', async () => {
      await centerMap(page, DEMO.seedPoint, 8);
      await expandGroup(page, DEMO.mixedGroup);
      await activateLayer(page, DEMO.mapserverLayer);
      treeLayers = await activeTreeLayers(page);
      expect(treeLayers).toContain(DEMO.mapserverLayer);
      await expect.poll(async () => (await wmsImagesOnMap(page)).every((l) => l.image === 'loaded')).toBe(true);
      wmsLayers = (await wmsImagesOnMap(page)).map((l) => l.layers);
      expect(wmsLayers.length).toBeGreaterThan(0);
    });

    await test.step('Select the Swisstopo Vector-Tiles background', async () => {
      await selectBasemap(page, 'Swisstopo Vector-Tiles');
      await expect.poll(() => activeBasemapNames(page)).toEqual(['Swisstopo Vector-Tiles']);
      await expect.poll(() => page.evaluate(() => (document as any).geogirafe.state.projection)).toBe('EPSG:3857');
    });

    await test.step('All the layers of the layer tree are still displayed on the map', async () => {
      expect(await activeTreeLayers(page), 'The layers are still checked in the layer tree').toEqual(treeLayers);
      await expect
        .poll(() => wmsImagesOnMap(page), { message: 'The WMS images are loaded and drawn over the background' })
        .toEqual(wmsLayers.map((layers) => ({ layers, image: 'loaded' })));
    });
  });
});
