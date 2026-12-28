import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, DEMO, getView, openPanel, treeItem } from './support/helpers';
import { boundingBox } from './support/ui';
import { activateLayer, expandGroup } from './support/layertree';
import { selectedFeatures } from './support/query';

// Cesium needs time to load
test.setTimeout(120_000);

/** Town with buildings in the 3D tiles, covered by the polygon DEMO.parentName */
const LE_LOCLE: [number, number] = [2547300, 1211900];

async function show2dAnd3d(page: Page) {
  await openPanel(page, 'layout-panel');
  await page.locator('girafe-layout button[tip="2x1"]').click();
  await page.locator('girafe-layout select.cell-select').nth(1).selectOption('map-3d');
  await openPanel(page, 'layout-panel');
}

async function waitForGlobe(page: Page) {
  await page.waitForFunction(() => (document as any).geogirafe.state.globe.loaded, undefined, { timeout: 90_000 });
  await page.waitForFunction(() => (document.querySelector('girafe-map-3d') as any).map3d?.getCesiumScene().globe.tilesLoaded, undefined, {
    timeout: 90_000
  });
}

/** Zooms in once the terrain is loaded, else GeoGirafe puts the camera under the ground and the zoom ends at 1:50 */
async function show3dTiles(page: Page) {
  await centerMap(page, LE_LOCLE, 5);
  await show2dAnd3d(page);
  await page.waitForFunction(
    () => {
      const scene = (document.querySelector('girafe-map-3d') as any).map3d?.getCesiumScene();
      return scene?.globe.getHeight(scene.camera.positionCartographic) > 0;
    },
    undefined,
    { timeout: 60_000 }
  );
  await page.evaluate(() => (document as any).geogirafe.context.mapManager.getMap().getView().setResolution(1));
  await expect
    .poll(async () => (await samplePixels(page)).filter((pixel) => pixel.building).length, { timeout: 60_000 })
    .toBeGreaterThan(20);
  await waitForGlobe(page);
}

type Pixel = { rgb: number[]; building: boolean };

/** Grid of pixels of the 3D view, and whether they are on a building of the 3D tiles */
async function samplePixels(page: Page): Promise<Pixel[]> {
  return page.evaluate(async () => {
    const scene = (document.querySelector('girafe-map-3d') as any).map3d.getCesiumScene();
    const { clientWidth: width, clientHeight: height } = scene.canvas;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    // The WebGL buffer is only readable right after the rendering
    await new Promise<void>((resolve) => {
      const remove = scene.postRender.addEventListener(() => {
        remove();
        context.drawImage(scene.canvas, 0, 0, width, height);
        resolve();
      });
    });
    const pixels: { rgb: number[]; building: boolean }[] = [];
    for (let i = 1; i < 10; i++) {
      for (let j = 1; j < 18; j++) {
        const x = Math.round((width * i) / 10);
        const y = Math.round((height * j) / 18);
        pixels.push({
          rgb: [...context.getImageData(x, y, 1, 1).data].slice(0, 3),
          building: !!scene.pick({ x, y })?.getProperty?.('OBJEKTART')
        });
      }
    }
    return pixels;
  });
}

async function showTilesets(page: Page, show: boolean) {
  await page.evaluate((visible) => {
    const primitives = (document.querySelector('girafe-map-3d') as any).map3d.getCesiumScene().primitives;
    for (let i = 0; i < primitives.length; i++) {
      if (primitives.get(i).statistics) {
        primitives.get(i).show = visible;
      }
    }
  }, show);
}

type CameraPosition = { longitude: number; latitude: number; height: number };

async function cameraPosition(page: Page): Promise<CameraPosition> {
  return page.evaluate(() => {
    const position = (document.querySelector('girafe-map-3d') as any).map3d.getCesiumScene().camera.positionCartographic;
    return { longitude: position.longitude, latitude: position.latitude, height: position.height };
  });
}

async function cesiumWmsLayers(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const layers = (document.querySelector('girafe-map-3d') as any).map3d.getCesiumScene().imageryLayers;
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

/** Entities while drawing, label primitives once drawn */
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
    walk(map3d.map3d.getCesiumScene().primitives, 0);
    return texts;
  });
}

/** dx, dy: pixels from the center */
async function clickOn3d(page: Page, dx: number, dy: number, clickCount = 1) {
  const box = await boundingBox(page.locator('girafe-map-3d'));
  await page.mouse.click(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { clickCount });
}

