import { Page, expect } from '@playwright/test';
import { mapCoordinateToPagePixel, openPanel } from './helpers';

/** The tools of the drawing panel, by the id of their button */
export type DrawingTool =
  | 'disable'
  | 'point'
  | 'line'
  | 'polygon'
  | 'square'
  | 'rectangle'
  | 'circle'
  | 'freeline'
  | 'freepolygon'
  | 'text';

/** DrawingShape enum of GeoGirafe (DrawingFeature.type) */
export const SHAPE = {
  Point: 0,
  Polyline: 1,
  Polygon: 2,
  Square: 3,
  Rectangle: 4,
  Disk: 5,
  FreehandPolyline: 6,
  FreehandPolygon: 7,
  Text: 8
};

export type DrawnFeature = {
  id: string;
  name: string;
  type: number;
  selected: boolean;
  measureInformation: string;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  arrowStyle: string;
  arrowPosition: string;
  displayName: boolean;
  geojson: any;
};

export async function openDrawingPanel(page: Page) {
  if (!(await page.locator('girafe-drawing #toolbar').isVisible())) {
    await openPanel(page, 'drawing-panel');
  }
  await page.locator('girafe-drawing #toolbar').waitFor({ state: 'visible' });
}

export async function selectDrawingTool(page: Page, tool: DrawingTool) {
  await page.locator(`girafe-drawing #${tool}`).click();
}

async function pressAt(page: Page, coordinate: [number, number]) {
  const { x, y } = await mapCoordinateToPagePixel(page, coordinate);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(150);
}

/**
 * Draws a shape with the mouse, the coordinates are in EPSG:2056 (map projection).
 * - point, text: one coordinate
 * - line, polygon: the vertices, the drawing is finished with a double click on the last one
 * - circle: center and a point of the circle; square, rectangle: two corners
 * - freeline, freepolygon: the path of the mouse while the button is pressed
 */
export async function drawShape(page: Page, tool: DrawingTool, coordinates: [number, number][]) {
  const countBefore = (await drawnFeatures(page)).length;
  await selectDrawingTool(page, tool);
  if (tool === 'freeline' || tool === 'freepolygon') {
    const first = await mapCoordinateToPagePixel(page, coordinates[0]);
    await page.mouse.move(first.x, first.y);
    await page.mouse.down();
    for (const coordinate of coordinates.slice(1)) {
      const { x, y } = await mapCoordinateToPagePixel(page, coordinate);
      await page.mouse.move(x, y, { steps: 10 });
    }
    await page.mouse.up();
  } else if (tool === 'line' || tool === 'polygon') {
    for (const coordinate of coordinates) {
      await pressAt(page, coordinate);
    }
    const last = await mapCoordinateToPagePixel(page, coordinates[coordinates.length - 1]);
    await page.mouse.dblclick(last.x, last.y);
  } else {
    for (const coordinate of coordinates) {
      await pressAt(page, coordinate);
    }
  }
  await page.waitForFunction(
    (count) => (document as any).geogirafe.state.extendedState.drawing.features.length > count,
    countBefore,
    { timeout: 5_000 }
  );
  // Let the drawing panel set up the modify and select interactions of the new shape
  await page.waitForTimeout(400);
}

export async function drawnFeatures(page: Page): Promise<DrawnFeature[]> {
  return page.evaluate(() =>
    (document as any).geogirafe.state.extendedState.drawing.features.map((f: any) => ({
      id: f.id,
      name: f.name,
      type: f.type,
      selected: f.selected,
      measureInformation: f.measureInformation,
      strokeColor: f.strokeColor,
      fillColor: f.fillColor,
      strokeWidth: f.strokeWidth,
      arrowStyle: f.arrowStyle,
      arrowPosition: f.arrowPosition,
      displayName: f.displayName,
      geojson: JSON.parse(JSON.stringify(f.geojson))
    }))
  );
}

/**
 * The OpenLayers features of the drawing layer, with the texts of their styles
 * (the name and the measures, drawn on the map canvas) and the number of styles (e.g. arrows).
 */
