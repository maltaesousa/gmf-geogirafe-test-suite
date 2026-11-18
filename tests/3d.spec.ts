import { BrowserContext, Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, DEMO, getView, openPanel, patchConfig, treeItem } from './support/helpers';
import { boundingBox, openApp } from './support/ui';

// Cesium needs time to load
test.setTimeout(120_000);

/** Terrain and imagery of swisstopo, as in production (not in the default configuration of the demo) */
async function useSwissTerrain(context: BrowserContext) {
  test.info().annotations.push({ type: 'configuration', description: 'map3d with the swisstopo terrain and imagery' });
  await patchConfig(context, (config) => {
    config.map3d = {
      ...config.map3d,
      terrainUrl: 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/',
      terrainImagery: {
        url: 'https://wmts20.geo.admin.ch/1.0.0/ch.swisstopo.swissimage-product/default/current/4326/{z}/{x}/{y}.jpeg',
        minLoD: 8,
        maxLoD: 17,
        coverageArea: [5.013926957923385, 45.35600133779394, 11.477436312994008, 48.27502358353741]
      }
    };
  });
}

/** Displays the 2D map and the 3D map side by side, with the layout panel */
async function show2dAnd3d(page: Page) {
  await openPanel(page, 'layout-panel');
  await page.locator('girafe-layout button[tip="2x1"]').click();
  await page.locator('girafe-layout select.cell-select').nth(1).selectOption('map-3d');
  await openPanel(page, 'layout-panel');
}

async function waitForGlobe(page: Page) {
  await page.waitForFunction(() => (document as any).geogirafe.state.globe.loaded, undefined, { timeout: 90_000 });
  await page.waitForFunction(() => (document.querySelector('girafe-map-3d') as any).globe?.scene?.globe?.tilesLoaded, undefined, {
    timeout: 90_000
  });
}

type CameraPosition = { longitude: number; latitude: number; height: number };

async function cameraPosition(page: Page): Promise<CameraPosition> {
  return page.evaluate(() => {
    const position = (document.querySelector('girafe-map-3d') as any).globe.scene.camera.positionCartographic;
    return { longitude: position.longitude, latitude: position.latitude, height: position.height };
  });
}

/** The WMS layers names of the Cesium imagery layers */
async function cesiumWmsLayers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const layers = (document.querySelector('girafe-map-3d') as any).globe.scene.imageryLayers;
    const names: string[] = [];
    for (let i = 0; i < layers.length; i++) {
      const provider = layers.get(i).imageryProvider;
      if (typeof provider.layers === 'string') {
        names.push(provider.layers);
      }
    }
    return names;
  });
}

/** The texts of the labels of the 3D view: drawing in progress (entities) and drawn features (label primitives) */
async function cesiumDrawingLabels(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const map3d = (document.querySelector('girafe-map-3d') as any);
    const texts: string[] = map3d.map3d
      .getDataSourceDisplay()
      .defaultDataSource.entities.values.map((entity: any) => entity.label?.text?.getValue?.())
      .filter((text: string | undefined) => !!text);
    const walk = (primitive: any, depth: number) => {
      if (!primitive || depth > 6) {
        return;
      }
      for (const label of primitive._labels ?? []) {
        texts.push(label.text);
      }
      if (typeof primitive.length === 'number' && typeof primitive.get === 'function') {
        for (let i = 0; i < primitive.length; i++) {
          walk(primitive.get(i), depth + 1);
        }
      }
    };
    walk(map3d.globe.scene.primitives, 0);
    return texts;
  });
}

/** Clicks on the 3D map, relative to its center, in pixels */
async function clickOn3d(page: Page, dx: number, dy: number, clickCount = 1) {
  const box = await boundingBox(page.locator('girafe-map-3d'));
  await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { clickCount });
}

