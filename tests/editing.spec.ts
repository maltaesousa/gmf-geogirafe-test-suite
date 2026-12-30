import { devices, Page } from '@playwright/test';
import { test, expect, openApp } from './support/fixtures';
import {
  centerMap,
  clickOnMap,
  DEMO,
  getState,
  mapCoordinateToPagePixel,
  OAPIF_URL,
  patchThemes,
  selectBasemap,
  toolbarButton,
  treeItem
} from './support/helpers';
import { dragOnMap } from './support/drawing';
import {
  editButton,
  editPanel,
  findFeatures,
  formField,
  getFeature,
  lineString,
  lv95ToWgs84,
  openEditPanel,
  patchSchema,
  point,
  polygon,
  selectEditLayer,
  TestFeatures
} from './support/editing';
import { expandGroup } from './support/layertree';

// Editing needs the read/write restriction area of role_admin
test.use({ loggedIn: true });

const [POINT, LINE, POLYGON, , MULTIPOLYGON] = DEMO.layers;

/** The visible modal dialog (gAlert, gConfirm, gPromptChoice) */
function modal(page: Page) {
  return page.locator('girafe-modals #content:not(.hidden) .modal');
}

const attributeForm = (page: Page) => page.locator('girafe-edit-form .attribute-form');

async function startEditing(page: Page, collection: string, { center }: TestFeatures) {
  await openEditPanel(page);
  await selectEditLayer(page, collection);
  await centerMap(page, center, 2);
}

