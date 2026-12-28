import type { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, clickOnMap, DEMO, getView, mapCoordinateToPagePixel, openPanel, screenshotPixels } from './support/helpers';
import { dragOnMap } from './support/drawing';

type Coordinate = [number, number];

const [X, Y] = DEMO.pointcloud.center;
/** 100 m, in the point cloud of pytree */
const LINE: Coordinate[] = [
  [X - 50, Y],
  [X + 50, Y]
];

const settings = (page: Page) => page.locator('girafe-cross-section-settings');
const graph = (page: Page) => page.locator('girafe-cross-section-view #svg-outer');

async function crossSection(page: Page): Promise<any> {
  return page.evaluate(() => JSON.parse(JSON.stringify((document as any).geogirafe.state.extendedState.crossSection)));
}

/** Runs the action and waits for the last level of detail of the profile */
async function loadProfile(page: Page, action: () => Promise<unknown>) {
  await Promise.all([page.waitForResponse((r) => r.url().includes('maxLOD=14') && r.ok(), { timeout: 60_000 }), action()]);
  await expect.poll(async () => (await crossSection(page)).loading, { timeout: 30_000 }).toBe(false);
  return crossSection(page);
}

async function openTool(page: Page) {
  await openPanel(page, 'lidar-panel');
  await expect(settings(page).locator('#draw-profile-btn')).toBeVisible();
  await expect(graph(page)).toBeVisible();
  await centerMap(page, [X, Y], 0.5);
}

async function drawLine(page: Page, line = LINE) {
  return loadProfile(page, async () => {
    for (const coordinate of line) {
      await clickOnMap(page, coordinate);
      await page.waitForTimeout(150);
    }
    // Ends the line
    await clickOnMap(page, line.at(-1)!);
  });
}

function expectLine(actual: number[][], expected: Coordinate[], tolerance = 1) {
  expect(actual).toHaveLength(expected.length);
  expected.forEach((coordinate, i) => {
    expect(Math.hypot(actual[i][0] - coordinate[0], actual[i][1] - coordinate[1])).toBeLessThan(tolerance);
  });
}

/** Screen pixels per meter of the axes of the graph */
async function graphScale(page: Page): Promise<{ x: number; y: number }> {
  return graph(page).evaluate((svg) => {
    const scale = (selector: string, index: number) => {
      const ticks = [...svg.querySelectorAll(`${selector} .tick`)].map((tick) => ({
        value: Number(tick.textContent!.replace('−', '-').replace(/,/g, '')),
        position: Number(tick.getAttribute('transform')!.match(/-?[\d.]+/g)![index])
      }));
      const [first, last] = [ticks[0], ticks.at(-1)!];
      return Math.abs((last.position - first.position) / (last.value - first.value));
    };
    const [x, y] = [...svg.querySelectorAll('.svg-axis')].map((axis) => `#${axis.id}`);
    return { x: scale(x, 0), y: scale(y, 1) };
  });
}

/** Number of pixels of the graph accepted by the filter */
async function graphPixels(page: Page, filter: (r: number, g: number, b: number) => boolean): Promise<number> {
  const rgb = await screenshotPixels(page, await graph(page).screenshot());
  let count = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    if (filter(rgb[i], rgb[i + 1], rgb[i + 2])) {
      count++;
    }
  }
  return count;
}

const isColor = (color: number[]) => (r: number, g: number, b: number) =>
  Math.abs(r - color[0]) + Math.abs(g - color[1]) + Math.abs(b - color[2]) < 10;

/** Position relative to the size of the graph */
async function clickOnGraph(page: Page, x: number, y: number) {
  const { width, height } = (await graph(page).boundingBox())!;
  await graph(page).click({ position: { x: x * width, y: y * height } });
  // Two close clicks are a double click, which starts another measurement
  await page.waitForTimeout(600);
}

async function downloadText(page: Page, button: string) {
  const [file] = await Promise.all([page.waitForEvent('download'), settings(page).locator(button).click()]);
  const chunks: Buffer[] = [];
  for await (const chunk of await file.createReadStream()) {
    chunks.push(chunk as Buffer);
  }
  return { name: file.suggestedFilename(), text: Buffer.concat(chunks).toString('utf-8') };
}