test.describe('3D', () => {
  test('#2 Open 3D panel', async ({ context }) => {
    await useSwissTerrain(context);
    const page = await openApp(context);
    const terrainRequests: number[] = [];
    page.on('response', (response) => {
      if (response.url().startsWith('https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/')) {
        terrainRequests.push(response.status());
      }
    });

    await test.step('Open the 3D map: Cesium is loading', async () => {
      await show2dAnd3d(page);
      await expect(page.locator('girafe-map-3d')).toBeVisible();
      await expect(page.locator('girafe-map-3d [i18n="Loading cesium..."]')).toBeAttached();
    });

    await test.step('The globe is visible with a textured terrain', async () => {
      await waitForGlobe(page);
      await expect(page.locator('girafe-map-3d canvas').first()).toBeVisible();
      expect(terrainRequests.length, 'Terrain tiles loaded').toBeGreaterThan(0);
      expect(terrainRequests.filter((status) => status >= 400), 'Terrain tiles in error').toEqual([]);
      const imageryLayers = await page.evaluate(
        () => (document.querySelector('girafe-map-3d') as any).globe.scene.imageryLayers.length
      );
      expect(imageryLayers, 'Imagery (texture) layers').toBeGreaterThan(0);
      // The rendered globe is not uniform
      const screenshot = await page.locator('girafe-map-3d canvas').first().screenshot();
      expect(screenshot.length, 'Rendered globe').toBeGreaterThan(50_000);
    });
  });

  test('#4 3D works with split view, views are synchronized', async ({ page }) => {
    await test.step('Display the 2D and 3D maps side by side', async () => {
      await show2dAnd3d(page);
      await waitForGlobe(page);
      await expect(page.locator('girafe-map-2d #ol-map')).toBeVisible();
      await expect(page.locator('girafe-map-3d canvas').first()).toBeVisible();
    });

    await test.step('Move the 2D map: the 3D view follows', async () => {
      const before = await cameraPosition(page);
      const { center } = await getView(page);
      // 2 km to the east
      await centerMap(page, [center[0] + 2000, center[1]]);
      await expect.poll(async () => (await cameraPosition(page)).longitude - before.longitude).toBeGreaterThan(0.0003);
      const after = await cameraPosition(page);
      // 2 km at the latitude of Neuchâtel: about 0.00046 rad
      expect(after.longitude - before.longitude).toBeLessThan(0.0006);
      expect(Math.abs(after.latitude - before.latitude)).toBeLessThan(0.0001);
    });

    await test.step('Move the 3D view: the 2D map follows', async () => {
      const before = (await getView(page)).center;
      await page.evaluate(() => {
        const camera = (document.querySelector('girafe-map-3d') as any).globe.scene.camera;
        camera.moveDown(1500);
      });
      await expect.poll(async () => before[1] - (await getView(page)).center[1]).toBeGreaterThan(1000);
    });
  });

  test('#5 WMS on Cesium', async ({ page }) => {
    await show2dAnd3d(page);
    await waitForGlobe(page);

    await test.step('Activate a WMS layer: it is displayed on the globe', async () => {
      expect(await cesiumWmsLayers(page)).toEqual([]);
      const wmsRequests: string[] = [];
      page.on('request', (request) => {
        if (/mapserv_proxy/.test(request.url()) && /GetMap/i.test(request.url())) {
          wmsRequests.push(request.url());
        }
      });
      await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
      await treeItem(page, DEMO.layer).click();
      await expect.poll(() => cesiumWmsLayers(page)).toEqual([expect.stringContaining('demo01_edit_point')]);
      // GetMap requests of the 3D map (in EPSG:4326 or EPSG:3857, the 2D map is in EPSG:2056)
      await expect.poll(() => wmsRequests.filter((url) => /(CRS|SRS)=EPSG(%3A|:)(4326|3857)/i.test(url)).length).toBeGreaterThan(0);
    });

    await test.step('Deactivate the layer: it is removed from the globe', async () => {
      await treeItem(page, DEMO.layer).click();
      await expect.poll(() => cesiumWmsLayers(page)).toEqual([]);
    });
  });

  test('#7 3D measure and drawing', async ({ page }) => {
    const featureCount = () =>
      page.evaluate(() => (document as any).geogirafe.state.extendedState.drawing?.features?.length ?? 0);

    await show2dAnd3d(page);
    await waitForGlobe(page);
    await openPanel(page, 'drawing-panel');
    const tools = ['Point', 'Line', 'Polygon', 'Square', 'Rectangle', 'Circle', 'Freehand line', 'Freehand polygon'];

    await test.step('The 3D shapes are visible in the drawing tool list', async () => {
      for (const tool of tools) {
        await expect(page.locator(`girafe-drawing button[tip="${tool}"]`), tool).toBeVisible();
      }
    });

    await test.step('Point', async () => {
      await page.locator('girafe-drawing button[tip="Point"]').click();
      await clickOn3d(page, -150, -100);
      await expect.poll(featureCount).toBe(1);
    });

    await test.step('Polyline: the length is visible in the 3D view', async () => {
      await page.locator('girafe-drawing button[tip="Line"]').click();
      await clickOn3d(page, -100, 50);
      await clickOn3d(page, 0, 50);
      await clickOn3d(page, 100, 100);
      await clickOn3d(page, 100, 100, 2);
      await expect.poll(featureCount).toBe(2);
      await expect.poll(() => cesiumDrawingLabels(page)).toContainEqual(expect.stringMatching(/\d[\d.,']*\s?k?m$/m));
    });

    await test.step('Polygon: the area is visible in the 3D view', async () => {
      await page.locator('girafe-drawing button[tip="Polygon"]').click();
      await clickOn3d(page, -100, 150);
      await clickOn3d(page, 0, 150);
      await clickOn3d(page, 0, 220);
      await clickOn3d(page, 0, 220, 2);
      await expect.poll(featureCount).toBe(3);
      await expect.poll(() => cesiumDrawingLabels(page)).toContainEqual(expect.stringMatching(/\d[\d.,']*\s?k?m²$/m));
    });

    await test.step('Rectangle', async () => {
      await page.locator('girafe-drawing button[tip="Rectangle"]').click();
      await clickOn3d(page, 100, -150);
      await clickOn3d(page, 180, -80);
      await expect.poll(featureCount).toBe(4);
    });

    await test.step('Circle', async () => {
      await page.locator('girafe-drawing button[tip="Circle"]').click();
      await clickOn3d(page, 150, 200);
      await clickOn3d(page, 190, 200);
      await expect.poll(featureCount).toBe(5);
    });
  });
});
