import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { DEMO, centerMap, clickOnMap, openPanel, patchConfig, treeItem, waitForMapRendered } from './support/helpers';
import {
  GEOADMIN_WMS,
  dropFileOnViewport,
  geojsonFile,
  gpxFile,
  kmlFile,
  partlyOutOfBoundsGeojsonFile
} from './support/external-data';

/** A queryable layer of the federal WMS that covers Neuchâtel */
const MUNICIPALITY_LAYER = 'Information about Municipality - CS';

/** The local file layers of the layer tree */
async function localLayers(page: Page) {
  return page.evaluate(() => {
    const result: { name: string; active: string; features: number; hasError: boolean; errorMessage?: string }[] = [];
    const walk = (layers: any[]) => {
      for (const layer of layers ?? []) {
        if (layer._features) {
          result.push({
            name: layer.name,
            active: layer.activeState,
            features: layer._features.length,
            hasError: !!layer.hasError,
            errorMessage: layer.errorMessage
          });
        }
        walk(layer.children);
      }
    };
    walk((document as any).geogirafe.state.layers.layersList);
    return result;
  });
}

/** The OpenLayers style of the first feature of a local file layer */
async function localFileStroke(page: Page, fileName: string) {
  return page.evaluate((name) => {
    const map = (document as any).geogirafe.context.mapManager.getMap();
    // The features read from the KML keep their style
    for (const layer of map.getAllLayers()) {
      for (const feature of layer.getSource?.()?.getFeatures?.() ?? []) {
        if (feature.get('name') === 'pw kml line') {
          const styleFunction = feature.getStyleFunction?.() ?? layer.getStyleFunction?.();
          const style = styleFunction?.(feature, 1);
          const s = Array.isArray(style) ? style[0] : style;
          return { color: s?.getStroke?.()?.getColor?.(), width: s?.getStroke?.()?.getWidth?.() };
        }
      }
    }
    return null;
  }, fileName);
}

async function scanGeoAdminWms(page: Page) {
  await openPanel(page, 'external-entry');
  await page.locator('girafe-ext-layer #url').fill(GEOADMIN_WMS);
  await page.locator('girafe-ext-layer button.scan-button').click();
  await expect(page.locator('girafe-ext-layer li.result').first()).toBeVisible({ timeout: 30_000 });
}

async function addGeoAdminLayer(page: Page, title: string) {
  await page.locator('girafe-ext-layer #layer-search-field').fill(title);
  await page.locator('girafe-ext-layer li.result', { hasText: title }).first().locator('button').first().click();
  await page.locator('girafe-ext-layer #add').click();
  await expect(treeItem(page, title)).toBeVisible();
}

