import { Page } from '@playwright/test';
import { test, expect, openApp } from './support/fixtures';
import {
  DEMO,
  centerMap,
  clickOnMap,
  dropFileOnMap,
  expectImagesToDiffer,
  mapScreenshot,
  openPanel,
  patchConfig,
  patchThemes,
  treeItem
} from './support/helpers';
import {
  addExternalLayer,
  dropGeojson,
  dropKml,
  GEOADMIN_WMS,
  gpxFile,
  importMunicipalityLayer,
  MUNICIPALITY_LAYER,
  partlyOutOfBoundsGeojsonFile
} from './support/external-data';
import { activateLayer, displayedThemes, expandGroup, layerState } from './support/layertree';
import { generateShortLink } from './support/permalink';

/** Imported files in the layertree */
async function localLayers(page: Page) {
  return page.evaluate(() => {
    const flat = (l: any): any[] => [l, ...(l.children ?? []).flatMap(flat)];
    return (document as any).geogirafe.state.layers.layersList
      .flatMap(flat)
      .filter((layer: any) => layer._features)
      .map((layer: any) => ({
        name: layer.name,
        active: layer.activeState,
        features: layer._features.length,
        hasError: !!layer.hasError,
        errorMessage: layer.errorMessage
      }));
  });
}

async function kmlStroke(page: Page) {
  return page.evaluate(() => {
    const map = (document as any).geogirafe.context.mapManager.getMap();
    // KML features keep their own style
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
  });
}

