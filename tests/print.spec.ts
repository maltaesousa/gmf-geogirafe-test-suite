import { Page, Request } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { DEMO, centerMap, openPanel, patchConfig, setSwitch, treeItem } from './support/helpers';
import { drawShape, openDrawingPanel, pickColor, selectDrawingTool } from './support/drawing';
import { GEOADMIN_WMS, dropFileOnViewport, kmlFile } from './support/external-data';
import { ADMIN_AUTH } from './support/print';
import { expandGroup } from './support/layertree';

const CENTER = DEMO.seedPoint;
const at = (dx: number, dy: number): [number, number] => [CENTER[0] + dx, CENTER[1] + dy];

async function expandDemoGroup(page: Page, group = DEMO.group) {
  await expandGroup(page, group);
}

async function activateLayer(page: Page, name: string) {
  await treeItem(page, name).click();
  await expect
    .poll(() =>
      page.evaluate((layerName) => {
        let state = '';
        const walk = (layers: any[]) => {
          for (const l of layers ?? []) {
            if (l.name === layerName) state = l.activeState;
            walk(l.children);
          }
        };
        walk((document as any).geogirafe.state.layers.layersList);
        return state;
      }, name)
    )
    .toBe('on');
}

async function openPrintPanel(page: Page) {
  await openPanel(page, 'print-panel');
  await expect(page.locator('girafe-print #layout option')).toHaveCount(2);
}

/** @returns the print spec sent to the print proxy */
async function print(page: Page): Promise<any> {
  const request: Promise<Request> = page.waitForRequest((r) => /printproxy\/report\.\w+$/.test(r.url()));
  await page.locator('girafe-print #export-pdf').click();
  return JSON.parse((await request).postData() ?? '{}');
}

async function downloadLastPrint(page: Page) {
  const item = page.locator('girafe-print #print-list .print-item').last();
  await expect(item.locator('img[src*="download.svg"]')).toBeVisible({ timeout: 60_000 });
  // The PDF opens in a new tab
  const [report] = await Promise.all([
    page.context().waitForEvent('request', (r) => /printproxy\/report\/[^/]+$/.test(r.url())),
    item.locator('button.container').click()
  ]);
  const url = report.url();
  const response = await page.request.get(url);
  return { url, contentType: response.headers()['content-type'], body: await response.body() };
}

function layersOfType(spec: any, type: string) {
  return (spec.attributes.map.layers as any[]).filter((l) => l.type === type);
}