test.describe('External data', () => {
  test.describe('#62 Import an online resource', () => {
    test.beforeEach(async ({ context }) => {
      test.info().annotations.push({ type: 'configuration', description: 'externalLayers.predefinedSources: geo.admin.ch WMS' });
      await patchConfig(context, (config) => {
        config.externalLayers = { predefinedSources: [{ label: 'Swiss federal WMS', url: GEOADMIN_WMS, type: 'WMS' }] };
      });
    });

    test('#62 Import an online resource', async ({ page }) => {
      await test.step('1. Select "Online" resource', async () => {
        await openPanel(page, 'external-entry');
        await page.locator('girafe-ext-layer button[i18n="wms_wmts"]').click();
      });

      await test.step('2. Predefined resources are listed by name, not url', async () => {
        await expect(page.locator('girafe-ext-layer a', { hasText: 'Swiss federal WMS' })).toBeVisible();
      });

      await test.step('3-4. Select a name and connect: a list of available layers is displayed', async () => {
        await page.locator('girafe-ext-layer a', { hasText: 'Swiss federal WMS' }).click();
        await expect(page.locator('girafe-ext-layer li.result').first()).toBeVisible({ timeout: 30_000 });
        expect(await page.locator('girafe-ext-layer li.result').count()).toBeGreaterThan(10);
      });

      await test.step('6. Add a layer: it is loaded and active in the layertree, the image is drawn', async () => {
        const getMaps: number[] = [];
        page.on('response', (r) => {
          if (r.url().startsWith('https://wms.geo.admin.ch/') && /REQUEST=GetMap/i.test(r.url())) getMaps.push(r.status());
        });
        await addGeoAdminLayer(page, MUNICIPALITY_LAYER);
        const active = await page.evaluate((title) => {
          let state = '';
          const walk = (layers: any[]) => {
            for (const l of layers ?? []) {
              if (l.name === title) state = l.activeState;
              walk(l.children);
            }
          };
          walk((document as any).geogirafe.state.layers.layersList);
          return state;
        }, MUNICIPALITY_LAYER);
        expect(active).toBe('on');
        await expect.poll(() => getMaps.length).toBeGreaterThan(0);
        expect(getMaps.every((s) => s === 200)).toBe(true);
      });
    });
  });

  test('#63 Import a local resource (drag and drop)', async ({ page }) => {
    await dropFileOnViewport(page, 'pw.geojson', 'application/geo+json', geojsonFile());
    await expect(treeItem(page, 'pw.geojson')).toBeVisible();
    expect(await localLayers(page)).toContainEqual(expect.objectContaining({ name: 'pw.geojson', active: 'on', features: 3 }));
  });

  test('#64 Styles of local files are visible', async ({ page }) => {
    await dropFileOnViewport(page, 'pw.kml', 'application/vnd.google-earth.kml+xml', kmlFile());
    await expect(treeItem(page, 'pw.kml')).toBeVisible();
    const stroke = await localFileStroke(page, 'pw.kml');
    expect(stroke, 'style of the KML').not.toBeNull();
    // KML color ff0000ff is aabbggrr: opaque red
    expect(JSON.stringify(stroke!.color)).toMatch(/255,\s*0,\s*0|#ff0000/i);
    expect(stroke!.width).toBe(4);
  });

  test('#65 Errors of local files are visible (out of bounds)', async ({ page }) => {
    await dropFileOnViewport(page, 'pw-out.geojson', 'application/geo+json', partlyOutOfBoundsGeojsonFile());
    await expect(treeItem(page, 'pw-out.geojson')).toBeVisible();
    const layer = (await localLayers(page)).find((l) => l.name === 'pw-out.geojson')!;
    expect(layer).toMatchObject({ hasError: true, features: 1 });
    expect(layer.errorMessage).toContain('1');
    await expect(page.locator('girafe-tree-view img[alt="Error on layer"]:visible').first()).toBeVisible();
  });

  test('#66 Drag a GPX file and a KML file on the map', async ({ page }) => {
    await test.step('1. GPX: the content appears on the map', async () => {
      await dropFileOnViewport(page, 'pw.gpx', 'application/gpx+xml', gpxFile());
      await expect(treeItem(page, 'pw.gpx')).toBeVisible();
      expect(await localLayers(page)).toContainEqual(expect.objectContaining({ name: 'pw.gpx', active: 'on', features: 2 }));
    });

    await test.step('2. KML: the content appears on the map', async () => {
      await dropFileOnViewport(page, 'pw.kml', 'application/vnd.google-earth.kml+xml', kmlFile());
      await expect(treeItem(page, 'pw.kml')).toBeVisible();
      expect(await localLayers(page)).toContainEqual(expect.objectContaining({ name: 'pw.kml', active: 'on', features: 1 }));
    });
  });

  test('#67 Drag a GeoJSON file on the map', async ({ page }) => {
    await centerMap(page, DEMO.seedPoint, 2);
    const before = await page.locator('girafe-map-2d').first().screenshot();
    await dropFileOnViewport(page, 'pw.geojson', 'application/geo+json', geojsonFile());
    await expect(treeItem(page, 'pw.geojson')).toBeVisible();
    await waitForMapRendered(page);
    const after = await page.locator('girafe-map-2d').first().screenshot();
    expect(Buffer.compare(before, after) !== 0, 'the features are drawn on the map').toBe(true);
  });

  test('#68 Drag an unsupported file format on the map', async ({ page }) => {
    await dropFileOnViewport(page, 'pw.txt', 'text/plain', 'not a geodata file');
    await expect(page.getByText('Unsupported file format')).toBeVisible();
    await expect(page.getByText('File "pw.txt" is not supported')).toBeVisible();
  });

  test('#69 External data is shareable', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    let shortUrl = '';

    await test.step('Add an external layer from swisstopo and share the map', async () => {
      await scanGeoAdminWms(page);
      await addGeoAdminLayer(page, MUNICIPALITY_LAYER);
      await openPanel(page, 'share-panel');
      await page.locator('girafe-share #btn-copy-short').click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/s\/\w+/);
      shortUrl = await page.evaluate(() => navigator.clipboard.readText());
    });

    await test.step('Open the link: the external layer is at the top of the layertree', async () => {
      const other = await context.newPage();
      await other.goto(shortUrl);
      await other.locator('div#splash-screen').waitFor({ state: 'detached' });
      await expect(treeItem(other, MUNICIPALITY_LAYER)).toBeVisible();
      const firstLayer = await other.locator('girafe-tree-view span[i18n]').evaluateAll((els, title) => {
        const labels = els.map((e) => e.getAttribute('i18n'));
        return labels.indexOf(title) < labels.indexOf('demo') || !labels.includes('demo');
      }, MUNICIPALITY_LAYER);
      expect(firstLayer, 'external layer above the demo theme').toBe(true);
    });
  });

  test('#70 Legend of an imported WMS layer', async ({ page }) => {
    await test.step('1-4. Import a layer of a WMS service', async () => {
      await scanGeoAdminWms(page);
      await addGeoAdminLayer(page, MUNICIPALITY_LAYER);
    });

    await test.step('5. Display the legend of the layer: the legend is displayed correctly', async () => {
      await treeItem(page, MUNICIPALITY_LAYER).hover();
      await page.locator('girafe-tree-view button[tip="Toggle legend"]:visible').first().click();
      const legend = page.locator('girafe-tree-view img[src*="GetLegendGraphic"]').first();
      await expect(legend).toBeVisible();
      await expect.poll(() => legend.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    });
  });

  test('#71 Query a feature of an imported WMS layer', async ({ page }) => {
    await test.step('1-3. Import a queryable layer of the federal WMS', async () => {
      await scanGeoAdminWms(page);
      await addGeoAdminLayer(page, MUNICIPALITY_LAYER);
      await openPanel(page, 'external-entry');
    });

    await test.step('4. Click on a feature: the popup with the data of the feature opens', async () => {
      await centerMap(page, DEMO.seedPoint, 5);
      const getFeatureInfo = page.waitForRequest((r) => /wms\.geo\.admin\.ch.*REQUEST=GetFeatureInfo/i.test(r.url()), {
        timeout: 10_000
      });
      await clickOnMap(page, DEMO.seedPoint);
      await getFeatureInfo;
      await expect(page.locator('girafe-selection-window')).toBeVisible();
    });
  });
});
