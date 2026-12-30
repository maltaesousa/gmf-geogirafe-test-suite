import { Page } from '@playwright/test';
import { test, expect, openApp } from './support/fixtures';
import { boundingBox, DEMO, getView, mapCoordinateToPagePixel, patchConfig, waitForMapRendered } from './support/helpers';
import { setSelectPreference } from './support/ui';

const contextMenu = (page: Page) => page.locator('.map-info-contextmenu').first();

/** Parses "E 2,558,000.41 / N 1,210,997.52" */
function parseCoordinateLabel(label: string): [number, number] {
  const match = label.match(/E\s*([\d,.-]+)\s*\/\s*N\s*([\d,.-]+)/);
  expect(match, `Coordinate label "${label}"`).not.toBeNull();
  return [Number(match![1].replace(/,/g, '')), Number(match![2].replace(/,/g, ''))];
}

test.describe('Mouse informations', () => {
  test('#119 Infobar and settings', async ({ page }) => {
    const scale = page.locator('girafe-scale select');
    const coordinates = page.locator('girafe-coordinate label');

    await test.step('Be able to see the infobar', async () => {
      await expect(scale).toBeVisible();
    });

    await test.step('See the scale', async () => {
      await expect(scale.locator('option:checked')).toHaveText(/1:[\d,']+/);
    });

    await test.step('Change the scale: the map zooms on the new scale', async () => {
      const before = await getView(page);
      await scale.selectOption({ label: '1:10,000' });
      await expect.poll(async () => (await getView(page)).resolution).toBeLessThan(before.resolution);
      await expect(scale.locator('option:checked')).toHaveText('1:10,000');
      const resolution = (await getView(page)).resolution;
      // 1:10,000 at 96 DPI
      expect(resolution).toBeCloseTo(10_000 * (0.0254 / 96), 2);
    });

    await test.step('See the mouse coordinates', async () => {
      const { x, y } = await mapCoordinateToPagePixel(page, DEMO.seedPoint);
      await page.mouse.move(x, y);
      await expect(coordinates).toBeVisible();
      const [east, north] = parseCoordinateLabel((await coordinates.textContent())!);
      expect(east).toBeCloseTo(DEMO.seedPoint[0], -1);
      expect(north).toBeCloseTo(DEMO.seedPoint[1], -1);
    });

    await test.step('Change the projection: the mouse coordinates use the new projection', async () => {
      await setSelectPreference(page, 'projection', 'WGS84');
      await expect
        .poll(() =>
          page.evaluate(() =>
            (document as any).geogirafe.context.mapManager.getMap().getView().getProjection().getCode()
          )
        )
        .toBe('EPSG:4326');
      await waitForMapRendered(page);
      const { x, y } = await mapCoordinateToPagePixel(page, DEMO.seedPointWgs84);
      await page.mouse.move(x + 2, y + 2);
      await page.mouse.move(x, y);
      await expect.poll(async () => parseCoordinateLabel((await coordinates.textContent())!)[0]).toBeCloseTo(6.9, 1);
      const [lon, lat] = parseCoordinateLabel((await coordinates.textContent())!);
      expect(lon).toBeCloseTo(6.9, 1);
      expect(lat).toBeCloseTo(47.05, 1);
    });
  });

  test('#120 Right click on the map', async ({ page }) => {
    await test.step('Right click on the map: the coordinates can be seen and selected', async () => {
      const { x, y } = await mapCoordinateToPagePixel(page, DEMO.seedPoint);
      await page.mouse.click(x, y, { button: 'right' });
      const menu = contextMenu(page);
      await expect(menu).toBeVisible();
      await expect(menu.locator('td[i18n="EPSG:4326"]')).toHaveText('WGS 84');
      const wgs84 = menu.locator('tr', { has: page.locator('td[i18n="EPSG:4326"]') }).locator('td').nth(1);
      const [lon, lat] = (await wgs84.textContent())!.split(',').map(Number);
      expect(lon).toBeCloseTo(DEMO.seedPointWgs84[0], 4);
      expect(lat).toBeCloseTo(DEMO.seedPointWgs84[1], 4);
      await expect(menu.locator('td[i18n="EPSG:4326-DMS"]')).toHaveText('WGS 84 DMS');
      await expect(menu.locator('button img[src*="content_copy"]').first()).toBeVisible();
    });

    await test.step('Translations are made', async () => {
      // Not checked literally: en.json contains the typo "Copier value"
      await expect(contextMenu(page).locator('button img[src*="content_copy"]').first()).not.toHaveAttribute(
        'alt',
        'Copier la valeur'
      );
      await page.keyboard.press('Escape');
      await setSelectPreference(page, 'language', 'fr');
      // The translations are loaded asynchronously, and an open menu isn't translated again
      await expect(page.locator('girafe-theme-select button[tip="Theme selection"]')).toContainText('Thèmes');
      const { x, y } = await mapCoordinateToPagePixel(page, DEMO.seedPoint);
      await page.mouse.click(x, y, { button: 'right' });
      await expect(contextMenu(page).locator('button img[src*="content_copy"]').first()).toHaveAttribute(
        'alt',
        'Copier la valeur'
      );
    });
  });

  test('#120 Right click on the map: altitude', async ({ context }) => {
    await patchConfig(context, {
      contextmenu: {
        sources: [
          {
            id: 'altitude',
            translation: 'Altitude',
            prefix: '',
            suffix: ' m',
            precision: 1,
            crs: 'EPSG:2056',
            nodata: 0,
            // Large file, only read in parts
            url: 'https://sitn.ne.ch/geodata/pointclouds/Aeriallidar/Lidar2022/05_Grid/mnt/sitn_lidar2022_mnt_1m.cog.tif'
          }
        ]
      }
    });
    const page = await openApp(context);
    const altitude = contextMenu(page).locator('tr', { has: page.locator('td[i18n="Altitude"]') }).locator('td').nth(1);
    // The file is opened when the application starts
    await expect(async () => {
      const { x, y } = await mapCoordinateToPagePixel(page, DEMO.seedPoint);
      await page.mouse.click(x, y, { button: 'right' });
      await expect(altitude).toHaveText(/^\s*\d+\.\d m\s*$/, { timeout: 5_000 });
    }).toPass({ timeout: 40_000 });
    // 830.7 m according to swisstopo
    const value = Number.parseFloat((await altitude.innerText()).trim());
    expect(Math.abs(value - 830.7)).toBeLessThan(2);
  });

  test('#230 Context menu near map borders', async ({ context }) => {
    // The prototype banner covers the bottom right corner of the map
    await patchConfig(context, { branding: { prototypeBanner: false } });
    const page = await openApp(context);
    const map = page.locator('girafe-map-2d #ol-map');
    const mapBox = await boundingBox(map);
    const corners: [string, number, number][] = [
      ['right border', mapBox.x + mapBox.width - 10, mapBox.y + mapBox.height / 2],
      // Not in the middle, where the notification messages are displayed
      ['bottom border', mapBox.x + mapBox.width * 0.7, mapBox.y + mapBox.height - 10],
      ['bottom right corner', mapBox.x + mapBox.width - 10, mapBox.y + mapBox.height - 10]
    ];
    for (const [name, x, y] of corners) {
      await test.step(`Right click close to the ${name}: the popup is entirely visible inside the map`, async () => {
        await page.mouse.click(x, y, { button: 'right' });
        const menu = contextMenu(page);
        await expect(menu).toBeVisible();
        // The close button is positioned late
        for (const part of [menu.locator('table.custom-table'), menu.locator('button.contextmenu-closer')]) {
          await expect
            .poll(async () => {
              const box = await boundingBox(part);
              return (
                box.x >= mapBox.x - 1 &&
                box.y >= mapBox.y - 1 &&
                box.x + box.width <= mapBox.x + mapBox.width + 1 &&
                box.y + box.height <= mapBox.y + mapBox.height + 1
              );
            }, { message: 'The popup is inside the map viewport' })
            .toBe(true);
        }
        await menu.locator('button.contextmenu-closer').click();
        await expect(menu).toBeHidden();
      });
    }
  });
});
