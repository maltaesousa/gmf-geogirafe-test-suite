import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, DEMO, getState, getView, openPanel, patchConfig, patchThemes } from './support/helpers';
import { drawnFeatures } from './support/drawing';
import { activateDemoLayers, activateLayer, expandGroup, layerState, layerStates, treeButton } from './support/layertree';
import { generateShortLink, longShareLink, openInNewContext, rewriteShareLink } from './support/permalink';
import { selectedFeatures } from './support/query';
import { openTimeWidget, showTimeLayer, visibleBars } from './support/time';

const SEED = DEMO.seedPoint;

/** A vector feature is rendered at this coordinate */
async function vectorFeatureAt(page: Page, coordinate: readonly number[]) {
  return page.evaluate((c) => {
    const map = (document as any).geogirafe.context.mapManager.getMap();
    return map.hasFeatureAtPixel(map.getPixelFromCoordinate(c), { hitTolerance: 3 });
  }, coordinate);
}

async function expectMapCenteredOn(page: Page, coordinate: number[], tolerance = 50) {
  await expect
    .poll(async () => {
      const { center } = await getView(page);
      return Math.hypot(center[0] - coordinate[0], center[1] - coordinate[1]);
    })
    .toBeLessThan(tolerance);
}

async function expectSelectionWindowWith(page: Page, text: string) {
  await expect(page.locator('girafe-selection-window').getByText(text, { exact: true }).first()).toBeVisible();
}

const LAYER_PATH = `${DEMO.theme}/${DEMO.group}/${DEMO.layer}`;

