import { BrowserContext, expect, Locator, Page, test } from '@playwright/test';
import { activateDemoLayers } from './demo';
import { clickOnMap, DEMO, findTreeItems, patchConfig, patchThemes } from './helpers';

export const POINT_LAYER = 'demo01_edit_point';
export const STATE_VALUES = ['CLOSED', 'OPEN', 'UNKNOWN'];

/** Simulates the GMF admin config of DEMO.layer */
export async function simulateFilterConfiguration(
  context: BrowserContext,
  options: { enumeratedState?: boolean; detailsAlias?: string } = {}
) {
  test.info().annotations.push({
    type: 'simulated configuration',
    description:
      `GeoMapFish layer ${DEMO.layer}` +
      (options.enumeratedState ? ', metadata enumeratedAttributes=state' : '') +
      (options.detailsAlias ? `, alias "${options.detailsAlias}" of details` : '')
  });
  await patchThemes(context, (themes) => {
    if (options.enumeratedState) {
      for (const layer of findTreeItems(themes, DEMO.layer)) {
        layer.metadata.enumeratedAttributes = ['state'];
      }
    }
    if (options.detailsAlias) {
      themes.ogcServers.qgisserver.attributes[POINT_LAYER].details.alias = options.detailsAlias;
    }
  });
  if (options.enumeratedState) {
    // The GMF values service only works with editable layers, so mock it
    test.info().annotations.push({
      type: 'simulated data',
      description: `filtering.gmfLayerMetadataUrl configured, values of state = ${STATE_VALUES.join(', ')}`
    });
    await patchConfig(context, (config) => {
      config.filtering = {
        ...config.filtering,
        gmfLayerMetadataUrl: `${new URL(config.themes.url).origin}/layers/###LAYERNAME###/values/###ATTRIBUTENAME###`
      };
    });
    await context.route(`**/layers/${POINT_LAYER}/values/state`, (route) =>
      route.fulfill({ json: { items: STATE_VALUES.map((value) => ({ value })) } })
    );
  }
}

export async function activateDemoLayer(page: Page) {
  await activateDemoLayers(page);
  await expect
    .poll(() =>
      page.evaluate(
        (name) => (document as any).geogirafe.context.layerManager.getTreeItemByLayerName(name)?.activeState,
        DEMO.layer
      )
    )
    .toBe('on');
}

export function filterPanel(page: Page): Locator {
  return page.locator('girafe-advanced-filter');
}

export async function openFilterOnDemoLayer(page: Page) {
  await page.locator('button[tip="advanced-filter-panel"]').first().click();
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

/** Returns the 'details' of the queried features */
export async function queryDetailsAt(page: Page, coordinate: [number, number]): Promise<string[]> {
  await page.evaluate(() => {
    (document as any).geogirafe.state.selection.selectedFeatures = [];
  });
  const response = page.waitForResponse(
    (r) => r.request().method() === 'POST' && (r.request().postData() ?? '').includes('GetFeature')
  );
  await clickOnMap(page, coordinate);
  await response;
  const details = () =>
    page.evaluate(() =>
      ((document as any).geogirafe.state.selection.selectedFeatures ?? []).map((f: any) => f.get('details') as string)
    );
  // The selection is set after parsing and may stay empty (all filtered out)
  await expect
    .poll(async () => (await details()).length, { timeout: 5_000 })
    .toBeGreaterThan(0)
    .catch(() => undefined);
  return details();
}

/** Simple filter of the layertree */
export async function filterFromTree(page: Page, attribute: string, operator: string, value: string) {
  await page.locator(`girafe-tree-view span[i18n="${DEMO.layer}"]`).first().hover();
  await page.locator('girafe-tree-view button[tip="Filter layer"]').first().click();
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
