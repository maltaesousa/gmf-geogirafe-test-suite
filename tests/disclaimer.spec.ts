import { test, expect } from './support/fixtures';
import type { Page } from '@playwright/test';
import { DEMO, waitForMapRendered } from './support/helpers';
import { activateLayer, chooseTheme, deactivateLayer, expandGroup, layerState } from './support/layertree';

function disclaimer(page: Page, text = DEMO.privateLayerDisclaimer) {
  return page.locator('girafe-infobox .content > div', { hasText: text });
}

test.describe('Disclaimer', () => {
  test('#36 Disclaimer of a theme, with a link', async ({ page }) => {
    const { theme, group, layers, themeText, link } = DEMO.disclaimer;
    await expect(disclaimer(page, themeText)).toHaveCount(0);

    await test.step('Select the theme and activate a layer: the disclaimer appears', async () => {
      await chooseTheme(page, theme);
      await expandGroup(page, group);
      await activateLayer(page, layers[0]);
      await expect(disclaimer(page, themeText)).toBeVisible();
    });

    await test.step('The link is clickable', async () => {
      const anchor = disclaimer(page, themeText).locator('a');
      await expect(anchor).toHaveAttribute('href', link);
      await expect(anchor).toHaveAttribute('target', '_blank');
      await page.context().route(link, (route) => route.fulfill({ contentType: 'text/html', body: '' }));
      const popup = page.waitForEvent('popup');
      await anchor.click();
      expect((await popup).url()).toBe(link);
    });
  });

  test('#191 Disclaimer of a partially activated group', async ({ page }) => {
    const { theme, group, layers, groupText } = DEMO.disclaimer;
    await chooseTheme(page, theme);
    await expandGroup(page, group);
    await expect(disclaimer(page, groupText)).toHaveCount(0);

    await test.step('Activate one layer of the group: the disclaimer appears', async () => {
      await activateLayer(page, layers[0]);
      await expect.poll(() => layerState(page, group, 'activeState')).toBe('semi');
      await expect(disclaimer(page, groupText)).toBeVisible();
    });

    await test.step('Activate the whole group: the disclaimer stays, once', async () => {
      await activateLayer(page, layers[1]);
      await expect.poll(() => layerState(page, group, 'activeState')).toBe('on');
      await expect(disclaimer(page, groupText)).toHaveCount(1);
    });

    await test.step('Deactivate the layers one by one: the disclaimer disappears with the last one', async () => {
      await deactivateLayer(page, layers[0]);
      await expect(disclaimer(page, groupText)).toBeVisible();
      await deactivateLayer(page, layers[1]);
      await expect(disclaimer(page, groupText)).toHaveCount(0);
    });
  });
});

// Only demo_private (role_admin) has the disclaimer, not demo_mapserver (public, same group)
test.describe('Disclaimer of a private layer', () => {
  test.use({ loggedIn: true });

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
      // Drawn after the disclaimer
      await waitForMapRendered(page);
      await expect(disclaimer(page)).toHaveCount(0);
    });

    await test.step('Activate the layer with a disclaimer: the disclaimer appears', async () => {
      await activateLayer(page, DEMO.privateLayer);
      await expect(disclaimer(page)).toBeVisible();
    });
  });
});
