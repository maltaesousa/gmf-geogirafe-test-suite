import { test, expect } from './support/fixtures';
import type { Page } from '@playwright/test';
import { mapScreenshot, expectImagesToDiffer } from './support/helpers';

async function selectBasemap(page: Page, name: string) {
  await page.locator('girafe-basemap button[tip="Select basemap"]').click();
  await page.locator(`girafe-basemap #container button:has(span[i18n="${name}"])`).click();
}

async function activeBasemapNames(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Object.values<any>((document as any).geogirafe.state.activeBasemaps ?? {}).map((b) => b.name)
  );
}

/** Number of non transparent pixels drawn by the layers of the map */
async function drawnPixels(page: Page): Promise<number> {
  return page.evaluate(() => {
    let count = 0;
    for (const canvas of document.querySelector('girafe-map-2d')!.shadowRoot!.querySelectorAll<HTMLCanvasElement>(
      '.ol-layer canvas'
    )) {
      const data = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
      for (let i = 3; i < data.length; i += 4 * 16) {
        if (data[i] > 0) {
          count++;
        }
      }
    }
    return count;
  });
}

test.describe('Backgroundlayer selector', () => {
  test('#16 Background layers selection', async ({ page }) => {
    await test.step('Open the desktop application: the default background is displayed', async () => {
      expect(await activeBasemapNames(page)).toEqual(['OpenStreetMap']);
    });

    await test.step('Select another background: the background changes', async () => {
      const before = await mapScreenshot(page);
      await selectBasemap(page, 'Empty');
      await expect.poll(() => activeBasemapNames(page)).toEqual(['Empty']);
      expectImagesToDiffer(before, await mapScreenshot(page), 'The map background has changed');
    });

    await test.step('Select the first background again', async () => {
      await selectBasemap(page, 'OpenStreetMap');
      await expect.poll(() => activeBasemapNames(page)).toEqual(['OpenStreetMap']);
    });
  });

  test('#17 Select the blank layer: blank background', async ({ page }) => {
    await test.step('Select the Blank background', async () => {
      await selectBasemap(page, 'Empty');
      await expect.poll(() => activeBasemapNames(page)).toEqual(['Empty']);
    });

    await test.step('Without any active layer, nothing is drawn on the map', async () => {
      await mapScreenshot(page);
      await expect.poll(() => drawnPixels(page)).toBe(0);
    });
  });
});
