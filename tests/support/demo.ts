import { Page, test } from '@playwright/test';
import { DEMO } from './helpers';
import { activateLayer, deactivateLayer, expandGroup } from './layertree';

/** @param overlapping layers kept off, so queries only return the test features */
export async function activateDemoLayers(page: Page, overlapping: string[] = DEMO.overlappingLayers) {
  await expandGroup(page, DEMO.group);
  await deactivateOverlappingDemoData(page, overlapping);
  for (const layer of DEMO.layers.filter((l) => !overlapping.includes(l))) {
    await activateLayer(page, layer);
  }
}

/** Before activating the others: GeoGirafe still queries a layer once activated in a non-mixed group */
export async function deactivateOverlappingDemoData(page: Page, overlapping: string[] = DEMO.overlappingLayers) {
  await test.step(`Deactivate the demo data overlapping the test fixtures: ${overlapping.join(', ')}`, async () => {
    await expandGroup(page, DEMO.group);
    for (const layer of overlapping) {
      await deactivateLayer(page, layer);
    }
  });
}
