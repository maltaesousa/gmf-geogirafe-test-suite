import type { Page } from '@playwright/test';
import { test, expect, openApp } from './support/fixtures';
import { boundingBox, centerMap, clickOnMap, DEMO, openPanel, screenshotPixels, waitForMapRendered } from './support/helpers';
import {
  DIRECTION_COLORS,
  mockGoogleStreetView,
  mockMapillary,
  Photo,
  showStreetView,
  streetViewHeading,
  streetViewMarker
} from './support/streetview';

const [LON, LAT] = DEMO.seedPointWgs84;
/** ~5 m and ~30 m from the seed point */
const CLOSE: Photo = { id: '1001', lonLat: [LON + 0.00006, LAT] };
const FAR: Photo = { id: '1002', lonLat: [LON + 0.0004, LAT] };

async function clickSeedPoint(page: Page) {
  await centerMap(page, DEMO.seedPoint, 0.5);
  await clickOnMap(page, DEMO.seedPoint);
}

async function expectMarkerOnClosePhoto(page: Page) {
  await expect.poll(async () => (await streetViewMarker(page))?.position[0]).toBeGreaterThan(DEMO.seedPoint[0] + 3);
  const { position } = (await streetViewMarker(page))!;
  expect(position[0]).toBeLessThan(DEMO.seedPoint[0] + 7);
  expect(Math.abs(position[1] - DEMO.seedPoint[1])).toBeLessThan(2);
}

const noFootageMessage = (page: Page) => page.getByText('No StreetView footage was found near this location');

test.describe('Streetview', () => {
  test('#118 Mapillary', async ({ context }) => {
    let photos = [FAR, CLOSE];
    const searches = await mockMapillary(context, () => photos);
    const page = await openApp(context);
    const panel = page.locator('girafe-streetview-mapillary');
    const viewer = panel.locator('#viewer');

    /** Color in the middle of the photo */
    const photoColor = async () => {
      const box = await boundingBox(viewer);
      const clip = { x: box.x + box.width / 2, y: box.y + box.height / 2, width: 1, height: 1 };
      return (await screenshotPixels(page, await page.screenshot({ clip }))).slice(0, 3).map((value) => (value > 127 ? 255 : 0));
    };

    await test.step('Open the Mapillary panel next to the map: the user is asked to click on the map', async () => {
      await showStreetView(page, 'mapillary');
      await expect(panel.getByText('Click on the map to display the StreetView at this location')).toBeVisible();
    });

    await test.step('Click on the map: the closest photo is displayed, with its position on the map', async () => {
      await clickSeedPoint(page);
      await expect(viewer).toBeVisible();
      await expectMarkerOnClosePhoto(page);
      expect(searches[0].get('access_token')).toBe('fake-token');
      expect(Number(searches[0].get('lng'))).toBeCloseTo(LON, 4);
      expect(Number(searches[0].get('lat'))).toBeCloseTo(LAT, 4);
      await expect.poll(photoColor).toEqual(DIRECTION_COLORS.north);
    });

    await test.step('Turn the view to the east: the marker follows', async () => {
      const box = await boundingBox(viewer);
      const y = box.y + box.height / 2;
      const heading = async () => (await streetViewHeading(page, 'mapillary')) ?? 0;
      let x = box.x + box.width * 0.9;
      await page.mouse.move(x, y);
      await page.mouse.down();
      // The angle of a drag depends on the rendering speed: drag slowly until the east (45° to 135°) is in the middle
      while ((await heading()) < 55 && x > box.x + 10) {
        x -= 10;
        await page.mouse.move(x, y);
        await page.waitForTimeout(50);
      }
      await page.mouse.up();
      expect(await heading()).toBeGreaterThanOrEqual(55);
      await expect.poll(photoColor).toEqual(DIRECTION_COLORS.east);
      await expect
        .poll(async () => (await streetViewMarker(page))!.rotation - (await streetViewHeading(page, 'mapillary'))!)
        .toBeCloseTo(0, 3);
    });

    await test.step('Click where there is no photo: a message is displayed', async () => {
      photos = [];
      await clickOnMap(page, [DEMO.seedPoint[0] - 50, DEMO.seedPoint[1] - 50]);
      await expect(noFootageMessage(page)).toBeVisible();
    });
  });

  test('#165 Google Street View', async ({ context }) => {
    const loadings = await mockGoogleStreetView(context, [FAR, CLOSE]);
    const page = await openApp(context);
    const viewer = page.locator('girafe-streetview-google #viewer');

    await test.step('Open the Google Street View panel: its library is loaded with the key', async () => {
      expect(loadings).toHaveLength(0);
      await showStreetView(page, 'google');
      await expect.poll(() => loadings.map((params) => params.get('key'))).toEqual(['fake-key']);
    });

    await test.step('Click on the map: the closest panorama is displayed, with its position on the map', async () => {
      await clickSeedPoint(page);
      await expect(viewer).toHaveText(CLOSE.id);
      await expect(viewer).toBeVisible();
      await expectMarkerOnClosePhoto(page);
      expect((await streetViewMarker(page))!.rotation).toBe(0);
    });

    await test.step('Turn the view: the marker follows', async () => {
      await viewer.click();
      await expect.poll(async () => (await streetViewMarker(page))!.rotation).toBeCloseTo(90, 3);
    });

    await test.step('Click where there is no panorama: a message is displayed', async () => {
      await waitForMapRendered(page);
      await centerMap(page, [DEMO.seedPoint[0] - 500, DEMO.seedPoint[1]]);
      await clickOnMap(page, [DEMO.seedPoint[0] - 500, DEMO.seedPoint[1]]);
      await expect(noFootageMessage(page)).toBeVisible();
    });
  });

  test('Providers without key are not available', async ({ page }) => {
    await openPanel(page, 'layout-panel');
    const options = page.locator('girafe-layout select.cell-select option');
    await expect(options.filter({ hasText: '3D Map' })).toHaveCount(1);
    await expect(options.filter({ hasText: /Mapillary|Google/ })).toHaveCount(0);
  });
});
