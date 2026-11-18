import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import {
  DEMO,
  centerMap,
  clickOnMap,
  getView,
  mapCoordinateToPagePixel,
  openPanel,
  patchConfig,
  patchThemes,
  findTreeItems,
  treeItem
} from './support/helpers';
import {
  DrawingTool,
  SHAPE,
  confirmModal,
  contextMenuEntry,
  dragOnMap,
  drawShape,
  drawingOlFeatures,
  drawingTexts,
  drawnFeatures,
  olGeometry,
  openDrawingPanel,
  pickColor,
  segmentLengths,
  selectDrawingTool,
  setFixedDimension,
  toggleFeatureInList
} from './support/drawing';
import { dropFileOnViewport, geojsonFile } from './support/external-data';

const CENTER = DEMO.seedPoint;
/** Resolution of 2 m/px: the map shows about 1.8 x 1.6 km around the center */
const RESOLUTION = 2;

const at = (dx: number, dy: number): [number, number] => [CENTER[0] + dx, CENTER[1] + dy];

const SHAPES: Record<string, { tool: DrawingTool; type: number; coordinates: [number, number][] }> = {
  point: { tool: 'point', type: SHAPE.Point, coordinates: [at(-300, 300)] },
  line: { tool: 'line', type: SHAPE.Polyline, coordinates: [at(-300, 0), at(0, 100), at(300, 0)] },
  polygon: { tool: 'polygon', type: SHAPE.Polygon, coordinates: [at(-400, -400), at(-100, -400), at(-100, -200)] },
  circle: { tool: 'circle', type: SHAPE.Disk, coordinates: [at(300, 300), at(400, 300)] },
  rectangle: { tool: 'rectangle', type: SHAPE.Rectangle, coordinates: [at(100, -400), at(300, -200)] },
  text: { tool: 'text', type: SHAPE.Text, coordinates: [at(0, 400)] }
};

async function lastFeature(page: Page) {
  const features = await drawnFeatures(page);
  return features[features.length - 1];
}

async function olFeature(page: Page, id: string) {
  const feature = (await drawingOlFeatures(page)).find((f) => f.id === id);
  expect(feature, `OpenLayers feature ${id}`).toBeTruthy();
  return feature!;
}

/** Waits for a download triggered by an action and returns its name and content */
async function download(page: Page, action: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent('download'), action()]);
  const stream = await file.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(chunk as Buffer);
  }
  const content = Buffer.concat(chunks).toString('utf-8');
  return { name: file.suggestedFilename(), content, bom: content.startsWith('\ufeff'), text: content.replace(/^\ufeff/, '') };
}

