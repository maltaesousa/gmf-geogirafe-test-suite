import { BrowserContext, expect, Locator, Page, test } from '@playwright/test';
import { clickOnMap, DEMO, findTreeItems, patchConfig, patchThemes, treeItem } from './helpers';

export const POINT_LAYER = 'demo01_edit_point';
export const STATE_VALUES = ['CLOSED', 'OPEN', 'UNKNOWN'];

/**
 * The advanced filter only proposes the attributes common to all the WFS layers of a WMS layer, demo_edit groups
 * 6 tables, only the geometry is common. Simulate a demo_edit layer with only the points (GeoMapFish admin
 * configuration), optionally with the enumerated attribute 'state' and an alias on 'details'.
 */
export async function simulatePointLayer(
  context: BrowserContext,
  options: { enumeratedState?: boolean; detailsAlias?: string } = {}
) {
  test.info().annotations.push({
    type: 'simulated configuration',
    description:
      `GeoMapFish layer ${DEMO.layer} with only ${POINT_LAYER}` +
      (options.enumeratedState ? ', metadata enumeratedAttributes=state' : '') +
      (options.detailsAlias ? `, alias "${options.detailsAlias}" of details` : '')
  });
  await patchThemes(context, (themes) => {
    for (const layer of findTreeItems(themes, DEMO.layer)) {
      layer.layers = POINT_LAYER;
      layer.childLayers = layer.childLayers.filter((child: any) => child.name === POINT_LAYER);
      if (options.enumeratedState) {
        layer.metadata.enumeratedAttributes = ['state'];
      }
    }
    if (options.detailsAlias) {
      themes.ogcServers.qgisserver.attributes[POINT_LAYER].details.alias = options.detailsAlias;
    }
  });
  if (options.enumeratedState) {
    // The GeoMapFish values service (/layers/<layer>/values/<attribute>) only works with the editable GeoMapFish layers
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

/** Activates demo_edit in the layer tree (it's not checked by default) */
export async function activateDemoLayer(page: Page) {
  await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
  await treeItem(page, DEMO.layer).click();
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

/** Opens the advanced filter panel and selects demo_edit in the first filter */
export async function openFilterOnDemoLayer(page: Page) {
  await page.locator('button[tip="advanced-filter-panel"]').first().click();
  const panel = filterPanel(page);
  await panel.locator('select[id^="layer-select-"]').first().selectOption({ label: `${DEMO.group} - ${DEMO.layer}` });
  await expect(lastCondition(page).locator('select[id^="attribute-select-"] option').nth(1)).toBeAttached();
}

/** The last (not applied) condition of the first filter */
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

/** Draws a rectangle with the drawing toolbar of the filter condition, between two map coordinates */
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

/** Square around a coordinate */
export function squareAround(center: [number, number], halfSize: number): [number, number][] {
  return [
    [center[0] - halfSize, center[1] - halfSize],
    [center[0] + halfSize, center[1] + halfSize]
  ];
}

/**
 * Clicks on a map coordinate to query the features (WFS GetFeature), returns the 'details' of the selected features.
 * The query takes the filters of the layers into account.
 */
export async function queryDetailsAt(page: Page, coordinate: [number, number]): Promise<string[]> {
  await page.evaluate(() => {
    (document as any).geogirafe.state.selection.selectedFeatures = [];
  });
  const response = page.waitForResponse(
    (r) => r.request().method() === 'POST' && (r.request().postData() ?? '').includes('GetFeature')
  );
  await clickOnMap(page, coordinate);
  await response;
  await page.waitForTimeout(500);
  return page.evaluate(() =>
    ((document as any).geogirafe.state.selection.selectedFeatures ?? []).map((f: any) => f.get('details') as string)
  );
}

/** The filter of demo_edit, as a text */
export async function layerFilter(page: Page) {
  return page.evaluate((name) => {
    const layer = (document as any).geogirafe.context.layerManager.getTreeItemByLayerName(name);
    return { hasFilter: !!layer?.hasFilter, advanced: !!layer?.filter?.isAdvancedFilter?.() };
  }, DEMO.layer);
}

/** The advanced filter button of demo_edit in the layer tree (visible when an advanced filter is active) */
export function advancedFilterTreeButton(page: Page): Locator {
  return page.locator('girafe-tree-view button[tip="Open advanced filter tool"]').first();
}
