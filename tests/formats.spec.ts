import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { boundingBox, centerMap, DEMO, screenshotPixels, waitForMapRendered } from './support/helpers';
import { activateLayer, chooseTheme, deactivateLayer, expandGroup } from './support/layertree';

/** Part of grey pixels in the centre of the map, and their number of different values */
async function greyPixels(page: Page) {
  await waitForMapRendered(page, 15_000);
  const { x, y, width, height } = await boundingBox(page.locator('girafe-map-2d').first());
  const clip = { x: x + width / 2 - 150, y: y + height / 2 - 150, width: 300, height: 300 };
  const rgb = await screenshotPixels(page, await page.screenshot({ clip }));
  const greys = rgb.filter((red, i) => i % 3 === 0 && red === rgb[i + 1] && red === rgb[i + 2]);
  return { part: greys.length / (rgb.length / 3), values: new Set(greys).size };
}

/** The shaded model is only in grey, unlike OpenStreetMap */
async function expectCogDisplayed(page: Page) {
  await expect(async () => {
    const { part, values } = await greyPixels(page);
    expect(part).toBeGreaterThan(0.99);
    expect(values, 'not a uniform image').toBeGreaterThan(50);
  }).toPass({ timeout: 30_000 });
}

test.describe('Formats', () => {
  test('#183 COG layer', async ({ page }) => {
    const statuses: number[] = [];
    page.on('response', (response) => {
      if (response.url().endsWith('.cog.tif')) {
        statuses.push(response.status());
      }
    });
    await chooseTheme(page, DEMO.cog.theme);
    await expandGroup(page, DEMO.cog.group);
    await centerMap(page, DEMO.seedPoint, 2);
    expect((await greyPixels(page)).part).toBeLessThan(0.5);

    await test.step('Activate the layer: the image is displayed on the map', async () => {
      await activateLayer(page, DEMO.cog.layer);
      await expectCogDisplayed(page);
    });

    await test.step('Zoom out: the image is still displayed, from the overviews of the file', async () => {
      await centerMap(page, DEMO.seedPoint, 50);
      await expectCogDisplayed(page);
    });

    await test.step('Only parts of the file are read', async () => {
      expect(statuses.length).toBeGreaterThan(0);
      expect(statuses.every((status) => status === 206)).toBe(true);
    });

    await test.step('Deactivate the layer: the image is removed', async () => {
      await centerMap(page, DEMO.seedPoint, 2);
      await deactivateLayer(page, DEMO.cog.layer);
      await expect.poll(async () => (await greyPixels(page)).part).toBeLessThan(0.5);
    });
  });
});
