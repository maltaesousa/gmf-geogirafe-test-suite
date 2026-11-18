import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, DEMO, getView, patchConfig, patchThemes } from './support/helpers';
import {
  drawnFeatures,
  generateShortLink,
  layerStates,
  longShareLink,
  openInNewContext,
  rewriteShareLink,
  selectedFeatures
} from './support/permalink';

const SEED = DEMO.seedPoint;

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

/** Activates demo_edit (not checked by default), to share a state different from the default one */
async function activateDemoLayer(page: Page) {
  await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
  await page.locator(`girafe-tree-view span[i18n="${DEMO.layer}"]`).first().click();
  await expect.poll(async () => (await layerStates(page))[`${DEMO.theme}/${DEMO.group}/${DEMO.layer}`]).toBe('on');
}

test.describe('Permalink', () => {
  test.describe('#128', () => {
    test.use({ startPath: `?themes=${DEMO.theme}&wfs_layer=${DEMO.layer}&wfs_details=${encodeURIComponent(DEMO.seedPointDetails)}` });
    test('#128 Permalink selecting one feature by attribute', async ({ page }) => {
      await test.step('One feature is visible in the result panel', async () => {
        await expect.poll(async () => (await selectedFeatures(page)).length).toBe(1);
        expect((await selectedFeatures(page))[0].details).toBe(DEMO.seedPointDetails);
        await expectSelectionWindowWith(page, DEMO.seedPointDetails);
      });
      await test.step('The map is centered on it', async () => {
        await expectMapCenteredOn(page, SEED);
      });
    });
  });

  test.describe('#129', () => {
    test.use({ startPath: `?wfs_layer=${DEMO.layer}&wfs_code=ABC,XYZ` });
    test('#129 Permalink with several values of an attribute (comma separated)', async ({ page }) => {
      await test.step('The features having one of the values are visible in the result panel', async () => {
        await expect.poll(async () => (await selectedFeatures(page)).map((f) => f.details)).toContain(DEMO.seedPointDetails);
        for (const feature of await selectedFeatures(page)) {
          expect(['ABC', 'XYZ']).toContain(feature.code);
        }
        await expectSelectionWindowWith(page, DEMO.seedPointDetails);
      });
      await test.step('The map is centered on them', async () => {
        await expectMapCenteredOn(page, SEED, 1000);
      });
    });
  });

  test.describe('#130', () => {
    test.use({ startPath: `?map_zoom=7&wfs_layer=${DEMO.layer}&wfs_code=ABC&wfs_state=OPEN&wfs_status=PUBLISHED` });
    test('#130 Permalink selecting features with several attributes', async ({ page }) => {
      await test.step('The features matching all the attributes are visible in the result panel', async () => {
        await expect.poll(async () => (await selectedFeatures(page)).map((f) => f.details)).toContain(DEMO.seedPointDetails);
        for (const feature of await selectedFeatures(page)) {
          expect(feature).toMatchObject({ code: 'ABC', state: 'OPEN', status: 'PUBLISHED' });
        }
        await expectSelectionWindowWith(page, DEMO.seedPointDetails);
      });
      await test.step('The map is centered on them', async () => {
        await expectMapCenteredOn(page, SEED, 1000);
      });
    });
  });

  test.describe('#131', () => {
    test.use({
      startPath:
        `?map_zoom=7&wfs_layer=${DEMO.layer}&wfs_ngroups=2` +
        `&wfs_0_code=ABC&wfs_0_state=OPEN&wfs_1_details=${encodeURIComponent(DEMO.seedPointDetails)}&wfs_1_status=PUBLISHED`
    });
    test('#131 Permalink selecting features with groups of attributes (wfs_ngroups)', async ({ page }) => {
      await test.step('The features matching one of the groups are visible in the result panel', async () => {
        await expect.poll(async () => (await selectedFeatures(page)).map((f) => f.details)).toContain(DEMO.seedPointDetails);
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
      await activateDemoLayer(page);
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
      await activateDemoLayer(page);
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
    test.use({ startPath: `?layers=${DEMO.privateLayer}` });
    test('#135 Permalink with secured layers displays the login panel', async ({ page }) => {
      await test.step('Open a permalink with a secured layer, not logged in: the login is proposed', async () => {
        // A message (info box or modal) invites to log in to see the secured layer
        await expect(page.locator('girafe-infobox, girafe-modals').getByText(/log\s?in/i).first()).toBeVisible();
      });
    });
  });

  const RAINBOW =
    'rl_features=Fl(yuxyh-3fb2Sn9-wG1Zh_~c*%25230000FF%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)l(9-h_1r-1w-vLnKnP9V~c*%2523ff0000%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)l(w-w-53!wn!~c*%252300CCFF%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)l(8L1P9b!9v_n9-52-~c*%2523800080%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)l(sy*ygA1Zs7-1Fn4-1K5X8-9L~c*%2523008000%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)l(hn-hqA9f-ze!g_z3-rx_r2-u_E~c*%2523FF6600%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)l(t9_ba!sv!9f-~c*%2523FFCC99%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)l(z2*rX9y!hg-~c*%252333CCCC%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)l(z7*va-sXv3_dj-cv-~c*%2523FFFF00%27k*3%27n*LineString%27o*0.5%27b*false%27m*false)';
  const RAINBOW_CENTER = 'map_x=2567393.8107457&map_y=1208657.8644863&map_zoom=5';

  test.describe('#136', () => {
    test.use({
      startPath:
        `?${RAINBOW_CENTER}&${RAINBOW}&lang=fr&tree_groups=OSM%20functions%20mixed%2CLayers%2CGroup` +
        '&tree_group_opacity_Group=0.65&tree_enable_osm_scale=true&baselayer_ref=OSM%20map'
    });
    test('#136 Permalink with drawn features (rl_features) and layer tree parameters', async ({ page }) => {
      await test.step('We should see a kind of rainbow line (9 drawn lines)', async () => {
        await expect.poll(async () => (await drawnFeatures(page)).length).toBe(9);
      });
    });
  });

  test.describe('#137', () => {
    test.use({ startPath: `?${RAINBOW_CENTER}&${RAINBOW}` });
    test('#137 Permalink with drawn features (rl_features)', async ({ page }) => {
      await test.step('We should see a kind of rainbow line (9 drawn lines)', async () => {
        await expect.poll(async () => (await drawnFeatures(page)).length).toBe(9);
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
        // The bottom of the popup (its triangle) points to the center of the map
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

  test('#201 Layout / 3D state in permalink', async ({ page, browser }) => {
    let shortLink = '';
    await test.step('Choose the 2D/3D side by side layout and share the map', async () => {
      await page.locator('button[tip="layout-panel"]').first().click();
      await page.locator('girafe-layout button[tip="2x1"]').click();
      const cells = page.locator('girafe-layout select.cell-select');
      await expect(cells).toHaveCount(2);
      await cells.nth(0).selectOption('map-2d');
      await cells.nth(1).selectOption('map-3d');
      await expect
        .poll(async () => page.evaluate(() => (document as any).geogirafe.state.layout.cells))
        .toEqual(['map-2d', 'map-3d']);
      shortLink = await generateShortLink(page);
    });
    await test.step('Open the link in a new tab: the same layout and 3D view are restored', async () => {
      const other = await openInNewContext(browser, shortLink);
      const layout = await other.evaluate(() => (document as any).geogirafe.state.layout);
      expect(layout.type).toBe('2x1');
      expect(layout.cells).toEqual(['map-2d', 'map-3d']);
      await expect(other.locator('girafe-map-3d').first()).toBeVisible();
      await other.context().close();
    });
    await test.step('Open an old permalink with the globe display parameter: it is converted to the layout', async () => {
      const oldLink = rewriteShareLink(await longShareLink(page), (state) => {
        delete state.layout;
        state.globe = JSON.stringify({ shadows: false, camera: null, display: '2D/3D' });
      });
      const other = await openInNewContext(browser, oldLink);
      const layout = await other.evaluate(() => (document as any).geogirafe.state.layout);
      expect(layout.type).toBe('2x1');
      expect(layout.cells).toEqual(['map-2d', 'map-3d']);
      await other.context().close();
    });
  });

  test.describe('with share.preferNames', () => {
    test.beforeEach(async ({ context }) => {
      test.info().annotations.push({ type: 'configuration', description: 'share.preferNames = true' });
      await patchConfig(context, (config) => {
        config.share.preferNames = true;
      });
    });

    test('#239 Share with layer names', async ({ page, browser }) => {
      let shortLink = '';
      await test.step('Share a map with some layers', async () => {
        await activateDemoLayer(page);
        shortLink = await generateShortLink(page);
      });
      await test.step('Open the link after the layer ids changed in the backend: the same layers are activated', async () => {
        const other = await openInNewContext(browser, shortLink, async (context) => {
          test.info().annotations.push({ type: 'simulated data', description: 'All the tree item ids of /themes + 1000' });
          await patchConfig(context, (config) => {
            config.share.preferNames = true;
          });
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
          .poll(async () => (await layerStates(other))[`${DEMO.theme}/${DEMO.group}/${DEMO.layer}`])
          .toBe('on');
        await other.context().close();
      });
    });
  });
});