test.describe('Drawing and measure', () => {
  test.beforeEach(async ({ page }) => {
    await centerMap(page, CENTER, RESOLUTION);
  });

  for (const [shapeName, shape] of Object.entries(SHAPES)) {
    test(`#37 Draw a feature (${shapeName})`, async ({ page }) => {
      const queries: string[] = [];
      await test.step('Activate the demo layer, to be able to detect a query', async () => {
        await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
        await treeItem(page, DEMO.layer).click();
        page.on('request', (request) => {
          if (request.method() === 'POST' && request.url().includes('mapserv_proxy')) {
            queries.push(request.url());
          }
        });
      });

      await test.step(`1. Draw a ${shapeName}`, async () => {
        await openDrawingPanel(page);
        if (shape.tool === 'text') {
          await selectDrawingTool(page, 'text');
          await page.locator('girafe-drawing #drawingText').fill('Hello GeoGirafe');
        }
        await drawShape(page, shape.tool, shape.coordinates);
        const feature = await lastFeature(page);
        expect(feature.type).toBe(shape.type);
        if (shape.tool === 'text') {
          expect(feature.name).toBe('Hello GeoGirafe');
        }
      });

      await test.step('1b. No query is done while drawing', async () => {
        expect(queries, 'WFS GetFeature requests while drawing').toHaveLength(0);
        expect(await page.evaluate(() => (document as any).geogirafe.state.selection.selectedFeatures.length)).toBe(0);
      });

      const feature = await lastFeature(page);

      if (shape.tool !== 'text') {
        await test.step('2. Change its size', async () => {
          await page.locator('girafe-drawing #optionsStrokeWidth').fill('7');
          expect((await lastFeature(page)).strokeWidth).toBe(7);
        });

        await test.step('3. Change its color', async () => {
          await pickColor(page, 'girafe-drawing', 'strokePicker', '#0000ff');
          expect((await lastFeature(page)).strokeColor.toLowerCase()).toMatch(/^#0000ff/);
        });

        await test.step('4. Display coordinate / measure', async () => {
          const texts = (await olFeature(page, feature.id)).texts.join(' ');
          if (shape.tool === 'point') {
            expect(texts).toMatch(/E 2557\d{3}\.\d{2}\s+N 1211\d{3}\.\d{2}/);
          } else {
            expect(texts).toMatch(/\d+\.\d+ (m|km|m²|km²)/);
          }
        });
      }

      await test.step('5. Display label', async () => {
        const name = (await lastFeature(page)).name;
        expect((await olFeature(page, feature.id)).texts.join(' ')).toContain(name);
        if (shape.tool !== 'text') {
          await page.locator('girafe-drawing #visibleIconName').click();
          expect((await lastFeature(page)).displayName).toBe(false);
          expect((await olFeature(page, feature.id)).texts.join(' ')).not.toContain(name);
          await page.locator('girafe-drawing #visibleIconName').click();
          expect((await olFeature(page, feature.id)).texts.join(' ')).toContain(name);
        }
      });

      await test.step('6. Close the panel: the drawing stays', async () => {
        await openPanel(page, 'drawing-panel');
        await expect(page.locator('girafe-drawing #toolbar')).toBeHidden();
        expect((await drawnFeatures(page)).map((f) => f.id)).toContain(feature.id);
        await olFeature(page, feature.id);
      });
    });
  }

  test('#38 Line arrows', async ({ page }) => {
    let featureId = '';
    let stylesWithoutArrow = 0;

    await test.step('1. Draw a line and open its options', async () => {
      await openDrawingPanel(page);
      await drawShape(page, 'line', SHAPES.line.coordinates);
      featureId = (await lastFeature(page)).id;
      stylesWithoutArrow = (await olFeature(page, featureId)).styleCount;
      await expect(page.locator('girafe-drawing #arrow-style')).toBeEnabled();
    });

    await test.step('2-3. Arrows on none, one side, other side and both sides, on whole line, each and mid segment', async () => {
      for (const style of ['start', 'end', 'both']) {
        for (const position of ['whole', 'each', 'mid']) {
          await page.locator('girafe-drawing #arrow-style').selectOption(style);
          await page.locator('girafe-drawing #arrow-position').selectOption(position);
          const feature = await lastFeature(page);
          expect([feature.arrowStyle, feature.arrowPosition]).toEqual([style, position]);
          expect((await olFeature(page, featureId)).styleCount, `${style}/${position}`).toBeGreaterThan(stylesWithoutArrow);
        }
      }
      await page.locator('girafe-drawing #arrow-style').selectOption('none');
      expect((await olFeature(page, featureId)).styleCount).toBe(stylesWithoutArrow);
      await page.locator('girafe-drawing #arrow-style').selectOption('both');
      await page.locator('girafe-drawing #arrow-position').selectOption('each');
    });

    await test.step('4. Edit the line: the arrows follow the line', async () => {
      const before = (await olFeature(page, featureId)).styleCount;
      await dragOnMap(page, SHAPES.line.coordinates[1], at(0, 250));
      const feature = await lastFeature(page);
      expect(feature.geojson.geometry.coordinates[1][1]).toBeGreaterThan(CENTER[1] + 200);
      expect((await olFeature(page, featureId)).styleCount).toBe(before);
    });

    await test.step('5. The arrows are printed', async () => {
      const specPromise = page.waitForRequest((r) => r.url().includes('printproxy/report'));
      await openPanel(page, 'print-panel');
      await page.locator('girafe-print #export-pdf').click();
      const spec = JSON.parse((await specPromise).postData() ?? '{}');
      const geojsonLayers = spec.attributes.map.layers.filter((l: any) => l.type === 'geojson');
      expect(geojsonLayers.length, 'drawing layer printed').toBeGreaterThan(0);
      // The arrow heads are printed as additional line features (2 arrows on each of the 2 segments)
      const features = geojsonLayers.flatMap((l: any) => l.geoJson.features);
      expect(features.length, 'line + arrow heads').toBe(1 + 4);
    });
  });

  for (const order of ['#39 Click first, then define the dimensions', '#40 Define the dimensions, then click'] as const) {
    const clickFirst = order.startsWith('#39');
    test(`${order} (length-defined geometry)`, async ({ page }) => {
      await openDrawingPanel(page);

      for (const tool of ['line', 'polygon'] as const) {
        await test.step(`${tool}: length of the segments fixed to 150 m`, async () => {
          await selectDrawingTool(page, tool);
          const a = await mapCoordinateToPagePixel(page, at(-300, 0));
          if (clickFirst) {
            await page.mouse.click(a.x, a.y);
            await setFixedDimension(page, 'fixedLineLength', '150');
          } else {
            await setFixedDimension(page, 'fixedLineLength', '150');
            await page.mouse.click(a.x, a.y);
          }
          for (const c of [at(0, 50), at(100, 400)]) {
            const p = await mapCoordinateToPagePixel(page, c);
            await page.mouse.click(p.x, p.y);
          }
          if (tool === 'line') {
            const last = await mapCoordinateToPagePixel(page, at(100, 400));
            await page.mouse.dblclick(last.x, last.y);
          } else {
            // The last vertex is placed at the fixed length: the polygon is closed on its first vertex
            await page.mouse.click(a.x, a.y);
          }
          await expect.poll(async () => (await lastFeature(page))?.type).toBe(tool === 'line' ? SHAPE.Polyline : SHAPE.Polygon);
          const feature = await lastFeature(page);
          const coordinates = tool === 'line' ? feature.geojson.geometry.coordinates : feature.geojson.geometry.coordinates[0];
          const lengths = segmentLengths(coordinates).slice(0, 2);
          for (const length of lengths) {
            expect(length).toBeCloseTo(150, -1);
          }
        });
      }

      await test.step('rectangle: width 200 m and height 100 m', async () => {
        await selectDrawingTool(page, 'rectangle');
        const a = await mapCoordinateToPagePixel(page, at(-200, -300));
        if (clickFirst) {
          await page.mouse.click(a.x, a.y);
        }
        await setFixedDimension(page, 'fixedRectangleWidth', '200');
        await setFixedDimension(page, 'fixedRectangleHeight', '100');
        if (!clickFirst) {
          await page.mouse.click(a.x, a.y);
        }
        const b = await mapCoordinateToPagePixel(page, at(300, -100));
        await page.mouse.click(b.x, b.y);
        const ring = (await lastFeature(page)).geojson.geometry.coordinates[0];
        const xs = ring.map((c: number[]) => c[0]);
        const ys = ring.map((c: number[]) => c[1]);
        expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(200, -1);
        expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(100, -1);
      });

      await test.step('4. Change unit: 0.25 km gives segments of 250 m', async () => {
        await selectDrawingTool(page, 'line');
        await setFixedDimension(page, 'fixedLineLength', '0.25', 'km');
        for (const c of [at(-300, 300), at(0, 300)]) {
          const p = await mapCoordinateToPagePixel(page, c);
          await page.mouse.click(p.x, p.y);
        }
        const last = await mapCoordinateToPagePixel(page, at(0, 300));
        await page.mouse.dblclick(last.x, last.y);
        const lengths = segmentLengths((await lastFeature(page)).geojson.geometry.coordinates);
        expect(lengths[0]).toBeCloseTo(250, -1);
      });
    });
  }

  test('#41 Drawing is a layer in the layertree', async ({ page }) => {
    await test.step('When drawing, the layer is added to the layertree', async () => {
      await openDrawingPanel(page);
      await drawShape(page, 'point', SHAPES.point.coordinates);
      await expect(treeItem(page, 'My Drawing')).toBeVisible();
    });

    await test.step('The drawing layer is pinned to the top of the layertree', async () => {
      await dropFileOnViewport(page, 'pw.geojson', 'application/geo+json', geojsonFile());
      await expect(treeItem(page, 'pw.geojson')).toBeVisible();
      const firstTheme = await page.locator('girafe-tree-view girafe-tree-view-theme span[i18n]').first().getAttribute('i18n');
      expect(firstTheme).toBe('Drawings');
    });
  });

  test('#42 Edit a feature', async ({ page }) => {
    await openDrawingPanel(page);

    await test.step('1-2. Edit a point: it can be moved', async () => {
      await drawShape(page, 'point', [at(-300, 300)]);
      await dragOnMap(page, at(-300, 300), at(-200, 200));
      const [x, y] = (await lastFeature(page)).geojson.geometry.coordinates;
      expect(x).toBeCloseTo(CENTER[0] - 200, -1);
      expect(y).toBeCloseTo(CENTER[1] + 200, -1);
    });

    await test.step('3-4. Edit a line: move a vertex and add a vertex', async () => {
      await drawShape(page, 'line', [at(-300, 0), at(300, 0)]);
      await dragOnMap(page, at(300, 0), at(300, -100));
      let coordinates = (await lastFeature(page)).geojson.geometry.coordinates;
      expect(coordinates[1][1]).toBeCloseTo(CENTER[1] - 100, -1);
      // Dragging the middle of a segment creates a new vertex
      await dragOnMap(page, at(0, -50), at(0, 100));
      coordinates = (await lastFeature(page)).geojson.geometry.coordinates;
      expect(coordinates).toHaveLength(3);
    });

    await test.step('5-6. Edit a polygon: move a vertex and add a vertex', async () => {
      await drawShape(page, 'polygon', [at(-400, -400), at(-100, -400), at(-100, -200)]);
      await dragOnMap(page, at(-100, -200), at(0, -100));
      let ring = (await lastFeature(page)).geojson.geometry.coordinates[0];
      expect(ring.some((c: number[]) => Math.abs(c[0] - CENTER[0]) < 10 && Math.abs(c[1] - (CENTER[1] - 100)) < 10)).toBe(true);
      const verticesBefore = ring.length;
      await dragOnMap(page, at(-250, -400), at(-250, -500));
      ring = (await lastFeature(page)).geojson.geometry.coordinates[0];
      expect(ring.length).toBe(verticesBefore + 1);
    });

    await test.step('7-8. Edit a circle: resize it and move it (right click > Move Shape)', async () => {
      await drawShape(page, 'circle', [at(300, 300), at(400, 300)]);
      const id = (await lastFeature(page)).id;
      await dragOnMap(page, at(400, 300), at(450, 300));
      expect((await lastFeature(page)).geojson.geometry.radius, 'circle resized').toBeCloseTo(150, -1);
      const before = (await lastFeature(page)).geojson.geometry;
      await contextMenuEntry(page, at(300, 300), 'Move Shape');
      await dragOnMap(page, at(300, 300), at(200, 200));
      await clickOnMap(page, at(-500, 500));
      const drawn = await olGeometry(page, id);
      expect(drawn.center[0], 'circle moved on the map').toBeCloseTo(CENTER[0] + 200, -1);
      expect(drawn.radius).toBeCloseTo(before.radius, 0);
      const moved = (await lastFeature(page)).geojson.geometry;
      expect.soft(moved.center[0], 'moved circle saved in the drawing (used to share, export and print)').toBeCloseTo(
        CENTER[0] + 200,
        -1
      );

    });

    await test.step('9-10. Edit a rectangle: resize it by a corner and move it (right click > Move Shape)', async () => {
      await drawShape(page, 'rectangle', [at(100, -400), at(300, -200)]);
      const id = (await lastFeature(page)).id;
      await dragOnMap(page, at(300, -200), at(400, -200));
      let ring = (await lastFeature(page)).geojson.geometry.coordinates[0];
      expect(Math.max(...ring.map((c: number[]) => c[0])), 'rectangle resized').toBeCloseTo(CENTER[0] + 400, -1);
      const minY = Math.min(...ring.map((c: number[]) => c[1]));
      const inside: [number, number] = [CENTER[0] + 250, minY + 50];
      await contextMenuEntry(page, inside, 'Move Shape');
      await dragOnMap(page, inside, [inside[0], inside[1] - 50]);
      await clickOnMap(page, at(-500, 500));
      const drawn = (await olGeometry(page, id)).coordinates[0];
      expect(Math.min(...drawn.map((c: number[]) => c[1])), 'rectangle moved on the map').toBeCloseTo(minY - 50, -1);
      ring = (await lastFeature(page)).geojson.geometry.coordinates[0];
      expect.soft(Math.min(...ring.map((c: number[]) => c[1])), 'moved rectangle saved in the drawing').toBeCloseTo(minY - 50, -1);
    });
  });

  for (const shape of ['polygon', 'line', 'rectangle'] as const) {
    test(`#43 Miscellaneous: 1. Rotate the ${shape}`, async ({ page }) => {
      await openDrawingPanel(page);
      await test.step(`1. Rotate the ${shape} (right click > Rotate/Scale Shape)`, async () => {
        await drawShape(page, SHAPES[shape].tool, SHAPES[shape].coordinates);
        const { id } = await lastFeature(page);
        const before = JSON.stringify((await olGeometry(page, id)).coordinates);
        // The shape entries of the menu are shown for a right click on the shape (inside a polygon)
        const target: Record<typeof shape, [number, number]> = {
          polygon: at(-150, -350),
          line: SHAPES.line.coordinates[1],
          rectangle: at(200, -300)
        };
        await contextMenuEntry(page, target[shape], 'Rotate/Scale Shape');
        // The rotate handle of ol-ext Transform is drawn just outside the bottom right corner of the bounding box
        const coordinates = SHAPES[shape].coordinates;
        const corner = await mapCoordinateToPagePixel(page, [
          Math.max(...coordinates.map((c) => c[0])),
          Math.min(...coordinates.map((c) => c[1]))
        ]);
        await page.mouse.move(corner.x + 10, corner.y + 10);
        await page.mouse.down();
        await page.mouse.move(corner.x + 50, corner.y - 70, { steps: 10 });
        await page.mouse.up();
        await clickOnMap(page, at(-600, 600));
        const rotated = JSON.stringify((await olGeometry(page, id)).coordinates);
        expect(rotated, 'shape rotated on the map').not.toBe(before);
        expect.soft(
          JSON.stringify((await drawnFeatures(page)).find((f) => f.id === id)!.geojson.geometry.coordinates),
          'rotated shape saved in the drawing (used to share, export and print)'
        ).toBe(rotated);
      });
    });
  }

  test('#43 Miscellaneous: 2-4. Export a circle, remove features, translations', async ({ page }) => {
    await openDrawingPanel(page);

    await test.step('2. Export a circle as KML and GeoJSON', async () => {
      await drawShape(page, 'polygon', SHAPES.polygon.coordinates);
      await drawShape(page, 'circle', SHAPES.circle.coordinates);
      const kml = await download(page, () => page.locator('girafe-drawing #optionsExportLine button', { hasText: 'KML' }).click());
      expect(kml.name).toMatch(/\.kml$/);
      expect(kml.content).toContain('<Polygon>');
      const geojson = await download(page, () =>
        page.locator('girafe-drawing #optionsExportLine button', { hasText: 'GeoJson' }).click()
      );
      expect(geojson.name).toMatch(/\.geojson$/);
      expect(JSON.parse(geojson.text).features[0].geometry.type).toBe('Polygon');
    });

    await test.step('3. Remove one feature, then all features', async () => {
      const count = (await drawnFeatures(page)).length;
      const id = (await lastFeature(page)).id;
      await page.locator(`girafe-drawing [id="f-${id}"] button[tip="Delete shape"]`).click();
      await confirmModal(page);
      expect(await drawnFeatures(page)).toHaveLength(count - 1);
      await page.locator('girafe-drawing button[tip="Delete all shapes"]').click();
      await confirmModal(page);
      expect(await drawnFeatures(page)).toHaveLength(0);
    });

    await test.step('4. Translations are made', async () => {
      const title = page.locator('girafe-drawing span[i18n="Drawing List"]');
      const english = (await title.textContent()) ?? '';
      expect(english).not.toBe('');
      expect(english, 'technical key not displayed').not.toBe('Drawing List');
      await page.evaluate(() => ((document as any).geogirafe.state.language = 'fr'));
      await expect(title).not.toHaveText(english);
      await expect(title).not.toHaveText('');
    });
  });

  test('#44 Recenter and rezoom the map on a feature', async ({ page }) => {
    let featureId = '';
    await test.step('1. Draw a geometry', async () => {
      await openDrawingPanel(page);
      await drawShape(page, 'polygon', SHAPES.polygon.coordinates);
      featureId = (await lastFeature(page)).id;
    });

    await test.step('2. Close: the geometry stays', async () => {
      await openPanel(page, 'drawing-panel');
      expect((await drawnFeatures(page)).map((f) => f.id)).toContain(featureId);
    });

    await test.step('3. Pan and zoom the map, the geometry is not visible any more', async () => {
      await centerMap(page, [2600000, 1200000], 50);
    });

    await test.step('4. Click on the "recenter" icon: the map is centered and zoomed on the geometry', async () => {
      await openPanel(page, 'drawing-panel');
      await page.locator(`girafe-drawing [id="f-${featureId}"] button[tip="Center on shape"]`).click();
      await expect
        .poll(async () => {
          const view = await getView(page);
          return Math.hypot(view.center[0] - (CENTER[0] - 250), view.center[1] - (CENTER[1] - 300)) < 100 && view.resolution < 5;
        })
        .toBe(true);
    });
  });

  test('#46 Share a drawing and edit it', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    let shortUrl = '';

    await test.step('Draw a polygon and share the map', async () => {
      await openDrawingPanel(page);
      await drawShape(page, 'polygon', SHAPES.polygon.coordinates);
      await page.locator('girafe-drawing #optionsTitle').fill('Shared polygon');
      await openPanel(page, 'share-panel');
      await page.locator('girafe-share #btn-copy-short').click();
      await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/s\/\w+/);
      shortUrl = await page.evaluate(() => navigator.clipboard.readText());
    });

    await test.step('Open the link: the drawing is there and can be edited', async () => {
      const other = await context.newPage();
      await other.goto(shortUrl);
      await other.locator('div#splash-screen').waitFor({ state: 'detached' });
      await expect.poll(async () => (await drawnFeatures(other)).map((f) => f.name)).toContain('Shared polygon');
      await openDrawingPanel(other);
      const feature = (await drawnFeatures(other)).find((f) => f.name === 'Shared polygon')!;
      await toggleFeatureInList(other, feature.id);
      await other.locator('girafe-drawing #optionsTitle').fill('Edited polygon');
      await other.locator('girafe-drawing #optionsStrokeWidth').fill('9');
      const edited = (await drawnFeatures(other)).find((f) => f.id === feature.id)!;
      expect([edited.name, edited.strokeWidth]).toEqual(['Edited polygon', 9]);
    });
  });

  test('#208 Convert a local file into a drawing', async ({ page }) => {
    await test.step('1. Drag and drop a GeoJSON file on the map', async () => {
      await dropFileOnViewport(page, 'pw.geojson', 'application/geo+json', geojsonFile());
      await expect(treeItem(page, 'pw.geojson')).toBeVisible();
    });

    await test.step('2. Convert the local layer into a drawing', async () => {
      await treeItem(page, 'pw.geojson').hover();
      await page.locator('girafe-tree-view button[tip="Convert to drawing"]:visible').first().click();
      await expect(treeItem(page, 'pw.geojson')).toBeHidden();
      const features = await drawnFeatures(page);
      expect(features.map((f) => f.type).sort()).toEqual([SHAPE.Point, SHAPE.Polyline, SHAPE.Polygon].sort());
    });

    await test.step('The features can be edited like any drawing', async () => {
      await openDrawingPanel(page);
      const polygon = (await drawnFeatures(page)).find((f) => f.type === SHAPE.Polygon)!;
      await toggleFeatureInList(page, polygon.id);
      await page.locator('girafe-drawing #optionsStrokeWidth').fill('5');
      expect((await drawnFeatures(page)).find((f) => f.id === polygon.id)!.strokeWidth).toBe(5);
    });
  });

  test('#209 Drawing improvements', async ({ page }) => {
    await openDrawingPanel(page);

    await test.step('1. Draw a text: options not applicable to text are disabled', async () => {
      await selectDrawingTool(page, 'text');
      await page.locator('girafe-drawing #drawingText').fill('A text');
      await drawShape(page, 'text', SHAPES.text.coordinates);
      await expect(page.locator('girafe-drawing #strokePicker')).toBeDisabled();
      await expect(page.locator('girafe-drawing #fillPicker')).toBeDisabled();
      await expect(page.locator('girafe-drawing #measure-information')).toBeDisabled();
      await expect(page.locator('girafe-drawing #optionsLineLines')).toHaveClass(/disabled/);
    });

    await test.step('2. While drawing, right click: no context menu', async () => {
      await selectDrawingTool(page, 'line');
      const p = await mapCoordinateToPagePixel(page, at(-200, -200));
      await page.mouse.click(p.x, p.y);
      await page.mouse.click(p.x + 50, p.y, { button: 'right' });
      await page.waitForTimeout(500);
      expect(await page.evaluate(() => (document as any).geogirafe.state.extendedState.mapcontextmenu?.visible ?? false)).toBe(false);
      await expect(page.locator('.contextmenu .menu-entry:visible')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await selectDrawingTool(page, 'disable');
    });

    await test.step('3. Click on a drawn feature: it gets selected', async () => {
      await drawShape(page, 'polygon', SHAPES.polygon.coordinates);
      const id = (await lastFeature(page)).id;
      // Drawing another shape selects the new one only
      await drawShape(page, 'rectangle', SHAPES.rectangle.coordinates);
      expect((await drawnFeatures(page)).find((f) => f.id === id)!.selected).toBe(false);
      await clickOnMap(page, at(-150, -350));
      await expect.poll(async () => (await drawnFeatures(page)).find((f) => f.id === id)!.selected).toBe(true);
    });

    await test.step('4. Export a circle as KML: the file is valid', async () => {
      await drawShape(page, 'circle', SHAPES.circle.coordinates);
      const kml = await download(page, () => page.locator('girafe-drawing #optionsExportLine button', { hasText: 'KML' }).click());
      const parsed = await page.evaluate((text) => {
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        return { error: !!doc.querySelector('parsererror'), polygons: doc.getElementsByTagName('Polygon').length };
      }, kml.content);
      expect(parsed).toEqual({ error: false, polygons: 1 });
    });

    await test.step('5. Delete the drawing layer from the layertree: confirmation, then the drawings are removed', async () => {
      await treeItem(page, 'My Drawing').hover();
      await page.locator('girafe-tree-view button[tip="Remove layer"]:visible').first().click();
      await expect(page.getByText('Do you want to remove all features?')).toBeVisible();
      await confirmModal(page);
      await expect.poll(async () => (await drawnFeatures(page)).length).toBe(0);
    });
  });

  test('#222 Measure detail level', async ({ page }) => {
    await openDrawingPanel(page);
    for (const shape of ['line', 'polygon', 'circle'] as const) {
      await test.step(`1-2. ${shape}: measures according to None / Simple / Full`, async () => {
        await drawShape(page, SHAPES[shape].tool, SHAPES[shape].coordinates);
        const { id, name } = await lastFeature(page);
        const measures = async () =>
          (await olFeature(page, id)).texts
            .join('\n')
            .split('\n')
            .filter((t) => t !== name && /\d/.test(t));

        await page.locator('girafe-drawing #measure-information').selectOption('none');
        expect(await measures(), 'none').toHaveLength(0);

        await page.locator('girafe-drawing #measure-information').selectOption('simple');
        const simple = await measures();
        expect(simple.length, 'simple').toBeGreaterThan(0);

        await page.locator('girafe-drawing #measure-information').selectOption('full');
        const full = await measures();
        if (shape === 'circle') {
          // The radius with simple, the radius and the azimuth with full
          expect(simple.join(' ')).not.toMatch(/°/);
          expect(full.join(' ')).toMatch(/°/);
        } else {
          expect(full.length, 'full has more information than simple').toBeGreaterThan(simple.length);
        }
      });
    }
  });

  test('#223 Measure units and accuracy', async ({ page }) => {
    await openDrawingPanel(page);

    await test.step('Short line: meters with 2 decimals', async () => {
      await drawShape(page, 'line', [at(-100, 0), at(100, 0)]);
      expect(await drawingTexts(page)).toMatch(/\b\d{3}\.\d{2} m\b/);
    });

    await test.step('Long line (more than 2 km): kilometers with 2 decimals', async () => {
      await centerMap(page, CENTER, 10);
      await drawShape(page, 'line', [at(-2000, -1000), at(2000, -1000)]);
      const { id } = await lastFeature(page);
      expect((await olFeature(page, id)).texts.join(' ')).toMatch(/\b4\.0\d km\b/);
    });

    await test.step('Small polygon: m²', async () => {
      await centerMap(page, CENTER, RESOLUTION);
      await drawShape(page, 'polygon', [at(0, 0), at(50, 0), at(50, 50)]);
      const { id } = await lastFeature(page);
      expect((await olFeature(page, id)).texts.join(' ')).toMatch(/\b\d+\.\d{2} m²/);
    });

    await test.step('Large polygon: km²', async () => {
      await drawShape(page, 'polygon', [at(-400, -400), at(400, -400), at(400, 400)]);
      const { id } = await lastFeature(page);
      expect((await olFeature(page, id)).texts.join(' ')).toMatch(/\b0\.\d{2} km²/);
    });
  });

  test('#224 Azimuth of circles (measure level "Full")', async ({ page }) => {
    test.info().annotations.push({
      type: 'note',
      description: 'Since the measure detail level (#222), the azimuth is only displayed with "Full"'
    });
    await openDrawingPanel(page);
    await drawShape(page, 'circle', [at(0, 0), at(100, 0)]);
    const { id } = await lastFeature(page);
    await page.locator('girafe-drawing #measure-information').selectOption('full');
    const texts = (await olFeature(page, id)).texts.join(' ');
    expect(texts).toMatch(/\d+\.\d{2} m, 90°/);
  });
});

