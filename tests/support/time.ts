import { Page } from '@playwright/test';
import { centerMap, DEMO, mapCoordinateToPagePixel, screenshotPixels, waitForMapRendered } from './helpers';
import { activateLayer, chooseTheme, clickTreeButton, expandGroup } from './layertree';

const [[X, Y], [X_END]] = DEMO.time.line;

/** Middle of the bar of the nth date (from 0) of a time layer */
export const bar = (index: number): [number, number] => [X + 20 * index + 10, Y];

export async function showTimeLayer(page: Page, layer: string) {
  await chooseTheme(page, DEMO.time.theme);
  await expandGroup(page, DEMO.time.group);
  await centerMap(page, [(X + X_END) / 2, Y], 1);
  await activateLayer(page, layer);
}

/** Indexes of the dates drawn on the map */
export async function visibleBars(page: Page): Promise<number[]> {
  await waitForMapRendered(page, 15_000);
  const start = await mapCoordinateToPagePixel(page, [X, Y]);
  const end = await mapCoordinateToPagePixel(page, [X_END, Y]);
  const width = Math.round(end.x - start.x);
  const rgb = await screenshotPixels(page, await page.screenshot({ clip: { x: start.x, y: start.y, width, height: 1 } }));
  const isPurple = (index: number) => {
    const pixel = 3 * Math.round(((index + 0.5) * width) / 50);
    return rgb[pixel] > 150 && rgb[pixel + 1] < 50 && rgb[pixel + 2] > 150;
  };
  return range(0, 49).filter(isPurple);
}

export const range = (first: number, last: number) => Array.from({ length: last - first + 1 }, (_, i) => first + i);

/** Opens the widget of the layer: the inputs of its slider or date picker */
export async function openTimeWidget(page: Page, layer: string) {
  await clickTreeButton(page, layer, 'Define time restriction on layer');
  const widget = page.locator('girafe-time-restriction');
  return {
    lower: widget.locator('#input-lower'),
    upper: widget.locator('#input-upper'),
    lowerLabel: widget.locator('#output-label-lower'),
    upperLabel: widget.locator('#output-label-upper'),
    remove: widget.locator('button[tip="Remove filter"]')
  };
}