async function selectFeatureOnMap(page: Page, coordinate: [number, number]) {
  // Bbox strategy: features load only after the map moved
  await expect(async () => {
    await clickOnMap(page, coordinate);
    await expect(attributeForm(page)).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

/** Creates a point and selects it in the editing panel */
async function editNewPoint(page: Page, features: TestFeatures, properties = {}) {
  const id = await features.create(POINT, point(features.center), properties);
  await startEditing(page, POINT, features);
  await selectFeatureOnMap(page, features.center);
  await expect(formField(page, 'details')).toHaveValue(features.details);
  return id;
}

async function save(page: Page) {
  await editButton(page, 'Save').click();
  await expect(modal(page), 'No error message').toHaveCount(0);
  await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature saved');
}

async function deleteSelectedFeature(page: Page) {
  await editPanel(page).locator('#delete-btn').click();
  await expect(modal(page)).toContainText('Do you want to delete this feature?');
  await modal(page).locator('button', { hasText: 'Yes' }).click();
  await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature deleted');
}

async function toggleEditButtonInTree(page: Page) {
  await treeItem(page, DEMO.layer).hover();
  await page.locator('girafe-tree-view button[tip="Edit layer"]').first().click();
}

test.describe('Editing', () => {
  test.describe.configure({ timeout: 120_000 });

  test('#188 OAPIF editing - edit service given by /themes', async ({ request }) => {
    await test.step('The edit service URL given by /themes is an OGC API - Features endpoint', async () => {
      const themes = await (await request.get('themes?interface=desktop&background=background')).json();
      const editUrl = new URL(themes.ogcServers.qgisserver.uses.edit.url);
      editUrl.pathname = `${editUrl.pathname.replace(/\/$/, '')}/conformance`;
      editUrl.searchParams.set('f', 'json');
      const conformance = await request.get(editUrl.toString());
      expect(conformance.status(), `GET ${editUrl}`).toBe(200);
    });
  });

  test('#189 OAPIF editing - collection links and permissions through the proxy', async ({ request }) => {
    const collectionUrl = `${OAPIF_URL}/collections/${POINT}`;

    await test.step('The items link of the collection is reachable', async () => {
      const collection = await (await request.get(`${collectionUrl}?f=json`)).json();
      const items = collection.links.find((l: any) => l.rel === 'items' && l.type === 'application/geo+json');
      const response = await request.get(items.href);
      expect(response.status(), `GET ${items.href}`).toBe(200);
    });

    await test.step('The OPTIONS response of the items gives the allowed methods (Allow header)', async () => {
      const response = await request.fetch(`${collectionUrl}/items`, { method: 'OPTIONS' });
      expect(response.headers()['allow'], 'Allow header of OPTIONS /items').toContain('POST');
    });
  });

  test('#188 OAPIF editing - entry points', async ({ page }) => {
    await test.step('An edit button is visible next to each editable layer in the layertree', async () => {
      await expandGroup(page, DEMO.group);
      await treeItem(page, DEMO.layer).hover();
      await expect(page.locator('girafe-tree-view button[tip="Edit layer"]').first()).toBeVisible();
      await expect(toolbarButton(page, 'edit-panel')).toBeVisible();
    });

    await test.step('Click the edit button of a layer: the editing panel opens with this layer selected', async () => {
      await page.locator('girafe-tree-view button[tip="Edit layer"]').first().click();
      await expect(editPanel(page).locator('#layer-selector')).toBeVisible();
      await expect(editPanel(page).locator('#layer-selector option')).toContainText([POINT, LINE, POLYGON]);
    });
  });

  test('#188 OAPIF editing - without edit service', async ({ context }) => {
    await patchThemes(context, ({ ogcServers }) => {
      for (const server of Object.values<any>(ogcServers)) {
        delete server.uses?.edit;
      }
    });
    const page = await openApp(context, { loggedIn: true });
    await expandGroup(page, DEMO.group);
    await treeItem(page, DEMO.layer).hover();
    await expect(page.locator('girafe-tree-view button[tip="Toggle legend"]').first()).toBeAttached();
    await expect(page.locator('girafe-tree-view button[tip="Edit layer"]:visible')).toHaveCount(0);
  });

  test('#47 Create new feature', async ({ page, request, testFeatures }) => {
    const { center, details } = testFeatures;

    await test.step('1. Select a point layer', () => startEditing(page, POINT, testFeatures));

    await test.step('2. Create a new point', async () => {
      await editButton(page, 'Draw point').click();
      await clickOnMap(page, center);
      await expect(attributeForm(page)).toBeVisible();
    });

    await test.step('3. Fill the attributes', async () => {
      await formField(page, 'details').fill(details);
      await formField(page, 'code').fill('ABC');
    });

    await test.step('4. Save -> the feature is added to the layer', async () => {
      await save(page);
      expect(await findFeatures(request, POINT, details), 'Feature stored in the database').toHaveLength(1);
    });
  });

  test('#48 Select and modify existing feature', async ({ page, request, testFeatures }) => {
    const { center, at } = testFeatures;
    let id = 0;

    await test.step('1-2. Click on the map on an existing feature: the attributes are open with the right values', async () => {
      id = await editNewPoint(page, testFeatures, { code: 'DEF' });
      await expect(formField(page, 'code')).toHaveValue('DEF');
    });

    await test.step('3-4. Move the point and save -> the modifications are saved', async () => {
      const before = await getFeature(request, POINT, id);
      await dragOnMap(page, center, at(100, 0));
      await save(page);
      const after = await getFeature(request, POINT, id);
      expect(after.geometry.coordinates[0], 'The point moved to the east').toBeGreaterThan(
        before.geometry.coordinates[0] + 0.0005
      );
    });
  });

  test('#50 Delete feature', async ({ page, request, testFeatures }) => {
    let id = 0;
    await test.step('1. Click on the map on the feature', async () => {
      id = await editNewPoint(page, testFeatures);
    });

    await test.step('2. Delete -> the feature is not visible on the map any more', async () => {
      await deleteSelectedFeature(page);
      expect(await getFeature(request, POINT, id), 'Feature removed from the database').toBeNull();
      await clickOnMap(page, testFeatures.center);
      await expect(attributeForm(page), 'No feature to select any more').toHaveCount(0);
    });
  });

  test('#51 Delete vertex menu', async ({ page, request, testFeatures }) => {
    const { at, details } = testFeatures;
    const vertices = [at(-100, 0), at(0, 50), at(100, 0)];
    await testFeatures.create(LINE, lineString(vertices));

    await test.step('1. A line with several vertices is being edited', async () => {
      await startEditing(page, LINE, testFeatures);
      await selectFeatureOnMap(page, vertices[1]);
    });

    await test.step('2. Right click on a vertex -> a submenu with a "Delete vertex" entry is displayed', async () => {
      await clickOnMap(page, vertices[1], { button: 'right' });
      await expect(page.getByText('Delete vertex')).toBeVisible();
    });

    await test.step('3. Delete vertex -> the vertex is removed and the line geometry updated', async () => {
      await page.getByText('Delete vertex').click();
      await save(page);
      const [feature] = await findFeatures(request, LINE, details);
      expect(feature.geometry.coordinates).toHaveLength(2);
    });
  });

  test('#52 Stop editing', async ({ page, testFeatures }) => {
    await test.step('1-2. Select the layer to edit and one of its features', () => editNewPoint(page, testFeatures));

    await test.step('3. Stop editing -> the layer is not editable any more', async () => {
      await toggleEditButtonInTree(page);
      // The layer selector stays in the DOM
      await expect(editPanel(page).locator('#layer-selector')).toBeHidden();
      await clickOnMap(page, testFeatures.center);
      await expect(attributeForm(page)).toHaveCount(0);
    });
  });

  test('#54 Stop editing with a modified feature', async ({ page, testFeatures }) => {
    await test.step('1-3. Select a feature and modify its attributes', async () => {
      await editNewPoint(page, testFeatures);
      await formField(page, 'details').fill('modified');
    });

    await test.step('4. Stop editing -> a message notifies about the unsaved changes', async () => {
      await toggleEditButtonInTree(page);
      await expect(modal(page)).toContainText('Cancel and discard the current changes?');
    });
  });

  for (const { collection, kind, offsets, geometry } of [
    { collection: LINE, kind: 'line', offsets: [[-100, 0], [0, 0], [100, 0]], geometry: lineString },
    { collection: POLYGON, kind: 'polygon', offsets: [[-100, -100], [100, -100], [100, 100], [-100, 100]], geometry: polygon }
  ]) {
    test(`#55 Same for a ${kind} layer`, async ({ page, request, testFeatures }) => {
      const vertices = offsets.map(([dx, dy]) => testFeatures.at(dx, dy));
      const id = await testFeatures.create(collection, geometry(vertices));

      await test.step(`Select an existing ${kind}, the attributes are displayed`, async () => {
        await startEditing(page, collection, testFeatures);
        await selectFeatureOnMap(page, vertices[1]);
        await expect(formField(page, 'details')).toHaveValue(testFeatures.details);
      });

      await test.step('Move a vertex and save -> the modification is saved', async () => {
        const moved: [number, number] = [vertices[0][0] - 50, vertices[0][1] - 50];
        await dragOnMap(page, vertices[0], moved);
        await save(page);
        const feature = await getFeature(request, collection, id);
        const first = kind === 'line' ? feature.geometry.coordinates[0] : feature.geometry.coordinates[0][0];
        const expected = lv95ToWgs84(moved);
        expect(first[0]).toBeCloseTo(expected[0], 3);
        expect(first[1]).toBeCloseTo(expected[1], 3);
      });

      await test.step('Delete it -> it is removed', async () => {
        await selectFeatureOnMap(page, vertices[1]);
        await deleteSelectedFeature(page);
        expect(await getFeature(request, collection, id)).toBeNull();
      });
    });
  }

  test.describe('on a tablet', () => {
    const { defaultBrowserType: _browser, ...tablet } = devices['Galaxy Tab S4 landscape'];
    // Not mobile: the desktop interface is used
    test.use({ ...tablet, userAgent: undefined, isMobile: false });
    test('#55 Edit a feature on a tablet, in the desktop interface', async ({ page, request, testFeatures }) => {
      const id = await testFeatures.create(POINT, point(testFeatures.center));

      await test.step('Tap a feature: its attributes are displayed', async () => {
        await startEditing(page, POINT, testFeatures);
        await expect(async () => {
          const { x, y } = await mapCoordinateToPagePixel(page, testFeatures.center);
          await page.touchscreen.tap(x, y);
          await expect(attributeForm(page)).toBeVisible({ timeout: 2000 });
        }).toPass({ timeout: 20_000 });
      });

      await test.step('Change an attribute and save: the modification is saved', async () => {
        await formField(page, 'code').fill('TAB');
        await formField(page, 'code').blur();
        await editButton(page, 'Save').tap();
        await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature saved');
        expect((await getFeature(request, POINT, id)).properties.code).toBe('TAB');
      });
    });
  });

  test('#56 Order of the attributes (x-ogc-propertySeq)', async ({ context, testFeatures }) => {
    const order = ['code', 'born_when', 'details', 'status', 'id', 'state', 'parent_ref'];
    await patchSchema(context, POINT, Object.fromEntries(order.map((name, i) => [name, { 'x-ogc-propertySeq': i }])));
    const page = await openApp(context, { loggedIn: true });
    await editNewPoint(page, testFeatures);
    const fields = await page.locator('girafe-edit-form [id^="form-"]').evaluateAll((elements) => elements.map((e) => e.id));
    expect(fields).toEqual(order.map((name) => `form-${name}`));
  });

  test('#57 Read-only attributes (readOnly)', async ({ context, request, testFeatures }) => {
    await patchSchema(context, POINT, { code: { readOnly: true }, state: { readOnly: true } });
    const page = await openApp(context, { loggedIn: true });
    const id = await editNewPoint(page, testFeatures, { code: 'ABC', state: 'OPEN' });

    await test.step('The read-only attributes are displayed, but not editable', async () => {
      await expect(formField(page, 'code')).toHaveValue('ABC');
      await expect(formField(page, 'state')).toHaveValue('OPEN');
      for (const name of ['id', 'code', 'state']) {
        await expect(formField(page, name)).toBeDisabled();
      }
      await expect(page.locator('girafe-edit-form .read-only-icon')).toHaveCount(3);
      await expect(formField(page, 'details')).toBeEditable();
    });

    await test.step('Save another attribute: the read-only ones keep their values', async () => {
      const details = `${testFeatures.details}-b`;
      await formField(page, 'details').fill(details);
      await save(page);
      expect((await getFeature(request, POINT, id)).properties).toMatchObject({ details, code: 'ABC', state: 'OPEN' });
    });
  });

  test('#58 Enumerations (enum of PostgreSQL and oneOf)', async ({ page, request, testFeatures }) => {
    const id = await editNewPoint(page, testFeatures, { state: 'OPEN', status: 'WIP' });
    const options = (name: string) =>
      formField(page, name)
        .locator('option:not([disabled])')
        .evaluateAll((elements) => elements.map((e) => [(e as HTMLOptionElement).value, e.textContent!.trim()]));

    await test.step('The attributes are lists of values, with the current one selected', async () => {
      expect(await options('state')).toEqual(['OPEN', 'CLOSED', 'UNKNOWN'].map((value) => [value, value]));
      expect(await options('status')).toEqual([
        ['PUBLISHED', 'Published'],
        ['UNKNOWN', 'Unknown'],
        ['WIP', 'Work in progress']
      ]);
      await expect(formField(page, 'state')).toHaveValue('OPEN');
      await expect(formField(page, 'status')).toHaveValue('WIP');
    });

    await test.step('Select other values and save: they are stored', async () => {
      await formField(page, 'state').selectOption('CLOSED');
      await formField(page, 'status').selectOption({ label: 'Published' });
      const update = page.waitForRequest((r) => ['PUT', 'PATCH'].includes(r.method()) && r.url().includes(`/items/${id}`));
      await save(page);
      expect((await update).postDataJSON().properties).toMatchObject({ state: 'CLOSED', status: 'PUBLISHED' });
      // QGIS Server returns the title of the value
      expect((await getFeature(request, POINT, id)).properties).toMatchObject({ state: 'CLOSED', status: 'Published' });
    });
  });

  // Fails on purpose until it is implemented, unlike the test.fixme of the other missing features
  test('#59 Low level editing tools', () => {
    throw new Error('Not implemented in GeoGirafe');
  });

  test('#60 Select overlapping polygons', async ({ page, testFeatures }) => {
    const { at, center, details } = testFeatures;
    await testFeatures.create(POLYGON, polygon([at(-200, -200), at(100, -200), at(100, 100), at(-200, 100)]), { details: `${details}-a` });
    await testFeatures.create(POLYGON, polygon([at(-100, -100), at(200, -100), at(200, 200), at(-100, 200)]), { details: `${details}-b` });

    await test.step('1-3. Open the editing panel and choose a layer with editable polygons', () =>
      startEditing(page, POLYGON, testFeatures));

    await test.step('4. Select overlapping polygons -> a list with the names of all concerned polygons appears', async () => {
      await clickOnMap(page, center);
      await expect(editPanel(page).getByText(`${details}-a`)).toBeVisible();
      await expect(editPanel(page).getByText(`${details}-b`)).toBeVisible();
    });

    await test.step('6. Click on a name of the list -> the polygon is opened for editing', async () => {
      await editPanel(page).getByText(`${details}-b`).click();
      await expect(formField(page, 'details')).toHaveValue(`${details}-b`);
    });
  });

  test('#61 Wrong values in the fields', async ({ page, testFeatures }) => {
    await test.step('1-3. Open the editing panel and select an object', () => editNewPoint(page, testFeatures));

    await test.step('4. Enter wrong values -> the field shows an error and the save button is deactivated', async () => {
      // Schema pattern ^[A-Z]{3}$
      await formField(page, 'code').fill('a1');
      await formField(page, 'code').blur();
      await expect(page.locator('girafe-edit-form .validation-error').first()).toBeVisible();
      await expect(editButton(page, 'Save')).toBeDisabled();
    });
  });

  test('#189 OAPIF editing - schema-driven form', async ({ page, request, testFeatures }) => {
    const { details } = testFeatures;

    await test.step('1. Select a feature: fields ordered as in the schema, with the appropriate inputs', async () => {
      await editNewPoint(page, testFeatures, { code: 'ABC' });
      const fields = await page
        .locator('girafe-edit-form [id^="form-"]')
        .evaluateAll((elements) => elements.map((e) => `${e.id}:${e.tagName.toLowerCase()}:${(e as HTMLInputElement).type}`));
      // x-ogc-propertySeq of the demo01_edit_point schema
      expect(fields).toEqual([
        'form-id:input:number',
        'form-parent_ref:select:select-one',
        'form-details:input:text',
        'form-code:input:text',
        'form-state:select:select-one',
        'form-status:select:select-one',
        'form-born_when:input:datetime-local'
      ]);
      await expect(formField(page, 'state').locator('option')).toContainText(['OPEN', 'CLOSED', 'UNKNOWN']);
      await expect(formField(page, 'status').locator('option')).toContainText(['Published', 'Unknown', 'Work in progress']);
      await expect(formField(page, 'parent_ref').locator('option')).not.toHaveCount(1);
    });

    await test.step('2. Invalid values -> an error message is displayed and the feature cannot be saved', async () => {
      // Typed: the form validates on keyup and change
      await formField(page, 'details').click();
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');
      await formField(page, 'details').blur();
      await expect(page.locator('girafe-edit-form .validation-error').first()).toBeVisible();
      await expect(editButton(page, 'Save')).toBeDisabled();
      await formField(page, 'details').pressSequentially(details);
      await formField(page, 'code').click();
      await page.keyboard.press('Control+A');
      await formField(page, 'code').pressSequentially('ab1');
      await formField(page, 'code').blur();
      await expect(page.locator('girafe-edit-form .validation-error').first()).toBeVisible();
      await expect(editButton(page, 'Save')).toBeDisabled();
    });

    await test.step('3. Read-only fields cannot be modified', async () => {
      await expect(formField(page, 'id')).toHaveAttribute('readonly', '');
    });

    await test.step('4. Save a valid feature -> it is stored', async () => {
      await formField(page, 'code').click();
      await page.keyboard.press('Control+A');
      await formField(page, 'code').pressSequentially('XYZ');
      await formField(page, 'state').selectOption('CLOSED');
      await formField(page, 'code').blur();
      await save(page);
      const [feature] = await findFeatures(request, POINT, details);
      expect(feature.properties).toMatchObject({ code: 'XYZ', state: 'CLOSED' });
    });
  });

  test('#190 OAPIF editing - geometries and CRS', async ({ page, request, testFeatures }) => {
    const { at, center } = testFeatures;
    const id = await testFeatures.create(MULTIPOLYGON, {
      type: 'MultiPolygon',
      coordinates: [polygon([at(-100, -100), at(100, -100), at(100, 100), at(-100, 100)]).coordinates]
    });
    const before = await getFeature(request, MULTIPOLYGON, id);

    await test.step('1. Switch the map to a projection different from the collection CRS', async () => {
      // Basemap in Web Mercator
      await selectBasemap(page, 'Swisstopo Vector-Tiles');
      await expect.poll(() => getState(page, 'projection')).toBe('EPSG:3857');
    });

    await test.step('2. Start editing -> the user is prompted to switch the map CRS', async () => {
      // The layer selector is disabled until the prompt is answered
      await openEditPanel(page);
      await expect(modal(page)).toContainText('Please switch the map to the layer coordinate system');
      await modal(page).locator('button', { hasText: 'Ok, switch' }).click();
      await expect.poll(() => getState(page, 'projection')).toBe('EPSG:2056');
      await selectEditLayer(page, MULTIPOLYGON);
    });

    await test.step('3. Modify a multi-polygon -> saved without precision loss, with the right dimensions', async () => {
      await centerMap(page, center, 2);
      await selectFeatureOnMap(page, center);
      await formField(page, 'code').fill('MPG');
      await formField(page, 'code').blur();
      await save(page);
      const after = await getFeature(request, MULTIPOLYGON, id);
      expect(after.geometry.type).toBe('MultiPolygon');
      const flatBefore = before.geometry.coordinates.flat(3) as number[];
      const flatAfter = after.geometry.coordinates.flat(3) as number[];
      expect(flatAfter.length, '2D coordinates, same number of vertices').toBe(flatBefore.length);
      flatAfter.forEach((value, i) => expect(value).toBeCloseTo(flatBefore[i], 6));
    });
  });
});
