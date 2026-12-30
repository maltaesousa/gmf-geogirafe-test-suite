import { chromium, devices } from '@playwright/test';
import { test, expect, openApp, skipOnboardingTour } from './support/fixtures';
import { activeBasemapNames, boundingBox, DEMO, getState, patchConfig, patchTreeItem } from './support/helpers';
import { layerState, treeNames } from './support/layertree';
import { BROWSER_ARGS } from './support/localhost-dns';

// Without defaultBrowserType, to stay on Chromium
const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7'];
test.use({ ...pixel7, locale: 'en-US' });

test.describe('Mobile', () => {
  test('#245 Mobile redirection', async ({ context }) => {
    await test.step('Open the desktop URL on a mobile device: the user is redirected to the mobile interface', async () => {
      const page = await context.newPage();
      await skipOnboardingTour(page);
      await page.goto('');
      await page.waitForURL(/\/mobile/);
      await expect(page.locator('girafe-display-menu-button-mobile')).toBeVisible({ timeout: 30_000 });
    });

    await test.step('Add no_redirect=true: the desktop interface is kept', async () => {
      const page = await openApp(context, { path: '?no_redirect=true' });
      expect(new URL(page.url()).pathname).toBe('/');
      await expect(page.locator('girafe-tree-view')).toBeAttached();
      await expect(page.locator('girafe-display-menu-button-mobile')).toHaveCount(0);
    });
  });

  test('#246 Share on mobile', async ({ context }) => {
    // Records navigator.share calls
    await context.addInitScript(() => {
      (window as any).__shared = [];
      (navigator as any).share = async (data: ShareData) => {
        (window as any).__shared.push(data);
      };
    });
    const shortUrls: string[] = [];
    context.on('response', async (response) => {
      if (response.url().includes('short/create') && response.ok()) {
        shortUrls.push((await response.json()).short_url);
      }
    });
    const page = await openApp(context, { path: 'mobile' });

    await test.step('Open the share panel on the mobile interface: a short link is generated', async () => {
      await page.locator('button[tip="Display menu"]').click();
      await page.locator('girafe-menu-mobile-share-button .menu-item').click();
      await expect.poll(() => shortUrls.length).toBeGreaterThan(0);
      expect(shortUrls.at(-1)).toMatch(/\/s\/\w+$/);
      await expect(page.locator('girafe-share-mobile #title')).toBeVisible();
      await expect(page.locator('girafe-share-mobile img.qrcode')).toBeVisible();
    });

    await test.step('Click on the share button: the OS share dialog is displayed', async () => {
      await page.locator('girafe-share-mobile button', { has: page.locator('img[alt="share-native"]') }).click();
      await expect.poll(() => page.evaluate(() => (window as any).__shared.length)).toBe(1);
      const shared = await page.evaluate(() => (window as any).__shared[0]);
      expect(shared.url).toBe(shortUrls.at(-1));
    });
  });

  test('#247 PWA: the application can be installed', async ({ baseURL }, testInfo) => {
    // The default headless shell never reports installability errors, and an incognito context can't install
    const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'), {
      ...pixel7,
      channel: 'chromium',
      baseURL,
      locale: 'en-US',
      ignoreHTTPSErrors: true,
      serviceWorkers: 'allow',
      args: BROWSER_ARGS
    });
    try {
      const page = await openApp(context, { path: 'mobile' });
      const cdp = await context.newCDPSession(page);
      const { url: manifestUrl, data } = await cdp.send('Page.getAppManifest');
      const manifest: { name: string; display: string; start_url: string; icons: { src: string; sizes: string }[] } = JSON.parse(data!);

      await test.step('The browser can install the application', async () => {
        expect((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors).toEqual([]);
        expect(manifest).toMatchObject({ name: 'GeoGirafe', display: 'fullscreen' });
      });

      await test.step('The icons have the size of the manifest', async () => {
        const sizes = await page.evaluate(
          (urls: string[]) =>
            Promise.all(
              urls.map(async (url) => {
                const image = new Image();
                image.src = url;
                await image.decode();
                return `${image.naturalWidth}x${image.naturalHeight}`;
              })
            ),
          manifest.icons.map((icon) => new URL(icon.src, manifestUrl).href)
        );
        expect(sizes).toEqual(manifest.icons.map((icon) => icon.sizes));
      });

      await test.step('The service worker is active', async () => {
        await expect
          .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.active?.state))
          .toBe('activated');
      });

      await test.step('The start page of the installed application is the mobile interface, with the default theme', async () => {
        const installed = await openApp(context, { path: new URL(manifest.start_url, manifestUrl).href });
        await expect(installed.locator('girafe-display-menu-button-mobile')).toBeVisible();
        await expect.poll(() => treeNames(installed)).toContain(DEMO.theme);
      });
    } finally {
      await context.close();
    }
  });

  test('#248 Mobile themes selector and layers', async ({ context }) => {
    await patchTreeItem(context, DEMO.layer, { metadata: { legend: true, metadataUrl: 'https://doc.geogirafe.org/' } });
    const page = await openApp(context, { path: 'mobile' });
    const themes = page.locator('girafe-theme-select');

    await test.step('Open the themes selector: the tabs are displayed, the panel opens half screen', async () => {
      await page.locator('button[tip="Theme selection"]').click();
      for (const tab of ['Themes', 'My selection', 'Basemaps']) {
        await expect(themes.locator('button.gg-tab', { hasText: tab })).toBeVisible();
      }
      expect(await getState(page, 'interface.swipeupPanelMode')).toBe('half');
      // The tabs are in the middle of the screen
      const viewport = page.viewportSize()!;
      const tabsTop = async () => (await boundingBox(themes.locator('button.gg-tab').first())).y / viewport.height;
      // Once the opening animation is finished
      await expect.poll(tabsTop).toBeLessThan(0.7);
      expect(await tabsTop()).toBeGreaterThan(0.3);
    });

    await test.step('On a layer: opacity, swiper, legend and info are available', async () => {
      await themes.locator('girafe-layer button', { hasText: DEMO.layer }).click();
      await themes.locator('button.gg-tab', { hasText: 'My selection' }).click();
      const layer = themes.locator('girafe-layer-selected', { hasText: DEMO.layer }).first();
      await expect(layer).toBeVisible();
      const opacity = layer.locator('input.gg-range[aria-label="Opacity"]');
      await expect(opacity).toBeVisible();
      await opacity.fill('10');
      await expect.poll(() => layerState(page, DEMO.layer, 'opacity')).toBe(0.5);
      await layer.locator('img[alt="Swipe layer to the left"]').click();
      await expect.poll(() => layerState(page, DEMO.layer, 'swiped')).toBe('left');
      await expect(page.locator('girafe-map-2d button[tip="Hide Swiper"]')).toBeVisible();
      await expect(layer.locator('a.tool img[src*="legend"]'), 'Legend').toBeVisible();
      await expect(layer.locator('a.tool img[src*="info"]'), 'Info (metadata)').toBeVisible();
    });

    await test.step('Search for a layer: it is added to the layer tree', async () => {
      // No button to remove all the layers on mobile
      await page.evaluate(() => {
        (document as any).geogirafe.state.layers.layersList = [];
      });
      await expect.poll(() => treeNames(page)).toEqual([]);
      await page.locator('girafe-swipe-up-panel img.close-button').dispatchEvent('pointerdown');
      // Messages are displayed over the search results
      for (const close of await page.locator('girafe-infobox button[tip="Close message"]').all()) {
        await close.click();
      }
      // Search entry without geometry, with an add_group action
      await page.locator('girafe-search input#search').fill(`Group ${DEMO.group}`);
      await page.locator('girafe-search .result', { hasText: `Group ${DEMO.group}` }).first().click();
      await expect.poll(() => treeNames(page)).toContain(DEMO.layer);
      await page.locator('button[tip="Theme selection"]').click();
      await themes.locator('button.gg-tab', { hasText: 'My selection' }).click();
      await expect(themes.locator('girafe-layer-selected', { hasText: DEMO.layer }).first()).toBeVisible();
    });
  });

  test.describe('offline', () => {
    test.use({ serviceWorkers: 'allow' });
    test('#186 Offline mode with WMTS (without the APK)', async ({ context }) => {
      await patchConfig(context, { basemaps: { defaultBasemap: DEMO.opacityBasemap } });
      const page = await openApp(context, { path: 'mobile' });
      await expect.poll(() => activeBasemapNames(page)).toEqual([DEMO.opacityBasemap]);
      const offline = page.locator('girafe-offline');
      page.on('dialog', (dialog) => dialog.accept());

      await test.step('Download the WMTS tiles of the map', async () => {
        await page.locator('button[tip="Display menu"]').click();
        await page.locator('girafe-menu-mobile-offline-button .menu-item').click();
        await expect(offline.locator('#offline-data-counter')).toHaveText('0.00 MB');
        await offline.locator('#download-button').click();
        await expect(offline.locator('#offline-data-counter')).not.toHaveText('0.00 MB', { timeout: 30_000 });
      });

      // Tile of a lower zoom level, downloaded but never displayed
      const fetchTile = (column = 0) =>
        page.evaluate(async (dx) => {
          const map = (document as any).geogirafe.context.mapManager.getMap();
          const source = map
            .getAllLayers()
            .map((layer: any) => layer.getSource())
            .find((s: any) => s?.getMatrixSet);
          const grid = source.getTileGrid();
          const [z, x, y] = grid.getTileCoordForCoordAndZ(
            map.getView().getCenter(),
            grid.getZForResolution(map.getView().getResolution()) - 3
          );
          const url = source.getTileUrlFunction()([z, x + dx, y], devicePixelRatio, source.getProjection());
          const response = await fetch(url, { cache: 'no-store' });
          // GeoGirafe answers 204 for a tile which wasn't downloaded
          return { status: response.status, size: (await response.blob()).size };
        }, column);

      await test.step('Without network: the user is informed, only the downloaded tiles are available', async () => {
        // The first 300 requests, tiles included, are also in the cache of the application
        await page.evaluate(() => caches.delete('pages'));
        await context.setOffline(true);
        await expect(offline.getByText('You are offline')).toBeVisible();
        const tile = await fetchTile();
        expect(tile.status).toBe(200);
        expect(tile.size).toBeGreaterThan(0);
        expect((await fetchTile(3)).status).toBe(204);
      });

      await test.step('Remove the downloaded data: the tiles are not available anymore', async () => {
        await offline.locator('#remove-button').dispatchEvent('pointerup');
        await expect(offline.locator('#offline-data-counter')).toHaveText('0.00 MB');
        expect((await fetchTile()).status).toBe(204);
      });
    });
  });
});
