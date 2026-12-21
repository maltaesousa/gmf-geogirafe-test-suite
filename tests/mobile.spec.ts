import { BrowserContext, devices, Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { baseURL } from '../playwright.config';
import { DEMO, findTreeItems, patchThemes, waitForMapRendered } from './support/helpers';
import { isLayerActive, layerProperty } from './support/ui';

// Mobile device emulation, with Chromium
const { defaultBrowserType: _browser, ...pixel7 } = devices['Pixel 7'];
test.use({ ...pixel7, locale: 'en-US' });

/** Opens a page of the application, the onboarding tour marked as done for the desktop and mobile interfaces */
async function openPage(context: BrowserContext, path: string): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript((url) => {
    for (const key of [url, `${url}mobile`]) {
      window.localStorage.setItem(key, JSON.stringify({ onboardingTourAlreadyDone: 'true' }));
    }
  }, baseURL);
  await page.goto(path);
  return page;
}

async function openMobile(context: BrowserContext): Promise<Page> {
  const page = await openPage(context, 'mobile');
  await page.locator('div#splash-screen').waitFor({ state: 'detached', timeout: 30_000 });
  await waitForMapRendered(page);
  return page;
}

test.describe('Mobile', () => {
  test('#245 Mobile redirection', async ({ context }) => {
    await test.step('Open the desktop URL on a mobile device: the user is redirected to the mobile interface', async () => {
      const page = await openPage(context, '');
      await page.waitForURL(/\/mobile/);
      await expect(page.locator('girafe-display-menu-button-mobile')).toBeVisible({ timeout: 30_000 });
    });

    await test.step('Add no_redirect=true: the desktop interface is kept', async () => {
      const page = await openPage(context, '?no_redirect=true');
      await page.locator('div#splash-screen').waitFor({ state: 'detached', timeout: 30_000 });
      expect(new URL(page.url()).pathname).toBe('/');
      await expect(page.locator('girafe-tree-view')).toBeAttached();
      await expect(page.locator('girafe-display-menu-button-mobile')).toHaveCount(0);
    });
  });

  test('#246 Share on mobile', async ({ context }) => {
    // Records the calls to the OS share dialog (navigator.share)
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
    const page = await openMobile(context);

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

  test('#248 Mobile themes selector and layers', async ({ context }) => {
    test.info().annotations.push({
      type: 'data',
      description: `legend and metadataUrl metadata added on ${DEMO.layer} (not in the demo data)`
    });
    await patchThemes(context, (themes) => {
      for (const layer of findTreeItems(themes, DEMO.layer)) {
        layer.metadata = { ...layer.metadata, legend: true, metadataUrl: 'https://doc.geogirafe.org/' };
      }
    });
    const page = await openMobile(context);
    const themes = page.locator('girafe-theme-select');

    await test.step('Open the themes selector: the tabs are displayed, the panel opens half screen', async () => {
      await page.locator('button[tip="Theme selection"]').click();
      for (const tab of ['Themes', 'My selection', 'Basemaps']) {
        await expect(themes.locator('button.gg-tab', { hasText: tab })).toBeVisible();
      }
      expect(await page.evaluate(() => (document as any).geogirafe.state.interface.swipeupPanelMode)).toBe('half');
      // The top of the panel content (the tabs) is in the middle of the screen
      const viewport = page.viewportSize()!;
      const tabsTop = async () => (await themes.locator('button.gg-tab').first().boundingBox())!.y / viewport.height;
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
      await expect.poll(() => layerProperty(page, DEMO.layer, 'opacity')).toBe(0.5);
      await layer.locator('img[alt="Swipe layer to the left"]').click();
      await expect.poll(() => layerProperty(page, DEMO.layer, 'swiped')).toBe('left');
      await expect(page.locator('girafe-map-2d button[tip="Hide Swiper"]')).toBeVisible();
      await expect(layer.locator('a.tool img[src*="legend"]'), 'Legend').toBeVisible();
      await expect(layer.locator('a.tool img[src*="info"]'), 'Info (metadata)').toBeVisible();
    });

    await test.step('Search for a layer: it is added to the layer tree', async () => {
      // Start from an empty selection (there is no button to remove all the layers on mobile)
      await page.evaluate(() => {
        (document as any).geogirafe.state.layers.layersList = [];
      });
      await expect.poll(() => layerProperty(page, DEMO.layer, 'name')).toBeUndefined();
      await page.locator('girafe-swipe-up-panel img.close-button').dispatchEvent('pointerdown');
      // Close the messages (e.g. the edit service error, see Editing #188), they are displayed over the search results
      for (const close of await page.locator('girafe-infobox button[tip="Close message"]').all()) {
        await close.click();
      }
      // Search entry without geometry, with the action add_group demo_edit_layers (see data/gmf_theme.sql)
      await page.locator('girafe-search input#search').fill(`Group ${DEMO.group}`);
      await page.locator('girafe-search .result', { hasText: `Group ${DEMO.group}` }).first().click();
      await expect.poll(() => layerProperty(page, DEMO.layer, 'name')).toBe(DEMO.layer);
      await page.locator('button[tip="Theme selection"]').click();
      await themes.locator('button.gg-tab', { hasText: 'My selection' }).click();
      await expect(themes.locator('girafe-layer-selected', { hasText: DEMO.layer }).first()).toBeVisible();
    });
  });
});
