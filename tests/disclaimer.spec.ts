import { test, expect } from './support/fixtures';
import type { Page } from '@playwright/test';
import { DEMO } from './support/helpers';
import { baseURL } from '../playwright.config';
import { activateLayer, basicAuthInBrowser, deactivateLayer, expandGroup, reloadApp } from './support/layertree';

// demo_private (only for role_admin) has the disclaimer metadata, demo_mapserver (public, same group) has none
test.use({ loggedIn: true });
test.beforeEach(async ({ context, page }) => {
  await basicAuthInBrowser(context, baseURL);
  await reloadApp(page);
});

function disclaimer(page: Page) {
  return page.locator('girafe-infobox .content > div', { hasText: DEMO.privateLayerDisclaimer });
}

test.describe('Disclaimer', () => {
  test('#34 Disclaimer of a layer appears and disappears', async ({ page }) => {
    await expandGroup(page, DEMO.mixedGroup);

    await test.step('Activate the layer: the disclaimer appears', async () => {
      await activateLayer(page, DEMO.privateLayer);
      await expect(disclaimer(page)).toBeVisible();
    });

    await test.step('Close the disclaimer', async () => {
      await disclaimer(page).locator('button[tip="Close message"]').click();
      await expect(disclaimer(page)).toHaveCount(0);
    });

    await test.step('Deselect and select the layers again: the disclaimer appears', async () => {
      await deactivateLayer(page, DEMO.privateLayer);
      await activateLayer(page, DEMO.mapserverLayer);
      await activateLayer(page, DEMO.privateLayer);
      await expect(disclaimer(page)).toBeVisible();
    });

    await test.step('Deactivate all the layers: the disclaimer disappears', async () => {
      await deactivateLayer(page, DEMO.mapserverLayer);
      await deactivateLayer(page, DEMO.privateLayer);
      await expect(disclaimer(page)).toHaveCount(0);
    });
  });

  test('#35 Disclaimer only for the layers having one', async ({ page }) => {
    await expandGroup(page, DEMO.mixedGroup);

    await test.step('Activate a layer without disclaimer: no disclaimer appears', async () => {
      await activateLayer(page, DEMO.mapserverLayer);
      await page.waitForTimeout(1000);
      await expect(disclaimer(page)).toHaveCount(0);
    });

    await test.step('Activate the layer with a disclaimer: the disclaimer appears', async () => {
      await activateLayer(page, DEMO.privateLayer);
      await expect(disclaimer(page)).toBeVisible();
    });
  });
});