test.describe('Cross section', () => {
  test.describe.configure({ timeout: 120_000 });

  test.fixme('#18 Raster profile', () => {
    // Not implemented in GeoGirafe
  });

  test('#19 #20 #21 #22 Draw, modify, redraw and delete the profile line', async ({ page }) => {
    await test.step('Opening the tool displays the right and bottom panels, with the default settings', async () => {
      await openTool(page);
      await expect(settings(page).locator('#draw-profile-btn')).toHaveClass(/active/);
      await expect(settings(page).locator('#section-width-btn')).toHaveValue('1.5');
      await expect(settings(page).locator('#z-ratio-btn')).toHaveValue('1');
      await expect(settings(page).locator('#point-size-btn')).toHaveValue('3');
      await expect(settings(page).locator('#grid-btn')).toBeChecked();
      await expect(settings(page).getByRole('checkbox', { name: DEMO.pointcloud.name })).toBeChecked();
    });

    await test.step('Draw a line: the points are displayed on the graph', async () => {
      const { linestringCoordinates, numberOfPoints } = await drawLine(page);
      expectLine(linestringCoordinates, LINE);
      expect(numberOfPoints).toBeGreaterThan(1000);
      await expect(settings(page).locator('.progress-label')).toContainText(`${numberOfPoints} /`);
      const isGrey = (r: number, g: number, b: number) => Math.max(r, g, b) - Math.min(r, g, b) < 20;
      expect(await graphPixels(page, (r, g, b) => !isGrey(r, g, b))).toBeGreaterThan(500);
    });

    await test.step('Move the end of the line: the graph is updated', async () => {
      const end: Coordinate = [X + 50, Y + 30];
      const { linestringCoordinates } = await loadProfile(page, () => dragOnMap(page, LINE[1], end));
      expectLine(linestringCoordinates, [LINE[0], end]);
    });

    await test.step('Draw another line: it replaces the first one', async () => {
      const line: Coordinate[] = [
        [X - 40, Y - 30],
        [X, Y - 20],
        [X + 40, Y - 30]
      ];
      expectLine((await drawLine(page, line)).linestringCoordinates, line);
    });

    await test.step('Delete the line: the graph is empty', async () => {
      await settings(page).locator('#delete-profile-btn').click();
      await expect
        .poll(async () => {
          const { linestringCoordinates, numberOfPoints } = await crossSection(page);
          return [linestringCoordinates.length, numberOfPoints];
        })
        .toEqual([0, 0]);
    });
  });

  test('#23 #25 Change the width of the profile and move it', async ({ page }) => {
    await openTool(page);
    const { numberOfPoints } = await drawLine(page);

    await test.step('Increase the width: more points are displayed', async () => {
      const wider = await loadProfile(page, async () => {
        await settings(page).locator('#section-width-btn').fill('4');
        await settings(page).locator('#section-width-btn').press('Tab');
      });
      expect(wider.numberOfPoints).toBeGreaterThan(numberOfPoints * 1.5);
    });

    // Half of the width
    const moves: [string, string, Coordinate][] = [
      ['profile_shift_up_help', 'ArrowUp', [0, 2]],
      ['profile_shift_right_help', 'ArrowRight', [2, 0]],
      ['profile_shift_down_help', 'ArrowDown', [0, -2]],
      ['profile_shift_left_help', 'ArrowLeft', [-2, 0]]
    ];
    for (const [tip, key, [dx, dy]] of moves) {
      await test.step(`Move the line with the button and the key ${key}`, async () => {
        for (const action of [
          () => settings(page).locator(`button[tip="${tip}"]`).click(),
          () => page.keyboard.press(key)
        ]) {
          const line: Coordinate[] = (await crossSection(page)).linestringCoordinates;
          const moved = await loadProfile(page, action);
          expectLine(moved.linestringCoordinates, line.map(([x, y]) => [x + dx, y + dy]), 0.01);
        }
      });
    }
  });

  test('#24 #26 #27 #28 Graph: synchronisation with the map, exaggeration, point size and colors', async ({ page }) => {
    await openTool(page);
    await drawLine(page);

    await test.step('Move the mouse on the graph: the position is displayed on the map', async () => {
      const { width, height } = (await graph(page).boundingBox())!;
      await graph(page).hover({ position: { x: width / 2, y: height / 2 } });
      const { cursorDomainCoordinates } = await crossSection(page);
      await expect
        .poll(() =>
          page.evaluate(() =>
            (document.querySelector('girafe-cross-section-settings') as any).pointerSource
              .getFeatures()
              .map((f: any) => f.getGeometry().getCoordinates()[0])
          )
        )
        .toEqual([expect.closeTo(LINE[0][0] + cursorDomainCoordinates[0], 0)]);
    });

    await test.step('Zoom in the graph with the synchronisation: the map follows', async () => {
      await settings(page).locator('#sync-views-btn').click();
      const { width, height } = (await graph(page).boundingBox())!;
      await graph(page).hover({ position: { x: width * 0.3, y: height / 2 } });
      await page.mouse.wheel(0, -500);
      await expect
        .poll(async () => {
          const { domain } = await crossSection(page);
          const middle = (Math.max(domain.xmin, 0) + Math.min(domain.xmax, 100)) / 2;
          const { center } = await getView(page);
          return Math.abs(middle - 50) > 2 && Math.abs(center[0] - LINE[0][0] - middle) < 1;
        })
        .toBe(true);
      await settings(page).locator('#sync-views-btn').click();
      await settings(page).locator('#reset-zoom-btn').click();
      await expect.poll(async () => (await crossSection(page)).zoom.k).toBe(1);
    });

    await test.step('Vertical exaggeration', async () => {
      const ratio = async () => {
        const { x, y } = await graphScale(page);
        return y / x;
      };
      await expect.poll(ratio).toBeCloseTo(1, 1);
      await settings(page).locator('#z-ratio-btn').fill('2');
      await expect.poll(ratio).toBeCloseTo(2, 1);
      await settings(page).locator('#z-ratio-reset-btn').click();
      await expect.poll(ratio).toBeCloseTo(1, 1);
    });

    await test.step('Uniform color and point size', async () => {
      const blue = isColor([0, 0, 255]);
      await settings(page).locator('#uniform-color-btn').fill('#0000ff');
      await expect.poll(() => graphPixels(page, blue)).toBeGreaterThan(200);
      const before = await graphPixels(page, blue);
      await settings(page).locator('#point-size-btn').fill('8');
      await expect.poll(() => graphPixels(page, blue)).toBeGreaterThan(before * 1.5);
    });

    await test.step('Colors by classification', async () => {
      await settings(page).getByRole('combobox', { name: 'Color variable' }).selectOption('classification');
      await expect.poll(() => graphPixels(page, isColor(DEMO.pointcloud.groundColor))).toBeGreaterThan(200);
    });

    await test.step('Colors by intensity: the colorscale is applied', async () => {
      const isYellowOrGreen = (r: number, g: number, b: number) => g > 100 && g - b > 40;
      await settings(page).getByRole('combobox', { name: 'Color variable' }).selectOption('intensity');
      await expect.poll(() => graphPixels(page, isYellowOrGreen)).toBeGreaterThan(200);
      await settings(page).locator('#sequential-color-btn').selectOption('greys');
      await expect.poll(() => graphPixels(page, isYellowOrGreen)).toBe(0);
    });
  });

  test('#29 #30 #33 Measure and annotate on the graph, download the annotations', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    const measurements = settings(page).locator('#measurements-table tbody tr');
    const annotations = settings(page).locator('#markers-table tbody tr');
    await openTool(page);
    await drawLine(page);

    await test.step('Measure a distance', async () => {
      await settings(page).locator('#draw-measurements-btn').click();
      await clickOnGraph(page, 0.3, 0.5);
      await clickOnGraph(page, 0.6, 0.4);
      await expect(measurements).toHaveCount(1);
      const { width, height } = (await graph(page).boundingBox())!;
      const scale = await graphScale(page);
      const distance = Math.hypot((0.3 * width) / scale.x, (0.1 * height) / scale.y);
      const text = await measurements.locator('td').nth(1).textContent();
      expect(Math.abs(Number(text) - distance)).toBeLessThan(0.5);
      await measurements.locator('img[title="Copy to clipboard"]').click();
      expect(await clipboard()).toContain(text!.slice(0, -1));
    });

    await test.step('Delete the measurements', async () => {
      await settings(page).locator('#delete-measurements-btn').click();
      await expect(measurements).toHaveCount(0);
    });

    let coordinate: number[] = [];
    await test.step('Annotate: the annotation is displayed on the graph, in the table and on the map', async () => {
      await settings(page).locator('#draw-markers-btn').click();
      await clickOnGraph(page, 0.4, 0.5);
      await expect(annotations).toHaveCount(1);
      await expect(graph(page).locator('#svg-points .point')).toHaveCount(1);
      const [marker] = (await crossSection(page)).markers;
      coordinate = [marker.xm, marker.ym];
      expectLine([coordinate], [[LINE[0][0] + marker.x, Y]]);
      await expect(annotations).toContainText(marker.xm.toFixed(2));
      expect(
        await page.evaluate(() =>
          (document.querySelector('girafe-cross-section-settings') as any).pointsSource
            .getFeatures()
            .map((f: any) => f.getGeometry().getCoordinates())
        )
      ).toEqual([coordinate]);
      await annotations.locator('img[title="Copy to clipboard"]').click();
      expect(await clipboard()).toContain(`${marker.xm}, ${marker.ym}`);
    });

    await test.step('Download the annotations', async () => {
      await checkDownloads(page, 'markers', { kml: '<Point>', geojson: '"Point"', gpx: '<wpt' });
    });

    await test.step('Delete the annotation', async () => {
      await annotations.locator('img[title="Delete marker"]').click();
      await expect(annotations).toHaveCount(0);
      await expect(graph(page).locator('#svg-points .point')).toHaveCount(0);
    });
  });

  test('#31 #32 Print the graph and download the profile line', async ({ page }) => {
    await openTool(page);
    await drawLine(page);

    await test.step('Print: an SVG file with the points and the axes', async () => {
      const { name, text } = await downloadText(page, '#print-profile-btn');
      expect(name).toBe('profile.svg');
      const image = await page.evaluate(async (svg) => {
        const document = new DOMParser().parseFromString(svg, 'image/svg+xml');
        const base64 = document.querySelector('image')!.getAttribute('href')!.split(',')[1];
        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes]));
        const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')!;
        context.drawImage(bitmap, 0, 0);
        const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
        let points = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] > 0 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 20) {
            points++;
          }
        }
        return { valid: !document.querySelector('parsererror'), ticks: document.querySelectorAll('.svg-axis .tick').length, points };
      }, text);
      expect(image.valid).toBe(true);
      expect(image.ticks).toBeGreaterThan(4);
      expect(image.points).toBeGreaterThan(500);
    });

    await test.step('Download the profile line', async () => {
      await checkDownloads(page, 'linestring', { kml: '<LineString>', geojson: '"LineString"', gpx: '<rte' });
    });
  });
});

/** Each format contains the geometry, in WGS84 */
async function checkDownloads(page: Page, name: string, formats: Record<string, string>) {
  const [longitude, latitude] = DEMO.pointcloud.centerWgs84;
  for (const [format, geometry] of Object.entries(formats)) {
    await settings(page).locator(`#download-${name}-format-btn`).selectOption(format);
    const file = await downloadText(page, `#download-${name}-btn`);
    expect(file.name).toBe(`${name}.${format}`);
    expect(file.text).toContain(geometry);
    // Two decimals (1 km)
    expect(file.text).toContain(`${longitude}`.slice(0, 4));
    expect(file.text).toContain(`${latitude}`.slice(0, 5));
  }
}
