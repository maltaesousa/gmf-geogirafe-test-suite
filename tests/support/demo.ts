import { Page, test } from '@playwright/test';
import { DEMO } from './helpers';
import { activateLayer, deactivateLayer, expandGroup } from './layertree';

/**
 * Activates the demo layers (no layer is active at startup for anonymous users), except the demo data
 * overlapping the test fixtures, so a query only returns the features of the test.
 *
 * The overlapping layers are never activated: GeoGirafe keeps a layer that has been activated then deactivated
 * in the WFS queries of its (non-mixed) WMS group, see deactivateOverlappingDemoData.
 *
 * @param overlapping layers to keep off, by default the polygons (the polygon "Yes !" covers the seed point
 * and the query areas); add DEMO.parentLayer when the test doesn't use the parent (it covers the whole canton)
 */
export async function activateDemoLayers(page: Page, overlapping: string[] = DEMO.overlappingLayers) {
  await expandGroup(page, DEMO.group);
  await deactivateOverlappingDemoData(page, overlapping);
  for (const layer of DEMO.layers.filter((l) => !overlapping.includes(l))) {
    await activateLayer(page, layer);
  }
}

/**
 * Deactivates in the layer tree the demo layers whose features overlap the test fixtures.
 *
 * Must run before the queries: a layer activated then deactivated in a non-mixed WMS group is still queried by
 * GeoGirafe (wmsclient.selectFeatures sends all the layers of the group, active or not).
 */
export async function deactivateOverlappingDemoData(page: Page, overlapping: string[] = DEMO.overlappingLayers) {
  await test.step(`Deactivate the demo data overlapping the test fixtures: ${overlapping.join(', ')}`, async () => {
    await expandGroup(page, DEMO.group);
    for (const layer of overlapping) {
      await deactivateLayer(page, layer);
    }
  });
}
