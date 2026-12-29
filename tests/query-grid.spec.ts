import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, DEMO, getView, mapCoordinateToPagePixel, openPanel, setLanguage } from './support/helpers';
import { point, TestFeatures } from './support/editing';
import { activateDemoLayers } from './support/layertree';
import {
  drawSelectionRectangle,
  querySeedPoint,
  SEED_LAYERS,
  selectedFeatures,
  selectionGrid,
  styledSelectedFeatureIds,
  useSelectionGrid
} from './support/query';

function gridTab(page: Page, name: string) {
  return selectionGrid(page).locator('#header button.gg-tab', { hasText: name });
}

function gridRows(page: Page) {
  return selectionGrid(page).locator('.tabulator-row');
}

async function columnValues(page: Page, field: string) {
  return selectionGrid(page).locator(`.tabulator-row .tabulator-cell[tabulator-field="${field}"]`).allInnerTexts();
}

test.describe('Query grid', () => {
  test.beforeEach(async ({ context }) => {
    await useSelectionGrid(context);
  });

  /** Creates 3 points, and opens the selection tool. Their area is x: -30 to 130, y: -30 to 30 */
  async function createPoints(page: Page, { create, details, at }: TestFeatures) {
    for (const [i, code] of ['BBB', 'CCC', 'AAA'].entries()) {
      await create(DEMO.layer, point(at(i * 50, 0)), { details, code });
    }
    await activateDemoLayers(page);
    await openPanel(page, 'selection-tool-panel');
    await centerMap(page, at(50, 0), 1);
  }

  async function selectNewPoints(page: Page, features: TestFeatures) {
    await createPoints(page, features);
    await expect(async () => {
      await drawSelectionRectangle(page, features.at(-30, -30), features.at(130, 30));
      await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 10_000 }).toBe(3);
    }).toPass();
  }

  test('#155 WFS result in a table/grid', async ({ page }) => {
    await test.step('1-2. Select more than one layer in the layer tree', async () => {
      await activateDemoLayers(page, SEED_LAYERS);
    });

    await test.step('3. Query features of more than one layer', async () => {
      await querySeedPoint(page);
    });

    await test.step('4. The features are displayed in different tabs', async () => {
      await expect(gridTab(page, 'demo01_edit_point')).toBeVisible();
      await expect(gridTab(page, 'demo06_edit_parent')).toBeVisible();
    });

    await test.step('5. A tab contains a table', async () => {
      // A click while the grid is still rendering the first tab is lost
      await expect(async () => {
        await gridTab(page, 'demo06_edit_parent').click();
        await expect(selectionGrid(page).locator('.tabulator-cell', { hasText: DEMO.parentName })).toBeVisible({ timeout: 3_000 });
      }).toPass({ timeout: 20_000 });
      await expect(gridRows(page)).toHaveCount(1);
    });
  });

  test('#156 Sort on a column and center on a feature', async ({ page, testFeatures }) => {
    await selectNewPoints(page, testFeatures);

    await test.step('Sort on a column', async () => {
      await selectionGrid(page).locator('.tabulator-col[tabulator-field="code"] .tabulator-col-title').click();
      await expect.poll(() => columnValues(page, 'code')).toEqual(['AAA', 'BBB', 'CCC']);
      await selectionGrid(page).locator('.tabulator-col[tabulator-field="code"] .tabulator-col-title').click();
      await expect.poll(() => columnValues(page, 'code')).toEqual(['CCC', 'BBB', 'AAA']);
    });

    await test.step('Zoom on a line of the table -> the map is centered on the feature', async () => {
      await centerMap(page, [2600000, 1200000]);
      await gridRows(page).filter({ hasText: 'CCC' }).click();
      await selectionGrid(page).locator('button[tip="Zoom to"]').click();
      await expect
        .poll(async () => {
          const { center } = await getView(page);
          const [x, y] = testFeatures.at(50, 0);
          return Math.hypot(center[0] - x, center[1] - y);
        })
        .toBeLessThan(100);
    });
  });

  test('#157 Translations are made', async ({ page }) => {
    await activateDemoLayers(page, SEED_LAYERS);
    await querySeedPoint(page);
    const title = selectionGrid(page).locator('#header .label');
    await expect(title).toHaveText('Selection');
    await setLanguage(page, 'fr');
    await expect(title).toHaveText('Sélection');
    await expect(selectionGrid(page).locator('button[tip="Generate CSV"]')).toHaveAttribute('title', 'Générer CSV');
  });

  test('#158 Click on a line highlights the feature on the map', async ({ page, testFeatures }) => {
    await selectNewPoints(page, testFeatures);
    await gridRows(page).filter({ hasText: 'AAA' }).click();
    await expect
      .poll(() =>
        page.evaluate(() =>
          (document as any).geogirafe.state.selection.highlightedFeatures.map((f: any) => f.get('code'))
        )
      )
      .toEqual(['AAA']);
  });

  test('#160 WFS result with polygon selection', async ({ page, testFeatures }) => {
    await createPoints(page, testFeatures);

    await test.step('1. Do a polygon selection', async () => {
      await page.locator('girafe-selection-tool button#polygon').click();
      const { at } = testFeatures;
      const vertices = [at(-30, -30), at(130, -30), at(130, 30), at(-30, 30)];
      for (const [i, vertex] of vertices.entries()) {
        const { x, y } = await mapCoordinateToPagePixel(page, vertex);
        await page.mouse.click(x, y, { clickCount: i === vertices.length - 1 ? 2 : 1 });
      }
    });

    await test.step('2. All the features in the selection are in the results', async () => {
      await expect.poll(async () => (await selectedFeatures(page)).length, { timeout: 20_000 }).toBe(3);
      await expect(gridRows(page)).toHaveCount(3);
    });
  });

  test('#161 Table/grid result export in CSV', async ({ page, testFeatures }) => {
    await selectNewPoints(page, testFeatures);

    await test.step('2. Select some lines', async () => {
      await gridRows(page).filter({ hasText: 'AAA' }).click();
      await gridRows(page).filter({ hasText: 'BBB' }).click();
    });

    await test.step('3. Export as CSV -> a valid CSV file with the selected lines', async () => {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        selectionGrid(page).locator('button[tip="Generate CSV"]').click()
      ]);
      expect(download.suggestedFilename()).toMatch(/\.csv$/);
      const content = (await (await download.createReadStream()).toArray()).join('');
      const lines = content.trim().split(/\r?\n/);
      expect(lines, 'Header and 2 lines').toHaveLength(3);
      expect(content).toContain('AAA');
      expect(content).toContain('BBB');
      expect(content).not.toContain('CCC');
    });

    await test.step('4. Translations are made', async () => {
      await setLanguage(page, 'fr');
      await expect(selectionGrid(page).locator('button[tip="Generate CSV"]')).toHaveAttribute('title', 'Générer CSV');
    });
  });

  test('#220 Highlight mode of selected features', async ({ page }) => {
    await activateDemoLayers(page, SEED_LAYERS);

    await test.step('1. Query several layers, the results are in the grid', async () => {
      await querySeedPoint(page);
      await expect(gridTab(page, 'demo01_edit_point')).toBeVisible();
    });

    await test.step('2. Highlight mode "per layer" -> only the features of the active tab are highlighted', async () => {
      await openPanel(page, 'user-preferences-panel');
      await page.locator('girafe-user-preferences select#selectHighlightMode').selectOption('highlight-per-layer');
      await gridTab(page, 'demo06_edit_parent').click();
      await expect.poll(() => styledSelectedFeatureIds(page)).toEqual([expect.stringMatching(/^demo06_edit_parent\./)]);
    });

    await test.step('3. Highlight mode "highlight all" -> all the selected features are highlighted', async () => {
      await page.locator('girafe-user-preferences select#selectHighlightMode').selectOption('highlight-all');
      await expect.poll(async () => (await styledSelectedFeatureIds(page)).sort()).toEqual([
        expect.stringMatching(/^demo01_edit_point\./),
        expect.stringMatching(/^demo06_edit_parent\./)
      ]);
    });
  });
});
