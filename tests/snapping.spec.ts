import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { DEMO, centerMap, mapCoordinateToPagePixel, treeItem } from './support/helpers';
import { drawnFeatures, openDrawingPanel, selectDrawingTool } from './support/drawing';
import { dropFileOnViewport, kmlFile, NEUCHATEL } from './support/external-data';

const CENTER = DEMO.seedPoint;
const at = (dx: number, dy: number): [number, number] => [CENTER[0] + dx, CENTER[1] + dy];

/** Draws a line, the vertices are given in pixels relative to map coordinates (offsets simulate an imprecise pointer) */
async function drawLine(page: Page, vertices: { coordinate: [number, number]; offset?: [number, number] }[]) {
  const count = (await drawnFeatures(page)).length;
  await selectDrawingTool(page, 'line');
  let last = { x: 0, y: 0 };
  for (const vertex of vertices) {
    const p = await mapCoordinateToPagePixel(page, vertex.coordinate);
    last = { x: p.x + (vertex.offset?.[0] ?? 0), y: p.y + (vertex.offset?.[1] ?? 0) };
    await page.mouse.move(last.x - 3, last.y - 3);
    await page.mouse.move(last.x, last.y, { steps: 3 });
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(150);
  }
  await page.mouse.dblclick(last.x, last.y);
  await expect.poll(async () => (await drawnFeatures(page)).length).toBe(count + 1);
  const features = await drawnFeatures(page);
  return features[features.length - 1].geojson.geometry.coordinates as number[][];
}

/** Distance from a point to a segment */
function distanceToSegment(p: number[], a: number[], b: number[]) {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

test.describe('Snapping', () => {
  test('#164 Snapping while drawing, on drawings and on an imported KML', async ({ page }) => {
    let firstLine: number[][] = [];

    await test.step('1-2. Open the drawing tool and draw a line', async () => {
      await centerMap(page, CENTER, 2);
      await openDrawingPanel(page);
      firstLine = await drawLine(page, [{ coordinate: at(-300, 0) }, { coordinate: at(300, 0) }]);
    });

    await test.step('3. Draw a second line ending near the end of the first one: the points are exactly superposed', async () => {
      const line = await drawLine(page, [{ coordinate: at(-300, 300) }, { coordinate: at(300, 0), offset: [4, -4] }]);
      expect(line[line.length - 1]).toEqual(firstLine[1]);
    });

    await test.step('4. Draw a line ending near the middle of the first line: the end is exactly on the line', async () => {
      const line = await drawLine(page, [{ coordinate: at(0, -300) }, { coordinate: at(0, 0), offset: [0, 5] }]);
      expect(distanceToSegment(line[line.length - 1], firstLine[0], firstLine[1])).toBeLessThan(0.01);
    });

    await test.step('5-6. Import a KML and repeat on a line of the KML file', async () => {
      await dropFileOnViewport(page, 'pw.kml', 'application/vnd.google-earth.kml+xml', kmlFile());
      await expect(treeItem(page, 'pw.kml')).toBeVisible();
      // Vertices of the KML line, in the map projection
      const kmlVertices: number[][] = await page.evaluate((lonLats) => {
        const map = (document as any).geogirafe.context.mapManager.getMap();
        for (const layer of map.getAllLayers()) {
          for (const feature of layer.getSource?.()?.getFeatures?.() ?? []) {
            if (feature.get('name') === 'pw kml line') {
              return feature.getGeometry().getCoordinates().map((c: number[]) => c.slice(0, 2));
            }
          }
        }
        return lonLats;
      }, NEUCHATEL.line);
      const end = kmlVertices[1] as [number, number];
      await centerMap(page, end, 2);
      await openDrawingPanel(page);
      const line = await drawLine(page, [
        { coordinate: [end[0] - 200, end[1] - 200] },
        { coordinate: end, offset: [4, 4] }
      ]);
      const last = line[line.length - 1];
      expect(Math.hypot(last[0] - end[0], last[1] - end[1]), 'snapped on the KML vertex').toBeLessThan(0.01);
    });
  });
});