test.describe('3D', () => {
  test('#2 Open 3D panel', async ({ page }) => {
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
        () => (document.querySelector('girafe-map-3d') as any).map3d.getCesiumScene().imageryLayers.length
      );
      expect(imageryLayers, 'Imagery (texture) layers').toBeGreaterThan(0);
      // The rendered globe is not uniform
      const screenshot = await page.locator('girafe-map-3d canvas').first().screenshot();
      expect(screenshot.length, 'Rendered globe').toBeGreaterThan(50_000);
    });
  });

  test('#3 Shadowing is working with 3D tiles', async ({ page }) => {
    await show3dTiles(page);
    // Before the reference: it resizes the 3D view
    await openPanel(page, 'layout-panel');
    const luminosity = ({ rgb }: Pixel) => (rgb[0] + rgb[1] + rgb[2]) / 3;
    let reference = await samplePixels(page);
    /** Ground pixels in the shadow */
    const shadedGround = async () =>
      (await samplePixels(page)).filter(
        (pixel, i) => !reference[i].building && luminosity(pixel) < luminosity(reference[i]) * 0.6
      ).length;
    const toggleShadows = () => page.locator('girafe-layout label[for="shadowsCheckbox"]').click();
    const setDate = (date: string) => page.locator('girafe-layout #shadowsDate').fill(date);

    await test.step('Enable the shadows, in the morning: the buildings cast long shadows on the ground', async () => {
      await expect(async () => {
        reference = await samplePixels(page);
        await page.waitForTimeout(1_000);
        expect(await samplePixels(page), 'Stable image').toEqual(reference);
      }).toPass({ timeout: 30_000 });
      await toggleShadows();
      await setDate('2026-06-21T08:00');
      await expect.poll(shadedGround, { timeout: 30_000 }).toBeGreaterThan(10);
    });

    await test.step('The shadows come from the 3D tiles', async () => {
      await showTilesets(page, false);
      await expect.poll(shadedGround, { timeout: 30_000 }).toBe(0);
      await showTilesets(page, true);
      await expect.poll(shadedGround, { timeout: 30_000 }).toBeGreaterThan(10);
    });

    await test.step('Change the time to midday: the shadows are shorter', async () => {
      const morning = await shadedGround();
      await setDate('2026-06-21T13:30');
      await expect.poll(shadedGround, { timeout: 30_000 }).toBeLessThan(morning / 2);
    });

    await test.step('Disable the shadows', async () => {
      await toggleShadows();
      await expect.poll(shadedGround, { timeout: 30_000 }).toBe(0);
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
      await centerMap(page, [center[0] + 2000, center[1]]);
      await expect.poll(async () => (await cameraPosition(page)).longitude - before.longitude).toBeGreaterThan(0.0003);
      const after = await cameraPosition(page);
      // 2 km at Neuchâtel's latitude: ~0.00046 rad
      expect(after.longitude - before.longitude).toBeLessThan(0.0006);
      expect(Math.abs(after.latitude - before.latitude)).toBeLessThan(0.0001);
    });

    await test.step('Move the 3D view: the 2D map follows', async () => {
      const before = (await getView(page)).center;
      await page.evaluate(() => {
        const camera = (document.querySelector('girafe-map-3d') as any).map3d.getCesiumScene().camera;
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
      await expandGroup(page, DEMO.group);
      await treeItem(page, DEMO.layer).click();
      await expect.poll(() => cesiumWmsLayers(page)).toEqual([expect.stringContaining('demo01_edit_point')]);
      // Only the 3D map requests EPSG:4326 or 3857
      await expect.poll(() => wmsRequests.filter((url) => /(CRS|SRS)=EPSG(%3A|:)(4326|3857)/i.test(url)).length).toBeGreaterThan(0);
    });

    await test.step('Deactivate the layer: it is removed from the globe', async () => {
      await treeItem(page, DEMO.layer).click();
      await expect.poll(() => cesiumWmsLayers(page)).toEqual([]);
    });
  });

  test('#6 WFS query are seen on top of 3D tiles', async ({ page }) => {
    await expandGroup(page, DEMO.group);
    await activateLayer(page, DEMO.parentLayer);
    await show3dTiles(page);
    const before = await samplePixels(page);

    await test.step('Click on the 3D map: the polygon under the buildings is selected', async () => {
      await clickOn3d(page, 0, 0);
      await expect
        .poll(async () => (await selectedFeatures(page)).map((feature) => feature.properties.parent_name), { timeout: 45_000 })
        .toEqual([DEMO.parentName]);
    });

    await test.step('The selection is drawn on the buildings', async () => {
      // The roofs and walls have little green, the color of the highlighted feature
      await expect
        .poll(
          async () => {
            const after = await samplePixels(page);
            const buildings = before.map((pixel, i) => ({ pixel, i })).filter(({ pixel }) => pixel.building);
            return buildings.filter(({ pixel, i }) => after[i].rgb[1] > pixel.rgb[1] + 20).length / buildings.length;
          },
          { timeout: 30_000 }
        )
        .toBeGreaterThan(0.8);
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
      await clickOn3d(page, 140, -80);
      await expect.poll(featureCount).toBe(4);
    });

    await test.step('Circle', async () => {
      await page.locator('girafe-drawing button[tip="Circle"]').click();
      await clickOn3d(page, 100, 200);
      await clickOn3d(page, 140, 200);
      await expect.poll(featureCount).toBe(5);
    });
  });
});