test.describe('Print', () => {
  // The first report after a start of the print server takes about 50 s
  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    await centerMap(page, CENTER, 2);
  });

  test('#141 Print and settings', async ({ page }) => {
    let spec: any;

    await test.step('1. Select a layer and draw something', async () => {
      await expandDemoGroup(page);
      await activateLayer(page, DEMO.layer);
      await openDrawingPanel(page);
      await drawShape(page, 'polygon', [at(-200, -200), at(200, -200), at(0, 200)]);
      await openPanel(page, 'drawing-panel');
    });

    await test.step('2. Open the print panel', async () => {
      await openPrintPanel(page);
      expect(await page.evaluate(() => (document as any).geogirafe.state.print.maskVisible)).toBe(true);
    });

    await test.step('3. Fill the fields', async () => {
      await page.locator('girafe-print #layout').selectOption('2 A4 landscape');
      await page.locator('girafe-print input#title').fill('Playwright print');
      await page.locator('girafe-print #format').selectOption({ label: 'PDF' });
    });

    await test.step('4. Rotate the map', async () => {
      await page.locator('girafe-print #rotationNumber').fill('30');
      await page.locator('girafe-print #rotationNumber').press('Enter');
    });

    await test.step('5. Print', async () => {
      spec = await print(page);
      expect(spec.layout).toBe('2 A4 landscape');
      expect(spec.attributes.title).toBe('Playwright print');
      expect(spec.attributes.map.rotation).toBeCloseTo(30, 6);
      expect(layersOfType(spec, 'wms').map((l) => l.layers).flat()).toContain('demo01_edit_point');
      expect(layersOfType(spec, 'geojson').length, 'drawing printed').toBeGreaterThan(0);
    });

    await test.step('6. The result is complete (PDF)', async () => {
      const file = await downloadLastPrint(page);
      expect(file.contentType).toContain('application/pdf');
      expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
      expect(file.body.length).toBeGreaterThan(10_000);
    });

    await test.step('7. Close the print panel: the print mask is no more visible', async () => {
      await openPanel(page, 'print-panel');
      await expect.poll(() => page.evaluate(() => (document as any).geogirafe.state.print.maskVisible)).toBe(false);
    });

    await test.step('8. Translations are made', async () => {
      await openPrintPanel(page);
      await expect(page.locator('girafe-print label[i18n="Layout"]')).toHaveText('Layout');
      await page.evaluate(() => ((document as any).geogirafe.state.language = 'fr'));
      await expect(page.locator('girafe-print label[i18n="Layout"]')).not.toHaveText('Layout');
    });
  });

  test('#142 Print scale with a selected value', async ({ page }) => {
    await openPrintPanel(page);
    for (const scale of ['10000', '50000']) {
      await test.step(`Select 1:${scale}: the map is updated in the print preview`, async () => {
        const resolutionBefore = await page.evaluate(() => (document as any).geogirafe.context.mapManager.getMap().getView().getResolution());
        await page.locator('girafe-print #scale').selectOption(scale);
        await expect.poll(() => page.evaluate(() => (document as any).geogirafe.state.print.scale)).toBe(Number(scale));
        await expect
          .poll(() => page.evaluate(() => (document as any).geogirafe.context.mapManager.getMap().getView().getResolution()))
          .not.toBe(resolutionBefore);
        expect((await print(page)).attributes.map.scale).toBe(Number(scale));
      });
    }
  });

  test('#144 Print legend on/off', async ({ page }) => {
    await test.step('1. Select some layers', async () => {
      await expandDemoGroup(page);
      await activateLayer(page, DEMO.layer);
    });

    await test.step('2-5. Legend checked: the legend is in the print', async () => {
      await openPrintPanel(page);
      await setSwitch(page.locator('girafe-print input#legend'));
      const spec = await print(page);
      expect(spec.attributes.legend?.classes?.length ?? 0).toBeGreaterThan(0);
      const file = await downloadLastPrint(page);
      expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
    });

    await test.step('6-8. Legend unchecked: the legend is not in the print', async () => {
      await setSwitch(page.locator('girafe-print input#legend'), false);
      const spec = await print(page);
      expect(spec.attributes.legend ?? null).toBeNull();
    });
  });

  test('#145 Print multiple PDF without waiting', async ({ page }) => {
    await openPrintPanel(page);
    await test.step('A queue is created, the spinner is spinning', async () => {
      for (let i = 0; i < 3; i++) {
        await page.locator('girafe-print #export-pdf').click();
      }
      await expect(page.locator('girafe-print #print-list .print-item')).toHaveCount(3);
      await expect(page.locator('girafe-print #print-list img[src*="loading.svg"]:not(.hidden)').first()).toBeVisible();
    });

    await test.step('All the queue gets printed', async () => {
      await expect(page.locator('girafe-print #print-list img[src*="download.svg"]:not(.hidden)')).toHaveCount(3, {
        timeout: 90_000
      });
      await expect(page.locator('girafe-print #print-list img[src*="error.svg"]:not(.hidden)')).toHaveCount(0);
    });
  });

  test('#146 Print legend specs', async ({ page }) => {
    let legend: any;

    await test.step('1. Enable layers of a group and an imported layer, print with the legend', async () => {
      await expandDemoGroup(page);
      await activateLayer(page, DEMO.layer);
      await openPrintPanel(page);
      await setSwitch(page.locator('girafe-print input#legend'));
      legend = (await print(page)).attributes.legend;
      expect(legend?.classes?.length).toBeGreaterThan(0);
    });

    await test.step('The titles are the ones of the layertree, the theme name is not printed', async () => {
      const names: string[] = [];
      const walk = (classes: any[]) => {
        for (const c of classes ?? []) {
          if (c.name) names.push(c.name);
          walk(c.classes);
        }
      };
      walk(legend.classes);
      expect.soft(names, 'the theme name is not printed').not.toContain(DEMO.theme);
      expect(names).toContain(DEMO.group);
      expect(names).toContain(DEMO.layer);
    });

    await test.step('The first level is the group, the layers are indented below (nested classes)', async () => {
      const findClass = (classes: any[], name: string): any =>
        classes?.reduce((found: any, c: any) => found ?? (c.name === name ? c : findClass(c.classes, name)), undefined);
      const group = findClass(legend.classes, DEMO.group);
      expect(group, 'group in the legend').toBeTruthy();
      expect(JSON.stringify(group.classes), 'layer below its group').toContain(DEMO.layer);
    });
  });

  test('#148 Print with KML', async ({ page }) => {
    await dropFileOnViewport(page, 'pw.kml', 'application/vnd.google-earth.kml+xml', kmlFile());
    await expect(treeItem(page, 'pw.kml')).toBeVisible();
    await openPrintPanel(page);
    const spec = await print(page);
    const printed = JSON.stringify(layersOfType(spec, 'geojson'));
    expect(printed).toContain('LineString');
    const file = await downloadLastPrint(page);
    expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
  });

  test('#149 Print with drawing (text, colors and a circle)', async ({ page }) => {
    await test.step('1. Draw a text and a colored circle', async () => {
      await openDrawingPanel(page);
      await selectDrawingTool(page, 'text');
      await page.locator('girafe-drawing #drawingText').fill('Printed text');
      await drawShape(page, 'text', [at(0, 300)]);
      await drawShape(page, 'circle', [at(0, 0), at(150, 0)]);
      await pickColor(page, 'girafe-drawing', 'strokePicker', '#00ff00');
      await openPanel(page, 'drawing-panel');
    });

    await test.step('2. Print the map', async () => {
      await openPrintPanel(page);
      const spec = await print(page);
      const printed = JSON.stringify(layersOfType(spec, 'geojson'));
      expect(printed).toContain('Printed text');
      expect(printed).toContain('Polygon');
      expect(printed.toLowerCase()).toContain('#00ff00');
      const file = await downloadLastPrint(page);
      expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
    });
  });

  test.describe('#150 Print with filters', () => {
    test('#150 Print with filters', async ({ page }) => {
      await test.step('1. Use a filter on a layer', async () => {
        // A group filter needs identical attributes, so only this layer is active
        await expandDemoGroup(page);
        await activateLayer(page, DEMO.parentLayer);
        await treeItem(page, DEMO.parentLayer).hover();
        await page.locator('girafe-tree-view button[tip="Filter layer"]:visible').first().click();
        // The query builder is displayed in a tooltip
        await page.getByRole('combobox', { name: 'Attribute' }).selectOption('parent_name');
        await page.getByRole('combobox', { name: 'Operator' }).selectOption({ index: 1 });
        await page.locator('#val:visible').first().fill(DEMO.parentName);
        await page.locator('button[tip="Apply filter"]:visible').first().click();
      });

      await test.step('2. Print the map: the filter is sent to the print', async () => {
        await openPrintPanel(page);
        const spec = await print(page);
        const wms = layersOfType(spec, 'wms').find((l) => l.layers.includes(DEMO.parentLayer));
        expect(wms, 'filtered layer printed').toBeTruthy();
        expect(wms.customParams.FILTER).toContain(DEMO.parentName);
        const file = await downloadLastPrint(page);
        expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
      });
    });
  });

  test('#214 Print external layers', async ({ page }) => {
    const title = 'Information about Municipality - CS';
    await test.step('1. Import an external WMS layer', async () => {
      await openPanel(page, 'external-entry');
      await page.locator('girafe-ext-layer #url').fill(GEOADMIN_WMS);
      await page.locator('girafe-ext-layer button.scan-button').click();
      await expect(page.locator('girafe-ext-layer li.result').first()).toBeVisible({ timeout: 30_000 });
      await page.locator('girafe-ext-layer #layer-search-field').fill(title);
      await page.locator('girafe-ext-layer li.result', { hasText: title }).first().locator('button').first().click();
      await page.locator('girafe-ext-layer #add').click();
      await expect(treeItem(page, title)).toBeVisible();
    });

    await test.step('2. Print with legend: the external layer and its legend are printed', async () => {
      await openPrintPanel(page);
      await setSwitch(page.locator('girafe-print input#legend'));
      const spec = await print(page);
      const wms = layersOfType(spec, 'wms').find((l) => l.baseURL.startsWith('https://wms.geo.admin.ch/'));
      expect(wms, 'external WMS printed').toBeTruthy();
      expect(JSON.stringify(spec.attributes.legend)).toContain('wms.geo.admin.ch');
      const file = await downloadLastPrint(page);
      expect(file.body.subarray(0, 5).toString()).toBe('%PDF-');
    });
  });

  test.describe('#242 Print restricted layers', () => {
    test.use(ADMIN_AUTH);

    test('#242 Print restricted layers', async ({ page }) => {
      await test.step('1. Log in and activate a restricted layer', async () => {
        await expandDemoGroup(page, DEMO.mixedGroup);
        await activateLayer(page, DEMO.privateLayer);
      });

      await test.step('2. Open the print panel: a message warns that restricted layers are printed', async () => {
        await openPrintPanel(page);
        await expect(page.locator('girafe-print h3[i18n="Warning: Private Layers are active"]')).toBeVisible();
      });

      await test.step('3. Print: a comment about restricted data is in the print', async () => {
        const spec = await print(page);
        expect(JSON.stringify(spec.attributes).toLowerCase()).toMatch(/restrict|private|sensitive|confidential/);
      });
    });
  });

  test.describe('#243 Print grouped WMS layers', () => {
    test.use(ADMIN_AUTH);

    test('#243 Print grouped WMS layers', async ({ page }) => {
      await test.step('1. Activate several layers of the same group and OGC server', async () => {
        await expandDemoGroup(page);
        await activateLayer(page, DEMO.layer);
        await activateLayer(page, DEMO.layers[1]);
      });

      await test.step('2. Print: the layers are printed as one group', async () => {
        await openPrintPanel(page);
        const spec = await print(page);
        const wms = layersOfType(spec, 'wms').filter((l) => l.baseURL.includes('mapserv_proxy'));
        expect(wms, 'one WMS layer for the group').toHaveLength(1);
        expect(wms[0].layers).toEqual(expect.arrayContaining([DEMO.layer, DEMO.layers[1]]));
      });
    });
  });
});

// Patched configuration: load the page after the patch
test.describe('Print', () => {
  // The first report after a start of the print server takes about 50 s
  test.describe.configure({ timeout: 120_000 });

  test.describe('#143 Print scale with a custom value', () => {
    test.beforeEach(async ({ context }) => {
      test.info().annotations.push({ type: 'configuration', description: 'print.customScale: true (experimental)' });
      await patchConfig(context, (config) => {
        config.print.customScale = true;
      });
    });

    test('#143 Print scale with a custom value', async ({ page }) => {
      await centerMap(page, CENTER, 2);
      await openPrintPanel(page);
      await page.locator('girafe-print #scale').selectOption('custom');
      const resolutionBefore = await page.evaluate(() => (document as any).geogirafe.context.mapManager.getMap().getView().getResolution());
      await page.locator('girafe-print #custom-scale input').fill('30000');
      await expect.poll(() => page.evaluate(() => (document as any).geogirafe.state.print.scale)).toBe(30000);
      await expect
        .poll(() => page.evaluate(() => (document as any).geogirafe.context.mapManager.getMap().getView().getResolution()))
        .not.toBe(resolutionBefore);
      expect((await print(page)).attributes.map.scale).toBe(30000);
    });
  });
});