export async function drawingOlFeatures(page: Page) {
  return page.evaluate(() => {
    const g = (document as any).geogirafe;
    const ids = new Set(g.state.extendedState.drawing.features.map((f: any) => f.id));
    const map = g.context.mapManager.getMap();
    const resolution = map.getView().getResolution();
    const result: { id: string; texts: string[]; styleCount: number; geometryType: string }[] = [];
    for (const layer of map.getAllLayers()) {
      const features = layer.getSource?.()?.getFeatures?.() ?? [];
      for (const feature of features) {
        const id = feature.getId?.() ?? feature.get?.('id');
        if (!ids.has(id)) {
          continue;
        }
        const styleFunction = feature.getStyleFunction?.() ?? layer.getStyleFunction?.();
        let styles = styleFunction ? styleFunction(feature, resolution) : [];
        styles = Array.isArray(styles) ? styles : [styles];
        const texts = styles
          .map((s: any) => s?.getText?.()?.getText?.())
          .flat()
          .filter((t: any) => typeof t === 'string' && t.length > 0);
        result.push({ id, texts, styleCount: styles.length, geometryType: feature.getGeometry()?.getType() });
      }
    }
    return result;
  });
}

/** All the texts drawn for the drawing features, joined */
export async function drawingTexts(page: Page): Promise<string> {
  return (await drawingOlFeatures(page)).flatMap((f) => f.texts).join('\n');
}

/** Selects a drawn feature in the drawing list (to change its appearance) */
export async function toggleFeatureInList(page: Page, featureId: string) {
  await page.locator(`girafe-drawing [id="f-select-${featureId}"]`).click();
}

/** Accepts the next GeoGirafe confirmation (gConfirm) */
export async function confirmModal(page: Page) {
  await page.locator('girafe-modals button:visible', { hasText: /^(Yes|Ok)$/ }).first().click();
}

/** Sets the color of a vanilla-picker color picker button (e.g. #strokePicker of the drawing panel) */
export async function pickColor(page: Page, host: string, buttonId: string, hex: string) {
  await page.locator(`${host} #${buttonId}`).click();
  const picker = page.locator(`${host} .picker_wrapper:visible`).first();
  const editor = picker.locator('.picker_editor input');
  await editor.fill(hex);
  // Enter applies the color and closes the picker
  await editor.press('Enter');
  await expect(page.locator(`${host} .picker_wrapper:visible`)).toHaveCount(0);
}

/** Opens the right click menu of the map at a coordinate and clicks one of its entries */
export async function contextMenuEntry(page: Page, coordinate: [number, number], entry: string) {
  const { x, y } = await mapCoordinateToPagePixel(page, coordinate);
  await page.mouse.click(x, y, { button: 'right' });
  await page.locator('.contextmenu .menu-entry:visible', { hasText: entry }).first().click();
}

/** Drags with the mouse from a coordinate to another one */
export async function dragOnMap(page: Page, from: [number, number], to: [number, number], modifiers: string[] = []) {
  const a = await mapCoordinateToPagePixel(page, from);
  const b = await mapCoordinateToPagePixel(page, to);
  // Hover first, so that the interactions detect the vertex or segment under the pointer
  await page.mouse.move(a.x - 5, a.y - 5);
  await page.mouse.move(a.x, a.y, { steps: 3 });
  for (const key of modifiers) {
    await page.keyboard.down(key);
  }
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await page.mouse.up();
  for (const key of modifiers) {
    await page.keyboard.up(key);
  }
}

/** Sets a fixed dimension (girafe-fixed-dimension) of the drawing panel */
export async function setFixedDimension(page: Page, id: string, value: string, unit?: 'm' | 'km') {
  const component = page.locator(`girafe-drawing #${id}`);
  const input = component.locator('#fixedValue');
  if (await input.isDisabled()) {
    await component.locator('button').first().click();
  }
  await input.fill(value);
  if (unit) {
    await component.locator('#dimensionUnits').selectOption({ label: unit });
  }
}

/** Length of a LineString, perimeter segments of a Polygon, in map units (EPSG:2056 = meters) */
export function segmentLengths(coordinates: number[][]): number[] {
  const lengths: number[] = [];
  for (let i = 1; i < coordinates.length; i++) {
    lengths.push(Math.hypot(coordinates[i][0] - coordinates[i - 1][0], coordinates[i][1] - coordinates[i - 1][1]));
  }
  return lengths;
}

/** The geometry of the OpenLayers feature of a drawing, as drawn on the map */
export async function olGeometry(page: Page, featureId: string): Promise<any> {
  return page.evaluate((id) => {
    const map = (document as any).geogirafe.context.mapManager.getMap();
    for (const layer of map.getAllLayers()) {
      for (const feature of layer.getSource?.()?.getFeatures?.() ?? []) {
        if (feature.getId?.() === id) {
          const geometry = feature.getGeometry();
          return geometry.getType() === 'Circle'
            ? { type: 'Circle', center: geometry.getCenter(), radius: geometry.getRadius() }
            : { type: geometry.getType(), coordinates: geometry.getCoordinates() };
        }
      }
    }
    return null;
  }, featureId);
}