test.describe('Permalink', () => {
  test.describe('#128', () => {
    test.use({ startPath: `?themes=${DEMO.theme}&wfs_layer=${DEMO.layer}&wfs_details=${encodeURIComponent(DEMO.seedPointDetails)}` });
    test('#128 Permalink selecting one feature by attribute', async ({ page }) => {
      await test.step('One feature is visible in the result panel', async () => {
        await expect.poll(async () => (await selectedFeatures(page)).length).toBe(1);
        expect((await selectedFeatures(page))[0].properties.details).toBe(DEMO.seedPointDetails);
        await expectSelectionWindowWith(page, DEMO.seedPointDetails);
      });
      await test.step('The map is centered on it', async () => {
        await expectMapCenteredOn(page, SEED);
      });
    });
  });

  test.describe('#130', () => {
    test.use({
      startPath: `?map_zoom=7&wfs_layer=${DEMO.layer}&wfs_details=${encodeURIComponent(DEMO.seedPointDetails)}&wfs_state=${DEMO.seedPointState}`
    });
    test('#130 Permalink selecting features with several attributes', async ({ page }) => {
      await test.step('The features matching all the attributes are visible in the result panel', async () => {
        await expect.poll(async () => (await selectedFeatures(page)).map((f) => f.properties.details)).toContain(DEMO.seedPointDetails);
        for (const { properties } of await selectedFeatures(page)) {
          expect(properties).toMatchObject({ details: DEMO.seedPointDetails, state: DEMO.seedPointState });
        }
        await expectSelectionWindowWith(page, DEMO.seedPointDetails);
      });
      await test.step('The map is centered on them', async () => {
        await expectMapCenteredOn(page, SEED, 1000);
      });
    });
  });

  test('#132 Copy/Paste shortened link', async ({ page, browser }) => {
    const center = [DEMO.parentPolygon[0], DEMO.parentPolygon[1]] as [number, number];
    let shortLink = '';
    await test.step('Change the map and the layers', async () => {
      await centerMap(page, center, 5);
      await activateDemoLayers(page);
    });
    await test.step('Click on the share button and copy the link', async () => {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      shortLink = await generateShortLink(page);
      expect(shortLink).toMatch(/\/s\/\w+$/);
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(shortLink);
    });
    await test.step('Open the link in a new tab: same map and layers', async () => {
      const expectedLayers = await layerStates(page);
      const expectedResolution = (await getView(page)).resolution;
      const other = await openInNewContext(browser, shortLink);
      await expectMapCenteredOn(other, center, 1);
      expect((await getView(other)).resolution).toBeCloseTo(expectedResolution, 3);
      expect(await layerStates(other)).toEqual(expectedLayers);
      await other.context().close();
    });
  });

  test('#133 Copy/Paste link without shortening it', async ({ page, browser }) => {
    const center = [DEMO.parentPolygon[2], DEMO.parentPolygon[3]] as [number, number];
    await test.step('Change the map and the layers', async () => {
      await centerMap(page, center, 2);
      await activateDemoLayers(page);
    });
    await test.step('Copy the long link and open it in a new tab: same map and layers', async () => {
      const link = await longShareLink(page);
      const expectedLayers = await layerStates(page);
      const expectedResolution = (await getView(page)).resolution;
      const other = await openInNewContext(browser, link);
      await expectMapCenteredOn(other, center, 1);
      expect((await getView(other)).resolution).toBeCloseTo(expectedResolution, 3);
      expect(await layerStates(other)).toEqual(expectedLayers);
      await other.context().close();
    });
  });

  test.describe('#135', () => {
    // The secured layer is only visible to the admin
    test.use({ loggedIn: true });
    test('#135 Permalink with secured layers displays the login panel', async ({ page, browser }) => {
      let link = '';
      await test.step('Logged in, activate the secured layer and copy the long link', async () => {
        await expandGroup(page, DEMO.mixedGroup);
        await activateLayer(page, DEMO.privateLayer);
        link = await longShareLink(page);
      });
      await test.step('Open the link logged out: a message says the layer cannot be added', async () => {
        // Its service worker initializes the authentication before the hash is read
        const other = await openInNewContext(browser, link);
        await expect(
          other.locator('girafe-infobox .content > div.warning', { hasText: 'you do not have the rights' })
        ).toBeVisible();
        await other.context().close();
      });
    });
  });

  test.describe('#136', () => {
    // Refers to the layers by id: regenerate it if the order of the inserts in data/gmf_data.sql changes
    const SHARED_STATE =
      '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=';
    test.use({ startPath: `/#${SHARED_STATE}` });
    test('#136 Permalink with drawn features and layer tree parameters', async ({ page }) => {
      await test.step('The layer of the link is checked in the layertree', async () => {
        await expect(treeButton(page, 'demo_mapserver', 'Activate / Deactivate')).toHaveClass(/gg-selected/);
      });
      await test.step('The drawings (point, line, square, disk) are on the map', async () => {
        await expectMapCenteredOn(page, [2552893.87, 1208593.66], 1);
        for (const [drawing, coordinate] of [
          ['Point 1', [2538971.72, 1212008.11]],
          ['Polyline 1', [2568071.74, 1218780.57]],
          ['Square 1', [2550188.45, 1206822.95]],
          ['Disk 1', [2560347.0, 1207352.04]]
        ] as const) {
          await expect.poll(() => vectorFeatureAt(page, coordinate), drawing).toBe(true);
        }
        expect(await drawnFeatures(page)).toHaveLength(4);
      });
    });
  });

  test.describe('#138', () => {
    test.use({ startPath: '?map_x=2535300&map_y=1206630&map_zoom=1&map_tooltip=Hello%20world' });
    test('#138 Permalink with a tooltip', async ({ page }) => {
      const tooltip = page.locator('girafe-custom-context-menu .map-info-contextmenu');
      await test.step('A popup with "Hello world" and a close button appears at the center of the map', async () => {
        await expect(tooltip).toBeVisible();
        await expect(tooltip).toContainText('Hello world');
        await expect(tooltip.locator('.contextmenu-closer')).toBeVisible();
        await expectMapCenteredOn(page, [2535300, 1206630], 1);
        const popup = await tooltip.boundingBox();
        const map = await page.locator('girafe-map-2d').first().boundingBox();
        // The popup triangle points to the map center
        expect(Math.abs(popup!.x + popup!.width / 2 - (map!.x + map!.width / 2))).toBeLessThan(50);
        expect(Math.abs(popup!.y + popup!.height - (map!.y + map!.height / 2))).toBeLessThan(50);
      });
      await test.step('The close button closes the popup', async () => {
        await tooltip.locator('.contextmenu-closer').click();
        await expect(tooltip).toBeHidden();
      });
    });
  });

  test.describe('#139', () => {
    test.use({ startPath: '?searchVisible=false&basemapVisible=false' });
    test('#139 Permalink hiding the search bar and the background selector', async ({ page }) => {
      await test.step('The search bar is not visible', async () => {
        await expect.soft(page.locator('girafe-search input#search')).toBeHidden();
      });
      await test.step('The background selector is not visible', async () => {
        await expect(page.locator('girafe-basemap button[tip="Select basemap"]')).toBeHidden();
      });
    });
  });

  test('#140 Shortlink with time layers', async ({ page, browser }) => {
    // With a default date, to tell the shared one apart
    const layer = 'demo_time_month';
    let shortLink = '';
    await test.step('Activate a time layer, change its date and share the map', async () => {
      await showTimeLayer(page, layer);
      await expect.poll(() => visibleBars(page), 'Default date').toEqual([5]);
      const { lower, lowerLabel } = await openTimeWidget(page, layer);
      await lower.fill('3');
      await expect(lowerLabel).toHaveValue('2024-04');
      await expect.poll(() => visibleBars(page)).toEqual([3]);
      shortLink = await generateShortLink(page);
    });
    await test.step('Open the link in a new tab: only the shared date is displayed', async () => {
      const other = await openInNewContext(browser, shortLink);
      await expect.poll(() => layerState(other, layer, 'active')).toBe(true);
      await expect.poll(() => visibleBars(other)).toEqual([3]);
      const { lowerLabel } = await openTimeWidget(other, layer);
      await expect(lowerLabel).toHaveValue('2024-04');
      await other.context().close();
    });
  });

  test('#201 Layout / 3D state in permalink', async ({ page, browser }) => {
    // 3 pages with a 3D view
    test.slow();
    let shortLink = '';
    await test.step('Choose the 2D/3D side by side layout and share the map', async () => {
      await openPanel(page, 'layout-panel');
      await page.locator('girafe-layout button[tip="2x1"]').click();
      const cells = page.locator('girafe-layout select.cell-select');
      await expect(cells).toHaveCount(2);
      await cells.nth(0).selectOption('map-2d');
      await cells.nth(1).selectOption('map-3d');
      await expect
        .poll(() => getState(page, 'layout.cells'))
        .toEqual(['map-2d', 'map-3d']);
      shortLink = await generateShortLink(page);
    });
    await test.step('Open the link in a new tab: the same layout and 3D view are restored', async () => {
      const other = await openInNewContext(browser, shortLink);
      await expect
        .poll(() => getState(other, 'layout'))
        .toMatchObject({ type: '2x1', cells: ['map-2d', 'map-3d'] });
      await expect(other.locator('girafe-map-3d').first()).toBeVisible();
      await other.context().close();
    });
    await test.step('Open an old permalink with the globe display parameter: it is converted to the layout', async () => {
      const oldLink = rewriteShareLink(await longShareLink(page), (state) => {
        delete state.layout;
        state.globe = JSON.stringify({ shadows: false, camera: null, display: '2D/3D' });
      });
      const other = await openInNewContext(browser, oldLink);
      await expect
        .poll(() => getState(other, 'layout'))
        .toMatchObject({ type: '2x1', cells: ['map-2d', 'map-3d'] });
      await other.context().close();
    });
  });

  test.describe('with share.preferNames', () => {
    const PREFER_NAMES = { share: { preferNames: true } };
    test.beforeEach(async ({ context }) => {
      await patchConfig(context, PREFER_NAMES);
    });

    test('#239 Share with layer names', async ({ page, browser }) => {
      let shortLink = '';
      await test.step('Share a map with some layers', async () => {
        await activateDemoLayers(page);
        shortLink = await generateShortLink(page);
      });
      await test.step('Open the link after the layer ids changed in the backend: the same layers are activated', async () => {
        const other = await openInNewContext(browser, shortLink, async (context) => {
          await patchConfig(context, PREFER_NAMES);
          await patchThemes(context, (themes) => {
            const shift = (items: any[]) => {
              for (const item of items ?? []) {
                item.id += 1000;
                shift(item.children);
              }
            };
            shift(themes.themes);
          });
        });
        await expect
          .poll(async () => (await layerStates(other))[LAYER_PATH])
          .toBe('on');
        await other.context().close();
      });
    });
  });
});