// Tests with a patched configuration: the page must be loaded after the patch
test.describe('Drawing and measure', () => {
  test.describe('#45 Snapping to snappable layers while drawing', () => {
    test.beforeEach(async ({ context }) => {
      test.info().annotations.push({ type: 'configuration', description: 'snappingConfig metadata added to demo_edit' });
      await patchThemes(context, (themes) => {
        for (const layer of findTreeItems(themes, DEMO.layer)) {
          layer.metadata = { ...layer.metadata, snappingConfig: { tolerance: 20, vertex: true, edge: true } };
        }
      });
    });

    test('#45 Snapping to snappable layers while drawing', async ({ page }) => {
      await centerMap(page, CENTER, RESOLUTION);
      await test.step('Activate the snappable demo layer and its snapping', async () => {
        await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
        await treeItem(page, DEMO.layer).click();
        const snapButton = page.locator('girafe-tree-view button[tip="Snap to layer features"]:not(.hidden)').first();
        await expect(snapButton).toHaveCount(1);
        // The snapping is active by default for a layer with a snapping configuration
        await expect(snapButton).toHaveClass(/\bactive\b/);
      });

      await test.step('Draw a point close to the seed feature: it snaps to it', async () => {
        await centerMap(page, CENTER, 1);
        const snapFeatures = page.waitForResponse((r) => r.url().includes('mapserv_proxy') && r.request().method() === 'POST');
        await openDrawingPanel(page);
        await snapFeatures;
        await drawShape(page, 'point', [[CENTER[0] + 4, CENTER[1] - 3]]);
        const [x, y] = (await lastFeature(page)).geojson.geometry.coordinates;
        expect(x).toBeCloseTo(DEMO.seedPoint[0], 1);
        expect(y).toBeCloseTo(DEMO.seedPoint[1], 1);
      });
    });
  });

  test.describe('#210 Circles and projections', () => {
    test.beforeEach(async ({ context }) => {
      test.info().annotations.push({ type: 'configuration', description: 'basemaps.SwissTopoVectorTiles enabled (EPSG:3857)' });
      await patchConfig(context, (config) => {
        config.basemaps.SwissTopoVectorTiles = true;
      });
    });

    test('#210 Circles and projections', async ({ page }) => {
      let id = '';
      await centerMap(page, CENTER, RESOLUTION);
      await test.step('1. Draw a circle', async () => {
        await openDrawingPanel(page);
        await drawShape(page, 'circle', SHAPES.circle.coordinates);
        id = (await lastFeature(page)).id;
      });

      await test.step('2. Select a basemap in another projection (Web Mercator)', async () => {
        await page.locator('girafe-basemap button[tip="Select basemap"]').click();
        await page.locator('girafe-basemap button:not([tip])', { hasText: /swisstopo|vector/i }).first().click();
        await expect.poll(() => page.evaluate(() => (document as any).geogirafe.state.projection)).toBe('EPSG:3857');
      });

      await test.step('The circle is still a circle, with its azimuth line, and can be edited', async () => {
        const feature = (await drawnFeatures(page)).find((f) => f.id === id)!;
        expect(feature.type).toBe(SHAPE.Disk);
        const ol = await olFeature(page, id);
        expect(ol.geometryType).toBe('Circle');
        expect(ol.styleCount, 'circle with its radius line').toBeGreaterThanOrEqual(3);
        await page.locator('girafe-drawing #optionsStrokeWidth').fill('6');
        expect((await drawnFeatures(page)).find((f) => f.id === id)!.strokeWidth).toBe(6);
      });

      await test.step('3. The measure is displayed in meters (not degrees)', async () => {
        const texts = (await olFeature(page, id)).texts.join(' ');
        expect(texts).toMatch(/\b\d+\.\d{2} m\b/);
        expect(texts).not.toMatch(/°/);
      });
    });
  });
});
