import { test, expect, openApp } from './support/fixtures';
import {
  centerMap,
  clickOnMap,
  DEMO,
  mapCoordinateToPagePixel,
  openPanel,
  patchConfig,
  patchThemes,
  patchTreeItem
} from './support/helpers';
import { point } from './support/editing';
import { activateDemoLayers, activateLayer, chooseTheme, deactivateLayer, expandGroup } from './support/layertree';
import { drawSelectionRectangle, queryAt, SEED_LAYERS, selectedFeatures, selectionWindow } from './support/query';

const [SX, SY] = DEMO.seedPoint;

test.describe('Query', () => {
  test('#151 Selection tool', async ({ page }) => {
    await activateDemoLayers(page, SEED_LAYERS);
    await centerMap(page, DEMO.seedPoint, 2);

    await test.step('1. Open the selection tool -> the selection modes replace, add and remove are available', async () => {
      await openPanel(page, 'selection-tool-panel');
      await expect(page.locator('girafe-selection-tool #selection-mode option')).toHaveText(['Replace', 'Add', 'Remove']);
    });

    await test.step('Replace the current selection', async () => {
      await page.locator('girafe-selection-tool #selection-mode').selectOption('0');
      await drawSelectionRectangle(page, [SX - 20, SY - 20], [SX + 20, SY + 20]);
      await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 20_000 }).toBe(2);
    });

    await test.step('Unselect from the current selection', async () => {
      await page.locator('girafe-selection-tool #selection-mode').selectOption('2');
      await drawSelectionRectangle(page, [SX - 20, SY - 20], [SX + 20, SY + 20]);
      await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 20_000 }).toBe(0);
    });

    await test.step('Add to the existing selection', async () => {
      await page.locator('girafe-selection-tool #selection-mode').selectOption('1');
      await drawSelectionRectangle(page, [SX - 20, SY - 20], [SX + 20, SY + 20]);
      await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 20_000 }).toBe(2);
    });
  });

  test('#207 Links in query results', async ({ page, context, testFeatures }) => {
    const { at, details } = testFeatures;
    const links = [
      '<a href="https://example.com/" target="_blank">blank link</a>',
      `<a href="javascript:gOpenWindow('Info window', 'https://example.com/')">js link</a>`,
      `<a href="javascript:gOpenWindow('Info window', 'https://example.com/');">js link semicolon</a>`
    ];
    for (const [i, link] of links.entries()) {
      await testFeatures.create(DEMO.layer, point(at(i * 100, 0)), { details: `${details} ${link}` });
    }
    await context.route('https://example.com/**', (route) => route.fulfill({ body: '<html>example</html>', contentType: 'text/html' }));
    await activateDemoLayers(page);

    await test.step('1. A link with target="_blank" opens in a new tab', async () => {
      await queryAt(page, at(0, 0), 1, 1);
      const [popup] = await Promise.all([
        context.waitForEvent('page'),
        selectionWindow(page).locator('a', { hasText: 'blank link' }).click()
      ]);
      expect(popup.url()).toContain('example.com');
      // The map doesn't render in a background tab
      await page.bringToFront();
    });

    for (const [i, text] of [
      [1, 'js link'],
      [2, 'js link semicolon']
    ] as const) {
      await test.step(`2. A link href="javascript:gOpenWindow(...)" (${text}) opens a GeoGirafe info window`, async () => {
        await queryAt(page, at(i * 100, 0), 1, 1);
        await selectionWindow(page).getByText(text, { exact: true }).click();
        await expect(page.locator('girafe-info-window').getByText('Info window')).toBeVisible();
        await page.locator('girafe-info-window button[tip="Clear results and close Panel"]').click();
      });
    }
  });

  test('#152 WFS query with a lot of layers', async ({ context }) => {
    await patchConfig(context, { themes: { selectionMode: 'add' } });
    const page = await openApp(context);
    const groups: { theme?: string; group: string; layers: string[] }[] = [
      { group: DEMO.group, layers: DEMO.layers },
      { group: DEMO.mixedGroup, layers: [DEMO.mapserverLayer] },
      { theme: DEMO.secondProject.theme, group: DEMO.secondProject.group, layers: [DEMO.secondProject.layer] },
      // The ones without default date
      { theme: DEMO.time.theme, group: DEMO.time.group, layers: ['demo_time_year', 'demo_time_day', 'demo_time_day_picker'] }
    ];

    await test.step('Activate 11 queryable layers of 3 OGC servers', async () => {
      for (const { theme, group, layers } of groups) {
        if (theme) {
          await chooseTheme(page, theme);
        }
        await expandGroup(page, group);
        for (const layer of layers) {
          await activateLayer(page, layer);
        }
      }
    });

    await test.step('Click on the map: all the layers are queried, the features of all the servers are found', async () => {
      const queries: string[] = [];
      page.on('request', (request) => {
        if (request.postData()?.includes('GetFeature')) {
          queries.push(request.postData()!);
        }
      });
      await centerMap(page, DEMO.seedPoint, 2);
      await clickOnMap(page, DEMO.seedPoint);
      const ids = async () => (await selectedFeatures(page)).map(({ id }) => id.split('.')[0]);
      await expect
        .poll(ids)
        .toEqual(expect.arrayContaining([DEMO.layer, DEMO.parentLayer, DEMO.secondProject.layer, 'demo_parent']));
      const serverLayers = groups.flatMap(({ layers }) => layers.map((l) => (l === DEMO.mapserverLayer ? 'demo_parent' : l)));
      expect(serverLayers.filter((layer) => !queries.join().includes(layer)), 'Layers not queried').toEqual([]);
      await expect(selectionWindow(page)).toBeVisible();
    });
  });

  test('#154 Tolerance of the click', async ({ page, testFeatures }) => {
    const { center } = testFeatures;
    await testFeatures.create(DEMO.layer, point(center));
    await activateDemoLayers(page);
    await centerMap(page, center, 1);
    const { x, y } = await mapCoordinateToPagePixel(page, center);

    await test.step('Click at 8 pixels of a point: it is found', async () => {
      await page.mouse.click(x + 8, y);
      await expect.poll(async () => (await selectedFeatures(page)).length).toBe(1);
    });

    await test.step('Click at 25 pixels: nothing is found', async () => {
      const response = page.waitForResponse((r) => !!r.request().postData()?.includes('GetFeature'));
      await page.mouse.click(x + 25, y);
      await (await response).finished();
      await expect.poll(async () => (await selectedFeatures(page)).length).toBe(0);
    });
  });

  test('#159 Message when the maximal number of results is reached', async ({ context, testFeatures }) => {
    await patchConfig(context, { selection: { maxFeature: 2 } });
    for (const dx of [0, 1, 2]) {
      await testFeatures.create(DEMO.layer, point(testFeatures.at(dx, 0)));
    }
    const page = await openApp(context);
    await activateDemoLayers(page);
    await queryAt(page, testFeatures.center, 2, 1);
    await expect(page.locator('girafe-infobox').getByText('Maximum number of features reached')).toBeVisible();
  });

  test('#187 Query a grouped layer whose layers have different resolutions', async ({ context }) => {
    // Point layer up to a resolution of 3, polygon layer from 3
    await patchTreeItem(context, DEMO.layer, {
      layers: `${DEMO.layer},${DEMO.parentLayer}`,
      childLayers: [
        { name: DEMO.layer, queryable: true, minResolutionHint: 0, maxResolutionHint: 3 },
        { name: DEMO.parentLayer, queryable: true, minResolutionHint: 3, maxResolutionHint: 999999999 }
      ]
    });
    const page = await openApp(context);
    await activateDemoLayers(page);
    for (const { resolution, layer } of [
      { resolution: 1, layer: DEMO.layer },
      { resolution: 5, layer: DEMO.parentLayer }
    ]) {
      await test.step(`At a resolution of ${resolution}, only ${layer} is queried`, async () => {
        await queryAt(page, DEMO.seedPoint, 1, resolution);
        await expect.poll(async () => (await selectedFeatures(page)).map(({ id }) => id.split('.')[0])).toEqual([layer]);
      });
    }
  });

  test('#241 Query on WMTS layers sharing query layers', async ({ context }) => {
    const wmts = (id: number, name: string, queryLayers: string) => ({
      id,
      name,
      type: 'WMTS',
      url: 'https://wmts.geo.admin.ch/EPSG/2056/1.0.0/WMTSCapabilities.xml',
      layer: 'ch.swisstopo.pixelkarte-grau',
      imageType: 'image/jpeg',
      public: true,
      metadata: { ogcServer: 'qgisserver', queryLayers }
    });
    await patchThemes(context, ({ themes }) => {
      const group = themes.flatMap((theme: any) => theme.children).find((g: any) => g.name === DEMO.mixedGroup);
      group.children.push(
        wmts(900001, 'pw_wmts_1', `${DEMO.layer},${DEMO.parentLayer}`),
        wmts(900002, 'pw_wmts_2', DEMO.parentLayer)
      );
    });
    const page = await openApp(context);
    await expandGroup(page, DEMO.mixedGroup);
    const layers = async () => (await selectedFeatures(page)).map(({ id }) => id.split('.')[0]).sort();

    await test.step('Activate both layers and click on the map: the shared query layer is queried once', async () => {
      await activateLayer(page, 'pw_wmts_1');
      await activateLayer(page, 'pw_wmts_2');
      await queryAt(page, DEMO.seedPoint, 2);
      expect(await layers()).toEqual([DEMO.layer, DEMO.parentLayer]);
    });

    await test.step('Deactivate one of them: the shared query layer is still queried', async () => {
      await deactivateLayer(page, 'pw_wmts_1');
      await queryAt(page, DEMO.seedPoint, 1);
      expect(await layers()).toEqual([DEMO.parentLayer]);
    });
  });
});
