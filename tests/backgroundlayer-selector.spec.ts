import { test, expect } from './support/fixtures';
import type { Page } from '@playwright/test';
import { DEMO, centerMap, mapScreenshot, expectImagesToDiffer, waitForMapRendered } from './support/helpers';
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

/** Names of the active layers (leaves) of the layer tree */
async function activeTreeLayers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const flat = (l: any): any[] => [l, ...(l.children ?? []).flatMap(flat)];
    return (document as any).geogirafe.state.layers.layersList
      .flatMap(flat)
      .filter((l: any) => !l.children?.length && l.active)
      .map((l: any) => l.name);
  });
}

/**
 * The visible WMS layers of the OpenLayers map, with the state of their current image: 'loaded', or 'error' when
 * the server refused the GetMap (nothing is drawn). A screenshot comparison can't tell, the vector tiles
 * background is never rendered twice the same.
 */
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

/** Number of non transparent pixels drawn by the layers of the map */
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

  // The WMS layer of MapServer is only published in EPSG:2056, like in production: a GetMap in EPSG:3857 fails
  test('Layers stay visible with the Swisstopo vector tiles background', async ({ page }) => {
    let treeLayers: string[] = [];
    let wmsLayers: string[] = [];

    await test.step('Check a layer in the layer tree: the layer is displayed on the map', async () => {
      await centerMap(page, DEMO.seedPoint, 8);
      await expandGroup(page, DEMO.group);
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
