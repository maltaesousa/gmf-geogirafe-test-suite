import { readFileSync } from 'node:fs';
import { test, expect } from './support/fixtures';
import { DEMO } from './support/helpers';
import {
  activateDemoLayer,
  addCondition,
  advancedFilterTreeButton,
  applyCondition,
  drawInCondition,
  filterPanel,
  lastCondition,
  layerFilter,
  openFilterOnDemoLayer,
  queryDetailsAt,
  setCondition,
  simulateFilterConfiguration,
  squareAround
} from './support/filters';

const SEED = DEMO.seedPoint;
/** No demo point there */
const ELSEWHERE: [number, number] = [SEED[0] + 1000, SEED[1]];

test.describe('Filters', () => {
  test.beforeEach(async ({ context }) => {
    await simulateFilterConfiguration(context, { enumeratedState: true });
  });

  test('#72 Add a custom filter with spatial criteria', async ({ page }) => {
    await test.step('Activate the layer to filter', async () => {
      await activateDemoLayer(page);
    });
    await test.step('Select the layer to filter in the filters panel', async () => {
      await openFilterOnDemoLayer(page);
    });
    await test.step('Add a spatial criteria "is inside of" and draw a rectangle', async () => {
      await setCondition(page, { attribute: 'geometry', operator: 'within' });
      await drawInCondition(page, 'Rectangle', squareAround(SEED, 200));
    });
    await test.step('Apply the filter: the icon shows that a filter is active', async () => {
      await applyCondition(page);
      await expect(lastCondition(page).locator('.filter-expression')).toContainText('WITHIN');
      expect(await layerFilter(page)).toEqual({ hasFilter: true, advanced: true });
      await expect(advancedFilterTreeButton(page)).toBeVisible();
    });
    await test.step('The features displayed are all inside the rectangle', async () => {
      expect(await queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
    });
  });

  test('#73 Other geometries in the spatial filter and change of an existing spatial filter', async ({ page }) => {
    await activateDemoLayer(page);
    await openFilterOnDemoLayer(page);

    await test.step('Intersects with a polygon not containing the feature: it is filtered out', async () => {
      await setCondition(page, { attribute: 'geometry', operator: 'intersects' });
      const [x, y] = ELSEWHERE;
      await drawInCondition(page, 'Polygon', [
        [x - 200, y - 200],
        [x + 200, y - 200],
        [x, y + 200],
        [x, y + 200]
      ]);
      await applyCondition(page);
      expect(await queryDetailsAt(page, SEED)).not.toContain(DEMO.seedPointDetails);
    });
    await test.step('Replace the existing spatial filter: another geometry type can be chosen', async () => {
      await filterPanel(page).locator('.filter-condition .remove-btn').first().click();
      await addCondition(page);
      await setCondition(page, { attribute: 'geometry', operator: 'intersects' });
      await expect(lastCondition(page).locator('girafe-drawing-toolbar button[tip="Circle"]')).toBeVisible();
    });
    await test.step('Draw a circle around the feature: the feature is displayed again', async () => {
      await drawInCondition(page, 'Circle', [SEED, [SEED[0] + 200, SEED[1]]]);
      await applyCondition(page);
      expect(await queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
    });
  });

  test('#74 Add a custom filter with type criteria', async ({ page }) => {
    await activateDemoLayer(page);
    await openFilterOnDemoLayer(page);

    await test.step('Add a "Type" criteria: the possible values are proposed', async () => {
      await setCondition(page, { attribute: 'state', operator: 'in' });
      await expect(lastCondition(page).locator('ul.value-choices label')).toHaveText(['CLOSED', 'OPEN', 'UNKNOWN']);
    });
    // The seed point is UNKNOWN
    await test.step('Select values and apply: only the features of these types are displayed', async () => {
      await setCondition(page, { attribute: 'state', operator: 'in', choices: ['CLOSED', 'OPEN'] });
      await applyCondition(page);
      await expect(advancedFilterTreeButton(page)).toBeVisible();
      expect(await queryDetailsAt(page, SEED)).not.toContain(DEMO.seedPointDetails);
    });
    await test.step('With the type of the feature, it is displayed', async () => {
      await filterPanel(page).locator('.filter-condition .remove-btn').first().click();
      await addCondition(page);
      await setCondition(page, { attribute: 'state', operator: 'in', choices: [DEMO.seedPointState] });
      await applyCondition(page);
      expect(await queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
    });
  });

  test('#75 Change the criteria taken into account', async ({ page }) => {
    await activateDemoLayer(page);
    await openFilterOnDemoLayer(page);

    await test.step('Spatial filter around the feature, inverted ("does not match any criterion")', async () => {
      await setCondition(page, { attribute: 'geometry', operator: 'within' });
      await drawInCondition(page, 'Rectangle', squareAround(SEED, 200));
      await applyCondition(page);
      expect(await queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
      await filterPanel(page).locator('button[tip="Invert filter"]').click();
      await expect(filterPanel(page).locator('button[tip="Invert filter"]')).toHaveClass(/active/);
      await expect(advancedFilterTreeButton(page)).toBeVisible();
      expect(await queryDetailsAt(page, SEED)).not.toContain(DEMO.seedPointDetails);
      await filterPanel(page).locator('button[tip="Invert filter"]').click();
    });
    await test.step('Add a type criteria with "at least one": spatial OR type', async () => {
      await addCondition(page);
      await setCondition(page, { logic: 'or', attribute: 'state', operator: 'in', choices: ['CLOSED'] });
      await applyCondition(page);
      // In the rectangle but not of this type
      expect(await queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
    });
    await test.step('With all the criteria ("and"), the feature not matching the type is filtered out', async () => {
      await filterPanel(page).locator('.filter-condition .remove-btn').last().click();
      await addCondition(page);
      await setCondition(page, { logic: 'and', attribute: 'state', operator: 'in', choices: ['CLOSED'] });
      await applyCondition(page);
      expect(await queryDetailsAt(page, SEED)).not.toContain(DEMO.seedPointDetails);
    });
  });

  test('#213 Advanced filter synchronized with the layertree filter', async ({ page }) => {
    await activateDemoLayer(page);

    await test.step('Apply a simple filter on the layer from the layertree', async () => {
      await page.locator(`girafe-tree-view span[i18n="${DEMO.layer}"]`).first().hover();
      await page.locator('girafe-tree-view button[tip="Filter layer"]').first().click();
      const builder = page.locator('[data-tippy-root]').filter({ has: page.locator('select#attribute') }).first();
      await builder.locator('select#attribute').selectOption('code');
      await builder.locator('select#operator').selectOption('eq');
      await builder.locator('input#val').fill('ABC');
      await builder.locator('button[tip="Apply filter"]').click();
      expect(await layerFilter(page)).toEqual({ hasFilter: true, advanced: false });
    });
    await test.step('The advanced filter panel shows the same filter', async () => {
      await page.locator('button[tip="advanced-filter-panel"]').first().click();
      await expect(filterPanel(page).locator('.filter-expression')).toHaveCount(1);
      await expect(filterPanel(page).locator('.filter-expression')).toContainText('code');
      await expect(filterPanel(page).locator('.filter-expression')).toContainText('ABC');
    });
    await test.step('Hide then show the filtered layer: the filter is kept', async () => {
      await page.locator(`girafe-tree-view span[i18n="${DEMO.layer}"]`).first().click();
      await page.locator(`girafe-tree-view span[i18n="${DEMO.layer}"]`).first().click();
      expect((await layerFilter(page)).hasFilter).toBe(true);
      await expect(filterPanel(page).locator('.filter-expression')).toContainText('ABC');
    });
    await test.step('Toggle the group visibility: the filters are listed once, none missing', async () => {
      await page.locator(`girafe-tree-view span[i18n="${DEMO.group}"]`).first().click();
      await page.locator(`girafe-tree-view span[i18n="${DEMO.group}"]`).first().click();
      await expect(filterPanel(page).locator('.filter-element')).toHaveCount(1);
      await expect(filterPanel(page).locator('.filter-expression')).toHaveCount(1);
      await expect(filterPanel(page).locator('.filter-expression')).toContainText('ABC');
    });
  });

  test('#217 Advanced filter CSV export', async ({ page }) => {
    await activateDemoLayer(page);
    await openFilterOnDemoLayer(page);

    await test.step('Apply an advanced filter on the layer', async () => {
      await setCondition(page, { attribute: 'details', operator: 'eq', value: DEMO.seedPointDetails });
      await applyCondition(page);
    });
    for (const [title, button] of [
      ['Export the filtered data of this layer', filterPanel(page).locator('button[tip="Download CSV"]')],
      ['Export the data of all the filtered layers', filterPanel(page).locator('#export-all-btn')]
    ] as const) {
      await test.step(`${title}: the CSV contains only the filtered features`, async () => {
        const download = page.waitForEvent('download');
        await button.click();
        const file = await download;
        expect(file.suggestedFilename()).toMatch(/\.csv$/);
        const csv = readFileSync((await file.path())!, 'utf-8');
        const lines = csv.trim().split(/\r?\n/);
        expect(lines.length, csv).toBe(2);
        expect(lines[1]).toContain(DEMO.seedPointDetails);
      });
    }
  });
});

test.describe('Filters (attribute aliases)', () => {
  test.beforeEach(async ({ context }) => {
    await simulateFilterConfiguration(context, { detailsAlias: 'Description' });
  });

  test('#240 Attribute names translated in filters', async ({ page }) => {
    await activateDemoLayer(page);
    await test.step('Open the filter of a QGIS layer having attribute aliases: the aliases are displayed', async () => {
      await openFilterOnDemoLayer(page);
      const options = lastCondition(page).locator('select[id^="attribute-select-"] option');
      await expect(options.filter({ hasText: /^\s*Description \[String\]\s*$/ })).toHaveCount(1);
      await expect(options.filter({ hasText: /^\s*details \[/ })).toHaveCount(0);
    });
  });
});
