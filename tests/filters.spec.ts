import { readFileSync } from 'node:fs';
import { test, expect } from './support/fixtures';
import { DEMO, openPanel, patchThemes, treeItem } from './support/helpers';
import { activateDemoLayers, activateLayer, deactivateLayer } from './support/layertree';
import {
  addCondition,
  advancedFilterTreeButton,
  applyCondition,
  drawInCondition,
  filterFromTree,
  filterPanel,
  lastCondition,
  layerFilter,
  openFilterOnDemoLayer,
  queryDetailsAt,
  setCondition,
  simulateEnumeratedState,
  squareAround,
  STATE_VALUES
} from './support/filters';
import { bar, openTimeWidget, range, showTimeLayer, visibleBars } from './support/time';

const SEED = DEMO.seedPoint;
/** No demo point there */
const ELSEWHERE: [number, number] = [SEED[0] + 1000, SEED[1]];

test.describe('Filters', () => {
  test.beforeEach(async ({ context }) => {
    await simulateEnumeratedState(context);
  });

  test('#72 Add a custom filter with spatial criteria', async ({ page }) => {
    await activateDemoLayers(page);
    await openFilterOnDemoLayer(page);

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
      await expect.poll(() => queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
    });
  });

  test('#73 Other geometries in the spatial filter and change of an existing spatial filter', async ({ page }) => {
    await activateDemoLayers(page);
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
      await expect.poll(() => queryDetailsAt(page, SEED)).not.toContain(DEMO.seedPointDetails);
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
      await expect.poll(() => queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
    });
  });

  test('#74 Add a custom filter with type criteria', async ({ page }) => {
    await activateDemoLayers(page);
    await openFilterOnDemoLayer(page);

    await test.step('Add a "Type" criteria: the possible values are proposed', async () => {
      await setCondition(page, { attribute: 'state', operator: 'in' });
      await expect(lastCondition(page).locator('ul.value-choices label')).toHaveText(STATE_VALUES);
    });
    // The seed point is UNKNOWN
    await test.step('Select values and apply: only the features of these types are displayed', async () => {
      await setCondition(page, { attribute: 'state', operator: 'in', choices: ['CLOSED', 'OPEN'] });
      await applyCondition(page);
      await expect(advancedFilterTreeButton(page)).toBeVisible();
      await expect.poll(() => queryDetailsAt(page, SEED)).not.toContain(DEMO.seedPointDetails);
    });
    await test.step('With the type of the feature, it is displayed', async () => {
      await filterPanel(page).locator('.filter-condition .remove-btn').first().click();
      await addCondition(page);
      await setCondition(page, { attribute: 'state', operator: 'in', choices: [DEMO.seedPointState] });
      await applyCondition(page);
      await expect.poll(() => queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
    });
  });

  test('#75 Change the criteria taken into account', async ({ page }) => {
    await activateDemoLayers(page);
    await openFilterOnDemoLayer(page);

    await test.step('Spatial filter around the feature, inverted ("does not match any criterion")', async () => {
      await setCondition(page, { attribute: 'geometry', operator: 'within' });
      await drawInCondition(page, 'Rectangle', squareAround(SEED, 200));
      await applyCondition(page);
      await expect.poll(() => queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
      await filterPanel(page).locator('button[tip="Invert filter"]').click();
      await expect(filterPanel(page).locator('button[tip="Invert filter"]')).toHaveClass(/active/);
      await expect(advancedFilterTreeButton(page)).toBeVisible();
      await expect.poll(() => queryDetailsAt(page, SEED)).not.toContain(DEMO.seedPointDetails);
      await filterPanel(page).locator('button[tip="Invert filter"]').click();
    });
    await test.step('Add a type criteria with "at least one": spatial OR type', async () => {
      await addCondition(page);
      await setCondition(page, { logic: 'or', attribute: 'state', operator: 'in', choices: ['CLOSED'] });
      await applyCondition(page);
      // In the rectangle but not of this type
      await expect.poll(() => queryDetailsAt(page, SEED)).toContain(DEMO.seedPointDetails);
    });
    await test.step('With all the criteria ("and"), the feature not matching the type is filtered out', async () => {
      await filterPanel(page).locator('.filter-condition .remove-btn').last().click();
      await addCondition(page);
      await setCondition(page, { logic: 'and', attribute: 'state', operator: 'in', choices: ['CLOSED'] });
      await applyCondition(page);
      await expect.poll(() => queryDetailsAt(page, SEED)).not.toContain(DEMO.seedPointDetails);
    });
  });

  test('#213 Advanced filter synchronized with the layertree filter', async ({ page }) => {
    await activateDemoLayers(page);

    await test.step('Apply a simple filter on the layer from the layertree', async () => {
      await filterFromTree(page, 'code', 'eq', 'ABC');
      expect(await layerFilter(page)).toEqual({ hasFilter: true, advanced: false });
    });
    await test.step('The advanced filter panel shows the same filter', async () => {
      await openPanel(page, 'advanced-filter-panel');
      await expect(filterPanel(page).locator('.filter-expression')).toHaveCount(1);
      await expect(filterPanel(page).locator('.filter-expression')).toContainText('code');
      await expect(filterPanel(page).locator('.filter-expression')).toContainText('ABC');
    });
    await test.step('Hide then show the filtered layer: the filter is kept', async () => {
      await treeItem(page, DEMO.layer).click();
      await treeItem(page, DEMO.layer).click();
      expect((await layerFilter(page)).hasFilter).toBe(true);
      await expect(filterPanel(page).locator('.filter-expression')).toContainText('ABC');
    });
    await test.step('Toggle the group visibility: the filters are listed once, none missing', async () => {
      await treeItem(page, DEMO.group).click();
      await treeItem(page, DEMO.group).click();
      await expect(filterPanel(page).locator('.filter-element')).toHaveCount(1);
      await expect(filterPanel(page).locator('.filter-expression')).toHaveCount(1);
      await expect(filterPanel(page).locator('.filter-expression')).toContainText('ABC');
    });
  });

  test('#217 Advanced filter CSV export', async ({ page }) => {
    await activateDemoLayers(page);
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
    await patchThemes(context, (themes) => {
      themes.ogcServers.qgisserver.attributes[DEMO.layer].details.alias = 'Description';
    });
  });

  test('#240 Attribute names translated in filters', async ({ page }) => {
    await activateDemoLayers(page);
    await test.step('Open the filter of a QGIS layer having attribute aliases: the aliases are displayed', async () => {
      await openFilterOnDemoLayer(page);
      const options = lastCondition(page).locator('select[id^="attribute-select-"] option');
      await expect(options.filter({ hasText: /^\s*Description \[String\]\s*$/ })).toHaveCount(1);
      await expect(options.filter({ hasText: /^\s*details \[/ })).toHaveCount(0);
    });
  });
});

test.describe('Time filters', () => {
  for (const { layer, last, label, nextLabel } of [
    { layer: 'demo_time_year', last: 9, label: '2018', nextLabel: '2019' },
    { layer: 'demo_time_month', last: 11, label: '2024-04', nextLabel: '2024-05' },
    { layer: 'demo_time_day', last: 29, label: '2024-06-04', nextLabel: '2024-06-05' }
  ]) {
    test(`#81 Time slider: ${layer}`, async ({ page }) => {
      await showTimeLayer(page, layer);
      const { lower, upper, lowerLabel } = await openTimeWidget(page, layer);
      await expect(lower).toHaveAttribute('type', 'range');
      await expect(lower).toHaveAttribute('max', `${last}`);
      await expect(upper).toBeHidden();

      await test.step('Move the cursor: only the selected date is displayed', async () => {
        await lower.fill('3');
        await expect(lowerLabel).toHaveValue(label);
        await expect.poll(() => visibleBars(page)).toEqual([3]);
      });

      await test.step('Move it by one step: the next date is displayed', async () => {
        await lower.press('ArrowRight');
        await expect(lowerLabel).toHaveValue(nextLabel);
        await expect.poll(() => visibleBars(page)).toEqual([4]);
      });

      await test.step('The first and the last dates can be selected', async () => {
        for (const [key, date] of [['Home', 0], ['End', last]] as const) {
          await lower.press(key);
          await expect.poll(() => visibleBars(page)).toEqual([date]);
        }
      });
    });
  }

  test('#81 Date picker: demo_time_day_picker', async ({ page }) => {
    const layer = 'demo_time_day_picker';
    await showTimeLayer(page, layer);
    const { lower, upper, remove } = await openTimeWidget(page, layer);
    await expect(lower).toHaveAttribute('type', 'date');
    await expect(upper).toBeHidden();

    await test.step('Pick a date: only this date is displayed', async () => {
      await lower.fill('2024-06-10');
      await expect.poll(() => visibleBars(page)).toEqual([9]);
      await lower.fill('2024-06-20');
      await expect.poll(() => visibleBars(page)).toEqual([19]);
    });

    await test.step('Remove the filter: all the dates are displayed', async () => {
      await remove.click();
      await expect.poll(() => visibleBars(page)).toEqual(range(0, 29));
    });
  });

  test('#81 Time slider with a range, by hour: demo_time_range_hour', async ({ page }) => {
    const layer = 'demo_time_range_hour';
    await showTimeLayer(page, layer);
    const { lower, upper } = await openTimeWidget(page, layer);

    await test.step('Each cursor has one step per hour, between two days', async () => {
      await expect(lower).toHaveAttribute('max', '48');
      await expect(upper).toHaveAttribute('max', '48');
    });

    await test.step('Move both cursors: the dates between them are displayed', async () => {
      await upper.fill('30');
      await lower.fill('20');
      await expect.poll(() => visibleBars(page)).toEqual(range(20, 30));
    });

    await test.step('Move each cursor by one step: one hour less is displayed', async () => {
      await lower.press('ArrowRight');
      await expect.poll(() => visibleBars(page)).toEqual(range(21, 30));
      await upper.press('ArrowLeft');
      await expect.poll(() => visibleBars(page)).toEqual(range(21, 29));
    });
  });

  test('#81 Date picker with a range, by minute: demo_time_range_minute', async ({ page }) => {
    const layer = 'demo_time_range_minute';
    await showTimeLayer(page, layer);
    const { lower, upper } = await openTimeWidget(page, layer);

    await test.step('The hours and the minutes can be picked', async () => {
      await expect(lower).toHaveAttribute('type', 'datetime-local');
      await expect(upper).toHaveAttribute('type', 'datetime-local');
    });

    // Only the number of dates: the time zone of the picker is not specified
    await test.step('Pick a start and an end: the dates between them are displayed, to the minute', async () => {
      await upper.fill('2024-06-02T15:01');
      await lower.fill('2024-06-02T12:00');
      await expect.poll(async () => (await visibleBars(page)).length).toBe(4);
      await lower.fill('2024-06-02T12:01');
      await expect.poll(async () => (await visibleBars(page)).length).toBe(3);
    });
  });

  // The default of the layer, or the date selected in its slider
  for (const { layer, position, displayed, index, name } of [
    { layer: 'demo_time_year', position: '3', displayed: [3], index: 3, name: '2018' },
    { layer: 'demo_time_month', displayed: [5], index: 5, name: '2024-06' },
    { layer: 'demo_time_day', position: '9', displayed: [9], index: 9, name: '2024-06-10' },
    { layer: 'demo_time_range_hour', displayed: range(6, 12), index: 9, name: '2024-06-01 09:00' }
  ]) {
    test(`#80 Time filter on layers and feature query: ${layer}`, async ({ page }) => {
      await showTimeLayer(page, layer);
      if (position) {
        await (await openTimeWidget(page, layer)).lower.fill(position);
      }
      await expect.poll(() => visibleBars(page)).toEqual(displayed);

      await test.step('Query a feature hidden by the time filter: no result', async () => {
        // Not the next one, in the tolerance of the click
        expect(await queryDetailsAt(page, bar(displayed.at(-1)! + 3), 'name')).toEqual([]);
      });

      await test.step('Query a displayed feature: it is found', async () => {
        expect(await queryDetailsAt(page, bar(index), 'name')).toContain(name);
      });
    });
  }

  test('#82 Time layers with a default value', async ({ page }) => {
    await test.step('Value: the default date is displayed and selected in the slider', async () => {
      await showTimeLayer(page, 'demo_time_month');
      await expect.poll(() => visibleBars(page)).toEqual([5]);
      const { lower, lowerLabel, remove } = await openTimeWidget(page, 'demo_time_month');
      await expect(lowerLabel).toHaveValue('2024-06');

      await lower.fill('0');
      await expect.poll(() => visibleBars(page)).toEqual([0]);
      await remove.click();
      await expect(lowerLabel).toHaveValue('2024-06');
      await expect.poll(() => visibleBars(page)).toEqual([5]);
      await deactivateLayer(page, 'demo_time_month');
    });

    for (const [layer, dates] of [
      ['demo_time_range_hour', range(6, 12)],
      // From 6:30 to 12:30
      ['demo_time_range_minute', range(7, 12)]
    ] as const) {
      await test.step(`Range: the dates of the default range are displayed (${layer})`, async () => {
        await activateLayer(page, layer);
        await expect.poll(() => visibleBars(page)).toEqual(dates);
        await deactivateLayer(page, layer);
      });
    }

    await test.step('Without default: all the dates are displayed', async () => {
      await activateLayer(page, 'demo_time_day');
      await expect.poll(() => visibleBars(page)).toEqual(range(0, 29));
    });
  });
});