test.describe('External data', () => {
  test('#62 Import an online resource', async ({ context }) => {
    await patchConfig(context, {
      externalLayers: { predefinedSources: [{ label: 'Swiss federal WMS', url: GEOADMIN_WMS, type: 'WMS' }] }
    });
    const page = await openApp(context);
    const predefined = page.locator('girafe-ext-layer a', { hasText: 'Swiss federal WMS' });
    const results = page.locator('girafe-ext-layer li.result');

    await test.step('1-2. Select "Online" resource: predefined resources are listed by name, not url', async () => {
      await openPanel(page, 'external-entry');
      await page.locator('girafe-ext-layer button[i18n="wms_wmts"]').click();
      await expect(predefined).toBeVisible();
    });

    await test.step('3-4. Select a name and connect: a list of available layers is displayed', async () => {
      await predefined.click();
      await expect(results.first()).toBeVisible({ timeout: 30_000 });
      expect(await results.count()).toBeGreaterThan(10);
    });

    await test.step('6. Add a layer: it is loaded and active in the layertree, the image is drawn', async () => {
      const getMap = page.waitForResponse((r) => /^https:\/\/wms\.geo\.admin\.ch\/.*REQUEST=GetMap/i.test(r.url()));
      await addExternalLayer(page, MUNICIPALITY_LAYER);
      expect(await layerState(page, MUNICIPALITY_LAYER, 'activeState')).toBe('on');
      expect((await getMap).status()).toBe(200);
    });
  });

  test('#63 Import a local resource (drag and drop)', async ({ page }) => {
    await dropGeojson(page);
    expect(await localLayers(page)).toContainEqual(expect.objectContaining({ name: 'pw.geojson', active: 'on', features: 3 }));
  });

  test('#64 Styles of local files are visible', async ({ page }) => {
    await dropKml(page);
    const stroke = await kmlStroke(page);
    expect(stroke, 'style of the KML').not.toBeNull();
    // KML color ff0000ff is aabbggrr: opaque red
    expect(JSON.stringify(stroke!.color)).toMatch(/255,\s*0,\s*0|#ff0000/i);
    expect(stroke!.width).toBe(4);
  });

  test('#65 Errors of local files are visible (out of bounds)', async ({ page }) => {
    await dropFileOnMap(page, 'pw-out.geojson', 'application/geo+json', partlyOutOfBoundsGeojsonFile());
    await expect(treeItem(page, 'pw-out.geojson')).toBeVisible();
    const layer = (await localLayers(page)).find((l: any) => l.name === 'pw-out.geojson');
    expect(layer).toMatchObject({ hasError: true, features: 1 });
    expect(layer.errorMessage).toContain('1');
    await expect(page.locator('girafe-tree-view img[alt="Error on layer"]:visible').first()).toBeVisible();
  });

  test('#66 Drag a GPX file and a KML file on the map', async ({ page }) => {
    await test.step('1. GPX: the content appears on the map', async () => {
      await dropFileOnMap(page, 'pw.gpx', 'application/gpx+xml', gpxFile());
      await expect(treeItem(page, 'pw.gpx')).toBeVisible();
      expect(await localLayers(page)).toContainEqual(expect.objectContaining({ name: 'pw.gpx', active: 'on', features: 2 }));
    });

    await test.step('2. KML: the content appears on the map', async () => {
      await dropKml(page);
      expect(await localLayers(page)).toContainEqual(expect.objectContaining({ name: 'pw.kml', active: 'on', features: 1 }));
    });
  });

  test('#67 Drag a GeoJSON file on the map', async ({ page }) => {
    await centerMap(page, DEMO.seedPoint, 2);
    const before = await mapScreenshot(page);
    await dropGeojson(page);
    expectImagesToDiffer(before, await mapScreenshot(page), 'The features are drawn on the map');
  });

  test('#68 Drag an unsupported file format on the map', async ({ page }) => {
    await dropFileOnMap(page, 'pw.txt', 'text/plain', 'not a geodata file');
    await expect(page.getByText('Unsupported file format')).toBeVisible();
    await expect(page.getByText('File "pw.txt" is not supported')).toBeVisible();
  });

  test('#69 External data is shareable', async ({ page, context }) => {
    await importMunicipalityLayer(page);
    const shortUrl = await generateShortLink(page);

    await test.step('Open the link: the external layer is at the top of the layertree', async () => {
      const other = await openApp(context, { path: shortUrl });
      await expect(treeItem(other, MUNICIPALITY_LAYER)).toBeVisible();
      expect((await displayedThemes(other)).at(-1), 'external layer above the demo theme').toBe(DEMO.theme);
    });
  });

  test('#70 Legend of an imported WMS layer', async ({ page }) => {
    await test.step('1-4. Import a layer of a WMS service', async () => {
      await importMunicipalityLayer(page);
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
      await importMunicipalityLayer(page);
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

  test('#215 Query an ArcGIS WMS layer', async ({ context }) => {
    // Simulated server, on a host allowed by the CSP. In the themes: imported layers can't be queried, see #71
    const url = 'https://arcgis.geo.admin.ch/arcgis/services/demo/MapServer/WMSServer';
    await patchThemes(context, ({ ogcServers }) => {
      Object.assign(ogcServers.MapServer, { url, type: 'arcgis', wfsSupport: false });
    });
    const infoFormats: (string | null)[] = [];
    await context.route(`${url}*`, async (route) => {
      const params = new URL(route.request().url().toUpperCase()).searchParams;
      const headers = { 'access-control-allow-origin': '*' };
      if (params.get('REQUEST') !== 'GETFEATUREINFO') {
        return route.fulfill({ headers, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>' });
      }
      infoFormats.push(params.get('INFO_FORMAT'));
      const geometry = { type: 'Point', coordinates: DEMO.seedPoint };
      const features = [{ type: 'Feature', id: 1, properties: { name: 'pw arcgis' }, geometry }];
      await route.fulfill({ headers, contentType: 'application/geo+json', json: { type: 'FeatureCollection', features } });
    });
    const page = await openApp(context);
    await expandGroup(page, DEMO.mixedGroup);
    await activateLayer(page, DEMO.mapserverLayer);
    await centerMap(page, DEMO.seedPoint, 2);
    await clickOnMap(page, DEMO.seedPoint);
    // The only format of ArcGIS with geometries
    await expect.poll(() => infoFormats).toEqual(['APPLICATION/GEO+JSON']);
    await expect(page.locator('girafe-selection-window').getByText('pw arcgis')).toBeVisible();
  });
});
