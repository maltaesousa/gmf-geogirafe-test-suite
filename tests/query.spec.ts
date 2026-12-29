import { test, expect } from './support/fixtures';
import { centerMap, DEMO, openPanel } from './support/helpers';
import { point } from './support/editing';
import { activateDemoLayers } from './support/layertree';
import { drawSelectionRectangle, queryAt, SEED_LAYERS, selectedFeatures, selectionWindow } from './support/query';

const [SX, SY] = DEMO.seedPoint;

test.describe('Query', () => {
  test('#151 Selection tool', async ({ page }) => {
    await activateDemoLayers(page, SEED_LAYERS);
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

  test('#207 Links in query results', async ({ page, context, testFeatures }) => {
    const { at, details } = testFeatures;
    const links = [
      '<a href="https://example.com/" target="_blank">blank link</a>',
      `<a href="javascript:gOpenWindow('Info window', 'https://example.com/')">js link</a>`,
      `<a href="javascript:gOpenWindow('Info window', 'https://example.com/');">js link semicolon</a>`
    ];
    for (const [i, link] of links.entries()) {
      await testFeatures.create(DEMO.layer, point(at(i * 100, 0)), { details: `${details} ${link}` });
    }
    await context.route('https://example.com/**', (route) => route.fulfill({ body: '<html>example</html>', contentType: 'text/html' }));
    await activateDemoLayers(page);

    await test.step('1. A link with target="_blank" opens in a new tab', async () => {
      await queryAt(page, at(0, 0), 1, 1);
      const [popup] = await Promise.all([
        context.waitForEvent('page'),
        selectionWindow(page).locator('a', { hasText: 'blank link' }).click()
      ]);
      expect(popup.url()).toContain('example.com');
      // The map doesn't render in a background tab
      await page.bringToFront();
    });

    for (const [i, text] of [
      [1, 'js link'],
      [2, 'js link semicolon']
    ] as const) {
      await test.step(`2. A link href="javascript:gOpenWindow(...)" (${text}) opens a GeoGirafe info window`, async () => {
        await queryAt(page, at(i * 100, 0), 1, 1);
        await selectionWindow(page).getByText(text, { exact: true }).click();
        await expect(page.locator('girafe-info-window').getByText('Info window')).toBeVisible();
        await page.locator('girafe-info-window button[tip="Clear results and close Panel"]').click();
      });
    }
  });
});
