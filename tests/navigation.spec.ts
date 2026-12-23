import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { DEMO, centerMap, getView, mapScreenshot, expectImagesToDiffer, treeItem, waitForMapRendered, waitForApp } from './support/helpers';
import { dragOnMap, pickColor } from './support/drawing';
import { expandGroup } from './support/layertree';

const CENTER = DEMO.seedPoint;

/** The crosshair is a RegularShape on its own vector layer */
async function crosshairStrokeColor(page: Page) {
  return page.evaluate(() => {
    const map = (document as any).geogirafe.context.mapManager.getMap();
    for (const layer of map.getAllLayers()) {
      const features = layer.getSource?.()?.getFeatures?.() ?? [];
      if (features.length !== 1 || features[0].getGeometry()?.getType() !== 'Point') {
        continue;
      }
      const style = layer.getStyle?.();
      const image = typeof style === 'function' ? null : style?.getImage?.();
      if (image?.getPoints?.() === 4) {
        return { color: image.getStroke().getColor() as string, center: features[0].getGeometry().getCoordinates() };
      }
    }
    return null;
  });
}

test.describe('Navigation', () => {
  test('#121 Rotate the map and put it back to north heading', async ({ page }) => {
    await test.step('1. Shift+Alt+drag the mouse to rotate the map: a button shows the north', async () => {
      await centerMap(page, CENTER, 5);
      // Clockwise: from some counterclockwise angles, OpenLayers resets to -4e-16 and the button stays (test121.md)
      await dragOnMap(page, [CENTER[0] + 500, CENTER[1]], [CENTER[0], CENTER[1] - 500], ['Shift', 'Alt']);
      await expect.poll(async () => Math.abs((await getView(page)).rotation)).toBeGreaterThan(0.1);
      await expect(page.locator('girafe-map-2d button[title="Reset rotation"]')).toBeVisible();
    });

    await test.step('2. Click on the orientation button: north orientation, the button disappears', async () => {
      await page.locator('girafe-map-2d button[title="Reset rotation"]').click();
      await expect.poll(async () => (await getView(page)).rotation).toBeCloseTo(0, 9);
      await expect(page.locator('girafe-map-2d .ol-rotate')).toHaveClass(/ol-hidden/);
    });
  });

  test('#122 The demo WMS layer is rendered at high and low zoom levels', async ({ page }) => {
    await expandGroup(page, DEMO.group);
    for (const [label, resolution] of [
      ['low zoom (1:250 000)', 70],
      ['high zoom (1:1 000)', 0.25]
    ] as const) {
      await test.step(label, async () => {
        const center: [number, number] = resolution < 1 ? CENTER : [2558000, 1211000];
        await centerMap(page, center, resolution);
        const before = await mapScreenshot(page);
        const getMaps: number[] = [];
        const listener = (response: any) => {
          if (/mapserv_proxy.*REQUEST=GetMap/i.test(response.url())) getMaps.push(response.status());
        };
        page.on('response', listener);
        await treeItem(page, DEMO.layer).click();
        await expect.poll(() => getMaps.length).toBeGreaterThan(0);
        await waitForMapRendered(page);
        page.off('response', listener);
        expect(getMaps.every((s) => s === 200), `GetMap statuses ${getMaps}`).toBe(true);
        expectImagesToDiffer(before, await mapScreenshot(page), 'The layer is drawn');
        await treeItem(page, DEMO.layer).click();
      });
    }
  });

  test.describe('#124 Crosshair permalink', () => {
    test.use({ startPath: '?map_x=2558000&map_y=1211000&map_crosshair=true' });

    test('#124 ?map_x&map_y&map_crosshair=true shows a colored cross', async ({ page }) => {
      await expect.poll(() => crosshairStrokeColor(page), 'crosshair on the map').not.toBeNull();
      const crosshair = await crosshairStrokeColor(page);
      expect(crosshair!.center).toEqual([2558000, 1211000]);
      expect(crosshair!.color).toBeTruthy();
      const view = await getView(page);
      expect(view.center).toEqual([2558000, 1211000]);
    });
  });

  test('#125 Crosshair colored with the selection stroke color of the settings', async ({ page }) => {
    await test.step('In the settings, set the selection stroke color to blue', async () => {
      await page.locator('button[tip="user-preferences-panel"]').click();
      await pickColor(page, 'girafe-user-preferences', 'selectStrokeColor', '#0000ff');
      await expect
        .poll(() => page.evaluate(() => (document as any).geogirafe.context.configManager.Config.selection.defaultStrokeColor))
        .toMatch(/^#0000ff/i);
    });

    await test.step('Open ?map_x=2558000&map_y=1211000&map_crosshair=true: the cross is blue', async () => {
      await page.goto('?map_x=2558000&map_y=1211000&map_crosshair=true');
      await waitForApp(page);
      await waitForMapRendered(page);
      await expect.poll(async () => (await crosshairStrokeColor(page))?.color).toMatch(/^#0000ff/i);
    });
  });

  test('#126 Add a bookmark (adapted: bookmark link of the browser)', async ({ page, context }) => {
    test.info().annotations.push({
      type: 'note',
      description: 'The bookmark button creates a short link to bookmark with the browser (Ctrl+D)'
    });
    let bookmarkUrl = '';

    await test.step('The user adds a bookmark: a short link of the current view is proposed', async () => {
      await centerMap(page, [2557500, 1211500], 1);
      await page.locator('girafe-add-bookmark button[tip="add_bookmark"]').click();
      await expect(page.getByText('Ctrl + D').first()).toBeVisible();
      await expect.poll(() => page.url()).toMatch(/\/s\/\w+$/);
      bookmarkUrl = page.url();
    });

    await test.step('Open the bookmark in a new tab: the same view is restored', async () => {
      const other = await context.newPage();
      await other.goto(bookmarkUrl);
      await waitForApp(other);
      await waitForMapRendered(other);
      await expect
        .poll(async () => {
          const view = await getView(other);
          return Math.hypot(view.center[0] - 2557500, view.center[1] - 1211500);
        })
        .toBeLessThan(5);
    });
  });

  test('#251 Zoom box', async ({ page }) => {
    await centerMap(page, CENTER, 10);
    await test.step('1. Hold SHIFT and drag a rectangle on the map: the map zooms on the rectangle', async () => {
      const target: [number, number] = [CENTER[0] + 1000, CENTER[1] + 500];
      await dragOnMap(page, [target[0] - 200, target[1] - 150], [target[0] + 200, target[1] + 150], ['Shift']);
      await expect
        .poll(async () => {
          const view = await getView(page);
          return Math.hypot(view.center[0] - target[0], view.center[1] - target[1]) < 50 && view.resolution < 2;
        })
        .toBe(true);
    });
  });
});
