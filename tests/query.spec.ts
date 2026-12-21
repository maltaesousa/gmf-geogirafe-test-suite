import { APIRequestContext } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, DEMO, openPanel } from './support/helpers';
import { createFeature, deleteTestFeatures, point } from './support/editing';
import {
  activateDemoLayer,
  adminRequest,
  drawSelectionRectangle,
  queryAt,
  selectedFeatures,
  selectionWindow
} from './support/query';

const [SX, SY] = DEMO.seedPoint;

test.describe('Query', () => {
  test.describe.configure({ timeout: 180_000 });

  test('#151 Selection tool', async ({ page }) => {
    await activateDemoLayer(page);
    await centerMap(page, DEMO.seedPoint, 2);

    await test.step('1. Open the selection tool -> the selection modes replace, add and remove are available', async () => {
      await openPanel(page, 'selection-tool-panel');
      await expect(page.locator('girafe-selection-tool #selection-mode option')).toHaveText(['Replace', 'Add', 'Remove']);
    });

    await test.step('Replace the current selection', async () => {
      await page.locator('girafe-selection-tool #selection-mode').selectOption('0');
      await drawSelectionRectangle(page, [SX - 20, SY - 20], [SX + 20, SY + 20]);
      await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 20_000 }).toBe(2);
    });

    await test.step('Unselect from the current selection', async () => {
      await page.locator('girafe-selection-tool #selection-mode').selectOption('2');
      await drawSelectionRectangle(page, [SX - 20, SY - 20], [SX + 20, SY + 20]);
      await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 20_000 }).toBe(0);
    });

    await test.step('Add to the existing selection', async () => {
      await page.locator('girafe-selection-tool #selection-mode').selectOption('1');
      await drawSelectionRectangle(page, [SX - 20, SY - 20], [SX + 20, SY + 20]);
      await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 20_000 }).toBe(2);
    });
  });

  test.describe('#207 Links in query results', () => {
  test.describe.configure({ timeout: 180_000 });

    let api: APIRequestContext;
    const X = 2567000;
    const Y = 1211000;

    test.beforeAll(async ({ playwright }) => {
      api = await adminRequest(playwright);
      await createFeature(api, 'demo01_edit_point', point([X, Y]), {
        details: 'pw-207 <a href="https://example.com/" target="_blank">blank link</a>'
      });
      await createFeature(api, 'demo01_edit_point', point([X + 200, Y]), {
        details: `pw-207 <a href="javascript:gOpenWindow('Info window', 'https://example.com/')">js link</a>`
      });
      await createFeature(api, 'demo01_edit_point', point([X + 400, Y]), {
        details: `pw-207 <a href="javascript:gOpenWindow('Info window', 'https://example.com/');">js link semicolon</a>`
      });
    });

    test.afterAll(async () => {
      await deleteTestFeatures(api, ['demo01_edit_point'], 'pw-207');
      await api.dispose();
    });

    test('#207 Links in query results', async ({ page, context }) => {
      // The parent polygon covers the test features
      await activateDemoLayer(page, [...DEMO.overlappingLayers, DEMO.parentLayer]);
      await context.route('https://example.com/**', (route) => route.fulfill({ body: '<html>example</html>', contentType: 'text/html' }));

      await test.step('1. A link with target="_blank" opens in a new tab', async () => {
        await queryAt(page, [X, Y], 1, 1);
        const link = selectionWindow(page).locator('a', { hasText: 'blank link' });
        await expect(link).toBeVisible();
        const [popup] = await Promise.all([context.waitForEvent('page'), link.click()]);
        expect(popup.url()).toContain('example.com');
                // The map doesn't render in a background tab (requestAnimationFrame paused)
        await page.bringToFront();
      });

      for (const [offset, text] of [
        [200, 'js link'],
        [400, 'js link semicolon']
      ] as [number, string][]) {
        await test.step(`2. A link href="javascript:gOpenWindow(...)" (${text}) opens a GeoGirafe info window`, async () => {
          await queryAt(page, [X + offset, Y], 1, 1);
          await selectionWindow(page).getByText(text, { exact: true }).click();
          await expect(page.locator('girafe-info-window').getByText('Info window')).toBeVisible();
          await page.locator('girafe-info-window button[tip="Clear results and close Panel"]').click();
        });
      }
    });
  });
});
