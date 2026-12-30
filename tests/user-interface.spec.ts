import { readFile } from 'node:fs/promises';
import { BrowserContext, chromium, Page } from '@playwright/test';
import { test, expect, openApp, skipOnboardingTour } from './support/fixtures';
import {
  boundingBox,
  centerMap,
  clickOnMap,
  DEMO,
  getState,
  openPanel,
  patchConfig,
  patchJsonResponse,
  patchThemes,
  setSwitch,
  toolbarButton,
  treeItem,
  waitForApp
} from './support/helpers';
import { drawnFeatures } from './support/drawing';
import { activateDemoLayers, activateLayer, expandGroup, layerState, loginWithForm, treeElement, treeNames } from './support/layertree';
import { point } from './support/editing';
import { BROWSER_ARGS } from './support/localhost-dns';
import { queryAt, querySeedPoint, SEED_LAYERS, selectionWindow } from './support/query';
import { collectErrors, dragBy, setSelectPreference, showUserPreferences } from './support/ui';

test.describe('User interface', () => {
  test('#166 App loading', async ({ context }) => {
    // Routes disable the HTTP cache, needed to show the icons directly
    await context.unrouteAll();
    const page = await context.newPage();
    await skipOnboardingTour(page);

    await test.step('Load the app: a loading spinner is displayed while the app is loading', async () => {
      await page.goto('', { waitUntil: 'commit' });
      await expect(page.locator('div#splash-screen .loader')).toBeAttached();
      await page.locator('div#splash-screen').waitFor({ state: 'detached', timeout: 30_000 });
    });

    await test.step('All graphical elements are displayed (panels, buttons)', async () => {
      await expect(page.locator('girafe-theme-select button[tip="Theme selection"]')).toBeVisible();
      await expect(page.locator('girafe-search')).toBeVisible();
      await expect(page.locator('girafe-tree-view')).toBeVisible();
      await expect(page.locator('girafe-map-2d #ol-map')).toBeVisible();
      await expect(page.locator('girafe-basemap')).toBeVisible();
      await expect(page.locator('girafe-scale select')).toBeVisible();
      for (const tip of ['drawing-panel', 'print-panel', 'share-panel', 'help', 'about-panel', 'user-preferences-panel']) {
        await expect(toolbarButton(page, tip), `Button ${tip}`).toBeVisible();
      }
    });

    await test.step('Open the drawing panel: the icons are directly shown, no unstyled components', async () => {
      await openPanel(page, 'drawing-panel');
      const point = page.locator('girafe-drawing button[tip="Point"]');
      await expect(point).toBeVisible();
      const notLoaded = () =>
        page
          .locator('girafe-drawing button[tip] img:visible')
          .evaluateAll((images) => images.filter((img) => !(img as HTMLImageElement).naturalWidth).map((img) => (img as HTMLImageElement).src));
      expect(await page.locator('girafe-drawing button[tip] img:visible').count()).toBeGreaterThan(5);
      await expect.poll(notLoaded, 'Icons not loaded').toEqual([]);
      // Styled button: transparent background instead of the default ButtonFace
      expect(await point.evaluate((button) => getComputedStyle(button).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    });
  });

  test('#167 Big layertree', async ({ context }) => {
    const [groupCount, layerCount] = [40, 25];
    await patchThemes(context, ({ themes }) => {
      const theme = themes.find((t: any) => t.name === DEMO.theme);
      const group = theme.children.find((g: any) => g.name === DEMO.group);
      const layer = group.children.find((l: any) => l.name === DEMO.layer);
      for (let g = 0; g < groupCount; g++) {
        const children = Array.from({ length: layerCount }, (_, l) => ({
          ...layer,
          id: 900_000 + g * 1000 + l + 1,
          name: `pw_layer_${g}_${l}`
        }));
        theme.children.push({ ...group, id: 900_000 + g * 1000, name: `pw_group_${g}`, children });
      }
    });
    const page = await openApp(context);
    const lastGroup = `pw_group_${groupCount - 1}`;
    const lastLayer = `pw_layer_${groupCount - 1}_${layerCount - 1}`;

    await test.step(`The ${groupCount * layerCount} layers are in the layertree`, async () => {
      const names = await treeNames(page);
      expect(names.filter((name) => name.startsWith('pw_layer_'))).toHaveLength(groupCount * layerCount);
    });

    await test.step('Scroll to the last group and activate its last layer: it is displayed', async () => {
      await expandGroup(page, lastGroup);
      const getMap = page.waitForResponse((r) => /REQUEST=GetMap/i.test(r.url()) && r.url().includes(DEMO.layer));
      await activateLayer(page, lastLayer);
      expect((await getMap).status()).toBe(200);
      await expect(treeElement(page, lastLayer)).toBeInViewport();
    });
  });

  test('#168 Open a window', async ({ page }) => {
    await test.step('Do a query on the demo layer: the result window opens', async () => {
      await activateDemoLayers(page, SEED_LAYERS);
      await querySeedPoint(page);
      await expect(selectionWindow(page).locator('td.value', { hasText: DEMO.seedPointDetails })).toBeVisible();
    });

    await test.step('The window is resizable', async () => {
      const before = await boundingBox(selectionWindow(page));
      await dragBy(page, selectionWindow(page).locator('.girafe-resizer.br'), 80, 60);
      const after = await boundingBox(selectionWindow(page));
      expect(after.width).toBeGreaterThan(before.width + 40);
      expect(after.height).toBeGreaterThan(before.height + 30);
    });

    await test.step('The window is movable', async () => {
      const before = await boundingBox(selectionWindow(page));
      await dragBy(page, selectionWindow(page).locator('#header span.title'), -150, -100);
      const after = await boundingBox(selectionWindow(page));
      expect(after.x).toBeLessThan(before.x - 100);
      expect(after.y).toBeLessThan(before.y - 60);
    });

    await test.step('Translations are made', async () => {
      await setSelectPreference(page, 'language', 'fr');
      await expect(selectionWindow(page).locator('#header span.title')).toHaveText('Résultats');
    });
  });

  test('#169 Move and resize the query-result-window', async ({ page }) => {
    await activateDemoLayers(page, SEED_LAYERS);
    await querySeedPoint(page);
    const window = selectionWindow(page);
    await expect(window).toBeVisible();
    // Room to resize: the window is kept inside the map
    await dragBy(page, window.locator('#header span.title'), -350, -350);

    await test.step('Resize the bottom', async () => {
      const before = await boundingBox(window);
      await dragBy(page, window.locator('.girafe-resizer.b'), 0, 60);
      const after = await boundingBox(window);
      expect(after.height).toBeGreaterThan(before.height + 30);
      expect(Math.abs(after.width - before.width)).toBeLessThan(2);
    });

    await test.step('Resize the right', async () => {
      const before = await boundingBox(window);
      await dragBy(page, window.locator('.girafe-resizer.r'), 80, 0);
      const after = await boundingBox(window);
      expect(after.width).toBeGreaterThan(before.width + 40);
      expect(Math.abs(after.height - before.height)).toBeLessThan(2);
    });

    await test.step('Resize the right corner', async () => {
      const before = await boundingBox(window);
      await dragBy(page, window.locator('.girafe-resizer.br'), 50, 50);
      const after = await boundingBox(window);
      expect(after.width).toBeGreaterThan(before.width + 25);
      expect(after.height).toBeGreaterThan(before.height + 25);
    });

    await test.step('Move the window', async () => {
      const before = await boundingBox(window);
      await dragBy(page, window.locator('#header span.title'), -120, -80);
      const after = await boundingBox(window);
      expect(after.x).toBeCloseTo(before.x - 120, -1);
      expect(after.y).toBeCloseTo(before.y - 80, -1);
      expect(after.width).toBeCloseTo(before.width, 0);
    });
  });

  test('#170 #172 Move and resize the info window, opened by a link of a feature', async ({ page, context, testFeatures }) => {
    const { center, details } = testFeatures;
    await context.route('https://example.com/**', (route) => route.fulfill({ body: '<html>example</html>', contentType: 'text/html' }));
    // Title, URL, width, height, top, left
    const link = `<a href="javascript:gOpenWindow('Info', 'https://example.com/', 420, '310px', 130, 540)">open</a>`;
    await testFeatures.create(DEMO.layer, point(center), { details: `${details} ${link}` });
    await activateDemoLayers(page);
    const window = page.locator('girafe-info-window #draggable');

    await test.step('Query the feature and click on the link: the window has the size and the position of the link', async () => {
      await queryAt(page, center, 1, 1);
      await selectionWindow(page).getByText('open', { exact: true }).click();
      await expect(window).toBeVisible();
      const box = await boundingBox(window);
      expect(box.width).toBeCloseTo(420, -1);
      expect(box.height).toBeCloseTo(310, -1);
      const parent = await page
        .locator('girafe-info-window')
        .evaluate((element: HTMLElement) => element.offsetParent!.getBoundingClientRect().toJSON());
      expect(box.x - parent.x).toBeCloseTo(540, -1);
      expect(box.y - parent.y).toBeCloseTo(130, -1);
    });

    await test.step('Move the window', async () => {
      const before = await boundingBox(window);
      await dragBy(page, window.locator('#header .title'), -120, 60);
      const after = await boundingBox(window);
      expect(after.x).toBeCloseTo(before.x - 120, -1);
      expect(after.y).toBeCloseTo(before.y + 60, -1);
      expect(after.width).toBeCloseTo(before.width, 0);
    });

    await test.step('Resize the right corner', async () => {
      const before = await boundingBox(window);
      await dragBy(page, window.locator('.girafe-resizer.br'), 60, 50);
      const after = await boundingBox(window);
      expect(after.width).toBeGreaterThan(before.width + 30);
      expect(after.height).toBeGreaterThan(before.height + 25);
    });
  });

  test('#173 About button shows info', async ({ page }) => {
    await openPanel(page, 'about-panel');
    const about = page.locator('girafe-about');
    await expect(about.locator('[i18n="Version"]')).toBeVisible();
    await expect(about.locator('[i18n="Build"]')).toBeVisible();
    await expect(about.locator('[i18n="Date"]')).toBeVisible();
    await expect(about.locator('a', { hasText: 'https://doc.geogirafe.org' })).toBeVisible();
    await expect(about.locator('.list').first()).toContainText(/Version\s*:\s*\d+\.\d+/);
  });

  test('#176 Change language', async ({ page }) => {
    await test.step('Choose French in the user preferences', async () => {
      await setSelectPreference(page, 'language', 'fr');
    });

    await test.step('Everything got translated to the chosen language', async () => {
      await expect(page.locator('girafe-theme-select button[tip="Theme selection"]')).toContainText('Thèmes');
      await expect(page.locator('girafe-search input').first()).toHaveAttribute('placeholder', 'Rechercher...');
      await expect(page.locator('girafe-oauth')).toContainText('Connexion');
      await expect(page.locator('girafe-user-preferences label[i18n="language"]')).toHaveText('Langue');
      await expect(toolbarButton(page, 'help')).toHaveAttribute('title', /Aide/);
    });
  });

  test('#178 Dark mode for interface is working', async ({ page }) => {
    // Sum of the RGB components of the rendered panel background
    const panelBrightness = async () => {
      const color = await page
        .locator('girafe-lr-panel.panel-right')
        .evaluate((e) => getComputedStyle(e.shadowRoot!.querySelector('#panel')!).backgroundColor);
      const [r, g, b] = color.match(/\d+/g)!.map(Number);
      return r + g + b;
    };

    await test.step('Choose the light display mode: the interface is light', async () => {
      await setSelectPreference(page, 'darkFrontendMode', 'light');
      await expect.poll(panelBrightness).toBeGreaterThan(3 * 200);
    });

    await test.step('Choose the dark display mode: the interface is dark', async () => {
      await setSelectPreference(page, 'darkFrontendMode', 'dark');
      expect(await getState(page, 'interface.darkFrontendMode')).toBe(true);
      await expect.poll(panelBrightness).toBeLessThan(3 * 100);
    });
  });

  test('#179 Dark mode for maps is working', async ({ page }) => {
    const map = page.locator('girafe-map-2d #ol-map');
    const canvasFilter = () => map.locator('canvas').first().evaluate((canvas) => getComputedStyle(canvas).filter);

    await test.step('Switch to dark map mode', async () => {
      await openPanel(page, 'user-preferences-panel');
      await setSwitch(page.locator('girafe-user-preferences input#darkMapMode'));
      expect(await getState(page, 'interface.darkMapMode')).toBe(true);
      await expect(map).toHaveClass(/darkmap/);
      await expect.poll(canvasFilter).toContain('invert');
    });

    await test.step('Switch the background layer: it stays dark', async () => {
      await setSelectPreference(page, 'basemap', 'Empty');
      await setSelectPreference(page, 'basemap', 'OpenStreetMap');
      expect(await getState(page, 'interface.darkMapMode')).toBe(true);
      await expect(map).toHaveClass(/darkmap/);
      await expect.poll(canvasFilter).toContain('invert');
    });
  });

  test('#180 Record a video of the screen', async ({ baseURL }) => {
    // The screen to share can't be chosen in a test: the browser shares a simulated one
    const browser = await chromium.launch({
      args: [...BROWSER_ARGS, '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream']
    });
    try {
      const context = await browser.newContext({ baseURL, ignoreHTTPSErrors: true, locale: 'en-US' });
      const page = await openApp(context);
      const button = (tip: string) => page.locator(`girafe-video-record button[tip="${tip}"]`);

      await test.step('Start and stop the recording', async () => {
        await button('record_video').click();
        await expect(button('stop_video')).toBeVisible();
        await page.waitForTimeout(2_000);
        await expect(button('stop_video'), 'Still recording').toBeVisible();
        await button('stop_video').click();
      });

      await test.step('Download the video: it can be played', async () => {
        const [download] = await Promise.all([page.waitForEvent('download'), button('download_video').click()]);
        expect(download.suggestedFilename()).toMatch(/\.webm$/);
        const video = await readFile(await download.path());
        // The CSP of the application forbids data URLs
        const player = await context.newPage();
        const width = await player.evaluate(async (base64) => {
          const element = document.createElement('video');
          element.src = `data:video/webm;base64,${base64}`;
          await new Promise((resolve, reject) => {
            element.onloadeddata = resolve;
            element.onerror = () => reject(element.error);
          });
          return element.videoWidth;
        }, video.toString('base64'));
        expect(width).toBeGreaterThan(0);
      });
    } finally {
      await browser.close();
    }
  });

  test('#181 A simple help is shown on pressing help button', async ({ page }) => {
    await toolbarButton(page, 'help').click();
    expect(await getState(page, 'interface.helpVisible')).toBe(true);
    const help = page.locator('girafe-help');
    await expect(help.locator('#themes-description')).toBeVisible();
    await expect(help.locator('#search-description')).toBeVisible();
    await expect(help.locator('#basemap-description')).toBeVisible();
    await expect(help.locator('[i18n="help-themes"]')).toContainText('Explore available topics');
  });

  test('#90 #174 Resize, close and reopen the left and right panels', async ({ page }) => {
    const leftPanel = page.locator('girafe-lr-panel.panel-left');
    const rightPanel = page.locator('girafe-lr-panel.panel-right');

    await test.step('Extend the left panel to the right by pulling the handle', async () => {
      const before = await boundingBox(leftPanel);
      await dragBy(page, leftPanel.locator('#gutter'), 150, 0);
      const after = await boundingBox(leftPanel);
      expect(after.width).toBeGreaterThan(before.width + 100);
    });

    await test.step('Extend the right panel to the left by pulling the handle', async () => {
      await openPanel(page, 'about-panel');
      await expect(rightPanel).toBeVisible();
      const before = await boundingBox(rightPanel);
      await dragBy(page, rightPanel.locator('#gutter'), -150, 0);
      const after = await boundingBox(rightPanel);
      expect(after.width).toBeGreaterThan(before.width + 100);
    });

    let rightWidth = 0;
    let leftWidth = 0;
    await test.step('Close the panels (cross on the right, double click on the handle on the left): they are hidden completely', async () => {
      rightWidth = (await boundingBox(rightPanel)).width;
      await rightPanel.locator('#close').click();
      await expect(rightPanel).toBeHidden();
      leftWidth = (await boundingBox(leftPanel)).width;
      await leftPanel.locator('#gutter').dblclick();
      const gutterWidth = (await boundingBox(leftPanel.locator('#gutter'))).width;
      await expect.poll(async () => (await boundingBox(leftPanel)).width).toBeLessThanOrEqual(gutterWidth + 1);
    });

    await test.step('Reopen the panels: they have the right size again', async () => {
      await openPanel(page, 'about-panel');
      await expect(rightPanel).toBeVisible();
      expect((await boundingBox(rightPanel)).width).toBeCloseTo(rightWidth, 0);
      await leftPanel.locator('#gutter').dblclick();
      await expect.poll(async () => Math.round((await boundingBox(leftPanel)).width)).toBe(Math.round(leftWidth));
    });
  });

  test('#175 Open all possible panel contents on the right: contents are stretched correctly', async ({ page }) => {
    const rightPanel = page.locator('girafe-lr-panel.panel-right');
    const panels: [string, string][] = [
      ['drawing-panel', 'girafe-drawing'],
      ['selection-tool-panel', 'girafe-selection-tool'],
      ['external-entry', 'girafe-ext-layer'],
      ['print-panel', 'girafe-print'],
      ['advanced-filter-panel', 'girafe-advanced-filter'],
      ['share-panel', 'girafe-share'],
      ['layout-panel', 'girafe-layout'],
      ['about-panel', 'girafe-about'],
      ['user-preferences-panel', 'girafe-user-preferences']
    ];
    for (const [tip, component] of panels) {
      await test.step(`Open ${tip}`, async () => {
        await openPanel(page, tip);
        await expect(page.locator(component)).toBeVisible();
        const panelBox = await boundingBox(rightPanel);
        const contentBox = await boundingBox(page.locator(component));
        expect(contentBox.width, `${component} fills the panel width`).toBeGreaterThan(panelBox.width * 0.9);
        expect(contentBox.x + contentBox.width, `${component} is inside the panel`).toBeLessThanOrEqual(
          panelBox.x + panelBox.width + 1
        );
        const overflow = await page.locator(component).evaluate((e) => {
          const root = e.shadowRoot ?? e;
          let max = 0;
          for (const child of root.children) {
            max = Math.max(max, child.scrollWidth - child.clientWidth);
          }
          return max;
        });
        expect(overflow, `${component} has no horizontal overflow`).toBeLessThanOrEqual(1);
      });
    }
  });

  test('#184 Iframe wizard', async ({ context }) => {
    // The default iframe.html is not served by GeoMapFish
    await patchConfig(context, (config) => {
      config.share.iframeBaseUrl = config.share.createUrl.replace('short/create', 'iframe_api');
    });
    const page = await openApp(context);
    // local-network-access: Chrome blocks a public page (the routed host page) from framing a loopback site
    await context.grantPermissions(['clipboard-read', 'clipboard-write', 'local-network-access']);
    const share = page.locator('girafe-share');

    await test.step('Click on the "share this map" button', async () => {
      await openPanel(page, 'share-panel');
      await expect(share.locator('h3[i18n="Embed this map"]')).toBeVisible();
    });

    await test.step('The user can choose the size of the map in the Embed this map section', async () => {
      await share.locator('select').selectOption('small');
      await setSwitch(share.locator('#iframe-search-visible'));
    });

    let code = '';
    await test.step('A button allows to copy the code to the clipboard', async () => {
      await share.locator('#btn-copy-iframe').click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('<iframe');
      code = await page.evaluate(() => navigator.clipboard.readText());
      expect(code).toContain(new URL(page.url()).origin);
    });

    await test.step('The code actually works, in a page of another domain', async () => {
      await context.route('https://other-site.localhost/**', (route) =>
        route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><body>${code}</body></html>` })
      );
      const host = await context.newPage();
      const refusedFrames: string[] = [];
      host.on('console', (message) => {
        if (message.text().includes('Refused to display')) {
          refusedFrames.push(message.text());
        }
      });
      await host.goto('https://other-site.localhost/');
      const iframeSource = (await host.locator('iframe').first().getAttribute('src'))!;
      const embedded = await context.request.get(iframeSource);
      refusedFrames.push(`X-Frame-Options of ${embedded.url()}: ${embedded.headers()['x-frame-options'] ?? '<none>'}`);
      const iframe = host.frameLocator('iframe').first();
      await expect
        .poll(() => iframe.locator('girafe-map-2d #ol-map canvas').count(), {
          message: `The embedded map is displayed. ${refusedFrames.join(' ')}`,
          timeout: 30_000
        })
        .toBeGreaterThan(0);
      await expect(iframe.locator('girafe-search')).toBeVisible();
      await host.close();
    });
  });

  test('#185 User preferences', async ({ page }) => {
    await test.step('Open the user preferences panel', async () => {
      await openPanel(page, 'user-preferences-panel');
      await expect(page.locator('girafe-user-preferences select#language')).toBeVisible();
    });

    await test.step('Language: applied', async () => {
      await setSelectPreference(page, 'language', 'de');
      await expect(page.locator('girafe-theme-select button[tip="Theme selection"]')).toContainText('Themen');
      await setSelectPreference(page, 'language', 'en');
    });

    await test.step('Basemap: applied', async () => {
      await setSelectPreference(page, 'basemap', 'Empty');
      await expect
        .poll(() => page.evaluate(() => (document as any).geogirafe.state.activeBasemaps.map((b: any) => b.name)))
        .toEqual(['Empty']);
    });

    await test.step('Projection: applied', async () => {
      await setSelectPreference(page, 'projection', 'WGS84');
      await expect.poll(() => getState(page, 'projection')).toBe('EPSG:4326');
      await setSelectPreference(page, 'projection', 'MN95');
      await expect.poll(() => getState(page, 'projection')).toBe('EPSG:2056');
    });

    await test.step('Selection component: the query results are displayed in a grid', async () => {
      await setSelectPreference(page, 'selectionComponent', 'grid');
      await activateDemoLayers(page, SEED_LAYERS);
      await querySeedPoint(page);
      await expect(page.locator('girafe-selection-grid').getByText(DEMO.seedPointDetails).first()).toBeVisible();
      await expect(selectionWindow(page)).toBeHidden();
    });

    await test.step('Reset all: the preferences are back to the default values', async () => {
      await showUserPreferences(page);
      await page.locator('girafe-user-preferences #reset-all').click();
      await page.locator('girafe-modals button[i18n="Yes"]:visible').click();
      await expect.poll(() => getState(page, 'interface.selectionComponent')).toBe('window');
    });
  });

  test('#200 Map layout grid', async ({ page }) => {
    const layout = page.locator('girafe-layout');
    const layoutState = () => getState(page, 'layout');

    await test.step('Open the layout panel: the layout buttons are displayed, the active one is highlighted', async () => {
      await openPanel(page, 'layout-panel');
      for (const type of ['1x1', '2x1', '1x2', '2x2']) {
        await expect(layout.locator(`button[tip="${type}"]`)).toBeVisible();
      }
      await expect(layout.locator('button[tip="1x1"]')).toHaveClass(/selected/);
    });

    await test.step('Choose each layout and assign the components to the cells', async () => {
      for (const [type, cells] of [
        ['2x1', 2],
        ['1x2', 2],
        ['2x2', 4]
      ] as const) {
        await layout.locator(`button[tip="${type}"]`).click();
        await expect(layout.locator(`button[tip="${type}"]`)).toHaveClass(/selected/);
        await expect(layout.locator('select.cell-select')).toHaveCount(cells);
        expect((await layoutState()).type).toBe(type);
      }
      await layout.locator('button[tip="2x1"]').click();
      await layout.locator('select.cell-select').nth(1).selectOption('map-3d');
      await expect.poll(async () => (await layoutState()).cells).toEqual(['map-2d', 'map-3d']);
      await expect(page.locator('girafe-map-3d')).toBeVisible();
      await expect(page.locator('girafe-map-2d')).toBeVisible();
    });

    await test.step('Choosing a component already displayed in another cell swaps both cells', async () => {
      await layout.locator('select.cell-select').nth(0).selectOption('map-3d');
      await expect.poll(async () => (await layoutState()).cells).toEqual(['map-3d', 'map-2d']);
    });

    await test.step('Drag the splitter between the cells: the cells are resized between 15% and 85%', async () => {
      const splitter = page.locator('girafe-map-grid .splitter').first();
      await dragBy(page, splitter, 150, 0);
      expect((await layoutState()).sizes.columns[0]).toBeGreaterThan(55);
      await dragBy(page, page.locator('girafe-map-grid .splitter').first(), -2000, 0);
      expect((await layoutState()).sizes.columns[0]).toBeCloseTo(15, 0);
      await dragBy(page, page.locator('girafe-map-grid .splitter').first(), 3000, 0);
      expect((await layoutState()).sizes.columns[0]).toBeCloseTo(85, 0);
    });

    await test.step('Translations and dark mode are OK', async () => {
      await setSelectPreference(page, 'language', 'fr');
      await openPanel(page, 'layout-panel');
      await expect(layout.locator('legend[i18n="Displayed components"]')).not.toHaveText('Displayed components');
      await expect(layout.locator('option[i18n="3D Map"]').first()).not.toHaveText('3D Map');
      await setSelectPreference(page, 'darkFrontendMode', 'dark');
      await openPanel(page, 'layout-panel');
      const color = await layout.evaluate((e) => getComputedStyle(e.shadowRoot!.querySelector('#panel')!).color);
      const [r, g, b] = color.match(/\d+/g)!.map(Number);
      expect(r + g + b, `Light text in dark mode: ${color}`).toBeGreaterThan(3 * 150);
    });
  });

  test('#249 Fullscreen mode and small screens', async ({ page }) => {
    await test.step('Click on the fullscreen mode button: only the map remains', async () => {
      await page.locator('girafe-map-2d button[tip="fullscreen-on"]').click();
      expect(await getState(page, 'interface.fullscreenMode')).toBe(true);
      await expect(page.locator('girafe-app')).toHaveClass(/fullscreen-mode/);
      await expect(page.locator('girafe-app > header')).toBeHidden();
      await expect(page.locator('#buttonbar')).toBeHidden();
      await expect(page.locator('girafe-lr-panel.panel-left')).toBeHidden();
      await expect(page.locator('girafe-map-2d #ol-map')).toBeVisible();
      await page.locator('girafe-map-2d button[tip="fullscreen-off"]').click();
      await expect(page.locator('girafe-app > header')).toBeVisible();
    });

    await test.step('Reduce the window size: the button bar collapses into a menu button', async () => {
      // Collapses on small heights
      await page.setViewportSize({ width: 1200, height: 600 });
      const toggle = page.locator('#buttonbar-toggle');
      await expect(toggle).toBeVisible();
      await expect(toolbarButton(page, 'drawing-panel')).toBeHidden();
      await toggle.click();
      await expect(toolbarButton(page, 'drawing-panel')).toBeVisible();
      await expect(toolbarButton(page, 'user-preferences-panel')).toBeVisible();
    });
  });

  test('#177 The on-boarding gives a contextual help', async ({ context }) => {
    const page = await openApp(context, { skipOnboarding: false });
    const popover = page.locator('.driver-popover');

    await test.step('The tour starts and highlights the theme selection', async () => {
      await expect(popover).toBeVisible();
      await expect(popover.locator('.driver-popover-title')).toHaveText('Theme selection');
      await expect(page.locator('[data-tour="theme-selection"]')).toHaveClass(/driver-active-element/);
    });

    await test.step('Next: the basemap selection is highlighted', async () => {
      await popover.locator('.driver-popover-next-btn').click();
      await expect(popover.locator('.driver-popover-title')).toHaveText('Basemap');
      await expect(page.locator('[data-tour="basemap-selection"]')).toHaveClass(/driver-active-element/);
    });

    await test.step('Next until the end of the tour', async () => {
      await popover.locator('.driver-popover-next-btn').click();
      await expect(popover.locator('.driver-popover-title')).not.toHaveText('Basemap');
      await popover.locator('.driver-popover-next-btn').click();
      await expect(popover).toBeHidden();
    });
  });

  test.describe('logged in', () => {
    // GeoGirafe logs in through its service worker
    test.use({ serviceWorkers: 'allow' });

    test('#197 User preferences saved in the backend', async ({ browser, context }) => {
      // Service of GeoMapFish
      const useServerSettings = (config: any) => {
        const backend = config.share.createUrl.replace('short/create', '');
        config.userdata = { source: 'server', getUrl: `${backend}user/settings`, postUrl: `${backend}user/settings` };
      };
      // The tour also saves to user/settings, and can't be closed (issue#229.md)
      const withoutOnboarding = (context: BrowserContext) =>
        patchJsonResponse(context, '**/static-frontend/config.desktop.json*', (config) => delete config.onboarding);
      const otherBrowser = await browser.newContext({
        ignoreHTTPSErrors: true,
        locale: 'en-US',
        viewport: { width: 1600, height: 900 }
      });
      const resetSettings = () => context.request.post('user/settings', { data: {} });
      let page: Page | undefined;
      try {
        await test.step('Log in, open the user preferences and change some options', async () => {
          await patchConfig(context, useServerSettings);
          await withoutOnboarding(context);
          page = await openApp(context);
          await loginWithForm(page);
          await resetSettings();
          await page.reload();
          await waitForApp(page);
          const saved = page.waitForResponse((r) => r.url().includes('user/settings') && r.request().method() === 'POST');
          await setSelectPreference(page, 'language', 'fr');
          expect((await saved).status()).toBe(200);
          const savedDarkMap = page.waitForResponse(
            (r) => r.url().includes('user/settings') && r.request().method() === 'POST'
          );
          await setSwitch(page.locator('girafe-user-preferences input#darkMapMode'));
          expect((await savedDarkMap).status()).toBe(200);
        });

        await test.step('Log in with the same account on another browser: the preferences are restored', async () => {
          await patchConfig(otherBrowser, useServerSettings);
          await withoutOnboarding(otherBrowser);
          const other = await openApp(otherBrowser);
          await loginWithForm(other);
          await expect(other.locator('girafe-theme-select button[tip="Theme selection"]')).toContainText('Thèmes');
          await expect.poll(() => getState(other, 'interface.darkMapMode')).toBe(true);
          await expect(other.locator('girafe-map-2d #ol-map')).toHaveClass(/darkmap/);
        });
      } finally {
        // Before the reset: open pages save their settings again when closed
        await otherBrowser.close();
        await page?.close();
        await resetSettings();
      }
    });
  });

  test('#198 Contact form with long state', async ({ page, context }) => {
    const drawnPoints: [number, number][] = [
      [DEMO.seedPoint[0] - 300, DEMO.seedPoint[1]],
      [DEMO.seedPoint[0], DEMO.seedPoint[1] + 300],
      [DEMO.seedPoint[0] + 300, DEMO.seedPoint[1]]
    ];
    // The contact is configured at install (setup/configure_front.py)
    await test.step('Activate layers, draw several features', async () => {
      await activateDemoLayers(page);
      await centerMap(page, DEMO.seedPoint, 2);
      await openPanel(page, 'drawing-panel');
      for (const coordinate of drawnPoints) {
        await page.locator('girafe-drawing button[tip="Point"]').click();
        await clickOnMap(page, coordinate);
      }
      await expect.poll(() => drawnFeatures(page)).toHaveLength(drawnPoints.length);
    });

    let shortUrl = '';
    await test.step('Open the contact form: the generated link is a short URL', async () => {
      await openPanel(page, 'contact-panel');
      const shortlink = page.locator('girafe-contact #shortlink');
      await expect(shortlink).toHaveValue(/\/s\/\w+$/, { timeout: 15_000 });
      shortUrl = await shortlink.inputValue();
    });

    await test.step('Open this link: the same map state is restored', async () => {
      const restored = await openApp(context, { path: shortUrl });
      await expect.poll(() => drawnFeatures(restored)).toHaveLength(drawnPoints.length);
      await expect(treeItem(restored, DEMO.layer)).toBeVisible();
      expect(await layerState(restored, DEMO.layer, 'active')).toBe(true);
    });
  });

  test('#202 Branding', async ({ page, context }) => {
    await test.step('Default configuration: the prototype banner is shown', async () => {
      await expect(page.locator('girafe-prototype-banner a')).toBeVisible();
    });

    let branded: Page;
    await test.step('Configured logo, title and banner: the header displays them', async () => {
      await patchConfig(context, {
        branding: {
          logo: 'images/logo/favicon_black.svg',
          appTitle: 'Test geoportal',
          showAppTitleInHeader: true,
          prototypeBanner: false
        }
      });
      branded = await openApp(context);
      await expect(branded.locator('girafe-header #logo')).toHaveAttribute('src', /favicon_black\.svg$/);
      await expect(branded.locator('girafe-header #app-title')).toHaveText('Test geoportal');
      await expect(branded.locator('girafe-prototype-banner a')).toBeHidden();
      await expect(branded.locator('girafe-oauth #login-btn > span')).toBeVisible();
    });

    await test.step('Reduce the window width: the app title and the login label are hidden', async () => {
      await branded.setViewportSize({ width: 900, height: 900 });
      await expect(branded.locator('girafe-header #app-title')).toBeHidden();
      await expect(branded.locator('girafe-oauth #login-btn > span')).toBeHidden();
      await expect(branded.locator('girafe-oauth #login-btn')).toBeVisible();
    });
  });

  test('#212 Optional components', async ({ context }) => {
    await patchConfig(context, (config) => {
      delete config.search;
      delete config.print;
      delete config.share;
      delete config.news;
    });
    const errors: string[] = [];
    const page = await openApp(context, { beforeGoto: (p) => collectErrors(p, errors) });

    await test.step('The corresponding buttons and fields are hidden', async () => {
      await expect(page.locator('girafe-search')).toBeHidden();
      await expect(page.locator('girafe-news-button')).toBeHidden();
      await expect(toolbarButton(page, 'print-panel')).toBeHidden();
      await expect(toolbarButton(page, 'share-panel')).toBeHidden();
      await expect(toolbarButton(page, 'drawing-panel')).toBeVisible();
    });

    await test.step('No error in the console about these components', async () => {
      expect(errors.filter((e) => /search|print|share|news/i.test(e))).toEqual([]);
    });

    await test.step('The related user preferences and help sections are not displayed', async () => {
      await setSelectPreference(page, 'language', 'en');
      await expect(page.locator('girafe-user-preferences #searchFillColor')).toHaveCount(0);
      await expect(page.locator('girafe-user-preferences #drawingFillColor')).toHaveCount(1);
      await toolbarButton(page, 'help').click();
      await expect(page.locator('girafe-help #themes-description')).toBeVisible();
      await expect(page.locator('girafe-help #search-description')).toBeHidden();
    });
  });

  test('#219 Feedback button', async ({ context }) => {
    const feedbacks: any[] = [];
    await context.route('**/test-feedback', async (route) => {
      feedbacks.push(route.request().postDataJSON());
      await route.fulfill({ json: { status: 'ok' } });
    });
    await patchConfig(context, (config) => {
      config.feedback = {
        url: config.share.createUrl.replace('short/create', 'test-feedback'),
        method: 'POST',
        components: [{ name: 'basemap', question: 'Do you like the basemap selector?', placement: 'top-right', margins: '' }]
      };
    });
    const page = await openApp(context);
    const feedback = page.locator('girafe-basemap girafe-feedback-button');

    await test.step('Click the feedback button: a popup with a text and thumbs up / down buttons is displayed', async () => {
      await feedback.locator('#feedback-button').click();
      const popup = feedback.locator('#feedback-popup');
      await expect(popup).toBeVisible();
      await expect(popup).toContainText('Do you like the basemap selector?');
      await expect(popup.locator('button[tip="feedback-positive"]')).toBeVisible();
      await expect(popup.locator('button[tip="feedback-negative"]')).toBeVisible();
    });

    await test.step('Give a positive feedback: it is sent to the feedback service', async () => {
      await feedback.locator('button[tip="feedback-positive"]').click();
      await expect.poll(() => feedbacks).toEqual([{ componentName: 'basemap', result: 'positive' }]);
      await expect(feedback.locator('#thankyou-popup')).toBeVisible();
    });
  });

  test('#229 Onboarding restart', async ({ context }) => {
    const popover = (p: Page) => p.locator('.driver-popover');

    await test.step('Close the onboarding tour, close the tab, reopen the application: the tour does not start again', async () => {
      const first = await openApp(context, { skipOnboarding: false });
      await expect(popover(first).first()).toBeVisible();
      await first.waitForTimeout(2000);
      await expect(popover(first), 'The tour is started only once').toHaveCount(1);
      await first.locator('.driver-popover-close-btn').click();
      await expect(popover(first)).toBeHidden();
      await first.close();
      const second = await openApp(context, { skipOnboarding: false });
      await second.waitForTimeout(2000);
      await expect(popover(second)).toBeHidden();

      await test.step('Open the help panel and click on the onboarding link: the tour starts again', async () => {
        await toolbarButton(second, 'help').click();
        await second.locator('girafe-help button[i18n="help-onboarding-link"]').click();
        await expect(popover(second)).toBeVisible();
        await expect(popover(second).locator('.driver-popover-title')).toHaveText('Theme selection');
      });
    });
  });
});

test.describe('User interface (browser in German)', () => {
  test.use({ locale: 'de-CH' });

  test('#206 Language detection', async ({ page }) => {
    const themesButton = page.locator('girafe-theme-select button[tip="Theme selection"]');

    await test.step('Browser language German: the application starts in German', async () => {
      await expect(themesButton).toContainText('Themen');
    });

    await test.step('Choose a language explicitly in the user preferences: it overrides the browser language', async () => {
      await setSelectPreference(page, 'language', 'fr');
      await expect(themesButton).toContainText('Thèmes');
    });

    await test.step('Choose "Browser or application default": the browser language is used again', async () => {
      await page.locator('girafe-user-preferences select#language').selectOption({ index: 0 });
      await expect(themesButton).toContainText('Themen');
    });
  });
});
