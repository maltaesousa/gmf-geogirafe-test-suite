import { BrowserContext, expect, Locator, Page } from '@playwright/test';
import { clickOnMap, DEMO, openPanel, patchConfig, patchTreeItem, treeItem } from './helpers';
import { selectedFeatures } from './query';

export const STATE_VALUES = ['CLOSED', 'OPEN', 'UNKNOWN'];

/** The GMF values service only works with editable layers, so mock it */
export async function simulateEnumeratedState(context: BrowserContext) {
  await patchTreeItem(context, DEMO.layer, { metadata: { enumeratedAttributes: ['state'] } });
  await patchConfig(context, (config) => {
    config.filtering = {
      ...config.filtering,
      gmfLayerMetadataUrl: `${new URL(config.themes.url).origin}/layers/###LAYERNAME###/values/###ATTRIBUTENAME###`
    };
  });
  await context.route(`**/layers/${DEMO.layer}/values/state`, (route) =>
    route.fulfill({ json: { items: STATE_VALUES.map((value) => ({ value })) } })
  );
}

export function filterPanel(page: Page): Locator {
  return page.locator('girafe-advanced-filter');
}

export async function openFilterOnDemoLayer(page: Page) {
  await openPanel(page, 'advanced-filter-panel');
  const panel = filterPanel(page);
  await panel.locator('select[id^="layer-select-"]').first().selectOption({ label: `${DEMO.group} - ${DEMO.layer}` });
  await expect(lastCondition(page).locator('select[id^="attribute-select-"] option').nth(1)).toBeAttached();
}

/** The not yet applied condition */
export function lastCondition(page: Page): Locator {
  return filterPanel(page).locator('.filter-condition').last();
}

export async function setCondition(
  page: Page,
  condition: { logic?: 'and' | 'or'; attribute: string; operator: string; value?: string; choices?: string[] }
) {
  const element = lastCondition(page);
  if (condition.logic) {
    await element.locator('select[id^="logic-select-"]').selectOption(condition.logic);
  }
  await element.locator('select[id^="attribute-select-"]').selectOption(condition.attribute);
  await element.locator('select[id^="operator-select-"]').selectOption(condition.operator);
  if (condition.value !== undefined) {
    await element.locator('input[id^="value-input-"]').first().fill(condition.value);
  }
  for (const choice of condition.choices ?? []) {
    await element.locator(`ul.value-choices input[value="${choice}"]`).check();
  }
}

export async function drawInCondition(page: Page, tool: 'Rectangle' | 'Polygon' | 'Circle', coordinates: [number, number][]) {
  await lastCondition(page).locator(`girafe-drawing-toolbar button[tip="${tool}"]`).click();
  for (let i = 0; i < coordinates.length; i++) {
    const last = i === coordinates.length - 1;
    await clickOnMap(page, coordinates[i], { clickCount: last && tool === 'Polygon' ? 2 : 1 });
  }
}

export async function applyCondition(page: Page) {
  const element = lastCondition(page);
  await element.locator('button.apply-btn').click();
  await expect(element.locator('.filter-expression')).toBeVisible();
}

export async function addCondition(page: Page) {
  await filterPanel(page).getByRole('button', { name: /Add condition/ }).click();
}

export function squareAround(center: [number, number], halfSize: number): [number, number][] {
  return [
    [center[0] - halfSize, center[1] - halfSize],
    [center[0] + halfSize, center[1] + halfSize]
  ];
}

/** Returns the attribute of the queried features. Compared to the response: a late result isn't an empty one */
export async function queryDetailsAt(page: Page, coordinate: [number, number], attribute = 'details'): Promise<string[]> {
  await page.evaluate(() => ((document as any).geogirafe.state.selection.selectedFeatures = []));
  let gml = '';
  // A click before the layer metadata is loaded is lost
  await expect(async () => {
    const response = page.waitForResponse((r) => !!r.request().postData()?.includes('GetFeature'), { timeout: 8_000 });
    await clickOnMap(page, coordinate);
    gml = await (await response).text();
  }).toPass({ timeout: 30_000 });
  const details = [...gml.matchAll(new RegExp(`<(?:\\w+:)?${attribute}>([^<]*)`, 'g'))].map((match) => match[1]);
  await expect.poll(async () => (await selectedFeatures(page)).map((f) => f.properties[attribute])).toEqual(details);
  return details;
}

/** Simple filter of the layertree */
export async function filterFromTree(page: Page, attribute: string, operator: string, value: string, layer = DEMO.layer) {
  await treeItem(page, layer).hover();
  await page.locator('girafe-tree-view button[tip="Filter layer"]:visible').first().click();
  const builder = page.locator('[data-tippy-root]').filter({ has: page.locator('select#attribute') }).first();
  await builder.locator('select#attribute').selectOption(attribute);
  await builder.locator('select#operator').selectOption(operator);
  await builder.locator('input#val').fill(value);
  await builder.locator('button[tip="Apply filter"]').click();
}

export async function layerFilter(page: Page) {
  return page.evaluate((name) => {
    const layer = (document as any).geogirafe.context.layerManager.getTreeItemByLayerName(name);
    return { hasFilter: !!layer?.hasFilter, advanced: !!layer?.filter?.isAdvancedFilter?.() };
  }, DEMO.layer);
}

/** Visible only when an advanced filter is active */
export function advancedFilterTreeButton(page: Page): Locator {
  return page.locator('girafe-tree-view button[tip="Open advanced filter tool"]').first();
}
