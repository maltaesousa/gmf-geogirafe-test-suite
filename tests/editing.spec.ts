import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, clickOnMap, DEMO, mapCoordinateToPagePixel, OAPIF_URL, toolbarButton, treeItem } from './support/helpers';
import {
  ADMIN_BASIC_AUTH,
  createFeature,
  deleteTestFeatures,
  EDIT_COLLECTIONS,
  editButton,
  editPanel,
  findFeatures,
  fixOapifProxy,
  formField,
  getFeature,
  lineString,
  lv95ToWgs84,
  point,
  polygon,
  startEditing,
  TEST_AREA,
  WORKAROUND_ANNOTATION
} from './support/editing';

// Editing needs the read/write restriction area of role_admin
test.use(ADMIN_BASIC_AUTH);

const [X, Y] = TEST_AREA.center;

/** The visible modal dialog (gAlert, gConfirm, gPromptChoice) */
function modal(page: Page) {
  return page.locator('girafe-modals #content:not(.hidden) .modal');
}

async function dragOnMap(page: Page, from: [number, number], to: [number, number]) {
  const start = await mapCoordinateToPagePixel(page, from);
  const end = await mapCoordinateToPagePixel(page, to);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 5 });
  await page.mouse.move(end.x, end.y, { steps: 5 });
  await page.mouse.up();
}

/** Selects with a click on the map the feature at the given coordinate, the attribute form opens */
async function selectFeatureOnMap(page: Page, coordinate: [number, number]) {
  // The features of the edited collection are loaded by extent (bbox strategy) after the map moved
  await expect(async () => {
    await clickOnMap(page, coordinate);
    await expect(page.locator('girafe-edit-form .attribute-form')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

/** The Edit layer button of demo_edit, to start and stop editing */
async function toggleEditButtonInTree(page: Page) {
  await treeItem(page, DEMO.layer).hover();
  await page.locator('girafe-tree-view button[tip="Edit layer"]').first().click();
}

/** Longitude/latitude of a point feature read through the API */
async function apiPoint(request: any, collection: string, id: number) {
  const feature = await getFeature(request, collection, id);
  return feature?.geometry?.coordinates as [number, number] | undefined;
}

test.describe('Editing', () => {
  test.describe.configure({ timeout: 180_000 });

  test('#188 OAPIF editing - entry points (strict, without workaround)', async ({ page, request }) => {
    await test.step('The edit service URL given by /themes is an OGC API - Features endpoint', async () => {
      const themes = await (await request.get('themes?interface=desktop&background=background')).json();
      const editUrl: string = themes.ogcServers.qgisserver.uses.edit.url;
      const conformance = await request.get(`${editUrl.split('?')[0].replace(/\/$/, '')}/conformance?f=json`);
      expect(conformance.status(), `GET ${editUrl} /conformance`).toBe(200);
    });

    await test.step('An edit button is visible next to each editable layer in the layertree', async () => {
      await treeItem(page, DEMO.layer).hover();
      await expect(page.locator('girafe-tree-view button[tip="Edit layer"]').first()).toBeVisible();
      await expect(toolbarButton(page, 'edit-panel')).toBeVisible();
    });
  });

  test('#189 OAPIF editing - collection links and permissions through the proxy (strict, without workaround)', async ({
    request
  }) => {
    const collectionUrl = `${OAPIF_URL}/collections/demo01_edit_point`;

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
});

test.describe('Editing (with the edit URL workaround)', () => {
  test.describe.configure({ timeout: 180_000 });

  test.beforeEach(async ({ context }) => {
    test.info().annotations.push(WORKAROUND_ANNOTATION);
    await fixOapifProxy(context);
  });

  test.afterEach(async ({ request }) => {
    await deleteTestFeatures(request, EDIT_COLLECTIONS);
  });

  test('#188 OAPIF editing - entry points', async ({ page }) => {
    await test.step('An edit button is visible next to each editable layer in the layertree', async () => {
      await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
      await treeItem(page, DEMO.layer).hover();
      await expect(page.locator('girafe-tree-view button[tip="Edit layer"]').first()).toBeVisible();
    });

    await test.step('Click the edit button of a layer: the editing panel opens with this layer selected', async () => {
      await page.locator('girafe-tree-view button[tip="Edit layer"]').first().click();
      await expect(editPanel(page).locator('#layer-selector')).toBeVisible();
      await expect(editPanel(page).locator('#layer-selector option')).toContainText([
        'demo01_edit_point',
        'demo02_edit_line',
        'demo03_edit_polygon'
      ]);
    });
  });

  test('#47 Create new feature', async ({ page, request }) => {
    const details = `pw-47-${Date.now()}`;

    await test.step('1. Select a point layer', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
    });

    await test.step('2. Create a new point', async () => {
      await editButton(page, 'Draw point').click();
      await clickOnMap(page, [X, Y]);
      await expect(page.locator('girafe-edit-form .attribute-form')).toBeVisible();
    });

    await test.step('3. Fill the attributes', async () => {
      await formField(page, 'details').fill(details);
      await formField(page, 'code').fill('ABC');
    });

    await test.step('4. Save -> the feature is added to the layer', async () => {
      await editButton(page, 'Save').click();
      await expect(modal(page), 'No error message').toHaveCount(0);
      await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature saved');
      expect(await findFeatures(request, 'demo01_edit_point', details), 'Feature stored in the database').toHaveLength(1);
    });
  });

  test('#48 Select and modify existing feature', async ({ page, request }) => {
    const details = `pw-48-${Date.now()}`;
    const id = await createFeature(request, 'demo01_edit_point', point([X, Y]), { details, code: 'DEF' });
    const before = await apiPoint(request, 'demo01_edit_point', id);

    await test.step('1. Click on the map on an existing feature', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
      await selectFeatureOnMap(page, [X, Y]);
    });

    await test.step('2. The attributes are open with the right values', async () => {
      await expect(formField(page, 'details')).toHaveValue(details);
      await expect(formField(page, 'code')).toHaveValue('DEF');
    });

    await test.step('3. Move the point', async () => {
      await dragOnMap(page, [X, Y], [X + 100, Y]);
    });

    await test.step('4. Save -> the modifications are saved', async () => {
      await editButton(page, 'Save').click();
      await expect(modal(page), 'No error message').toHaveCount(0);
      await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature saved');
      const after = await apiPoint(request, 'demo01_edit_point', id);
      expect(after![0], 'The point moved to the east').toBeGreaterThan(before![0] + 0.0005);
    });
  });

  test('#49 Cancel modifications', async ({ page, request }) => {
    const details = `pw-49-${Date.now()}`;
    const id = await createFeature(request, 'demo01_edit_point', point([X, Y]), { details });
    const before = await apiPoint(request, 'demo01_edit_point', id);

    await test.step('1. Click on the map on the feature', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
      await selectFeatureOnMap(page, [X, Y]);
    });

    await test.step('2. The attributes are open with the values', async () => {
      await expect(formField(page, 'details')).toHaveValue(details);
    });

    await test.step('3. Move the point', async () => {
      await dragOnMap(page, [X, Y], [X + 100, Y]);
    });

    await test.step('4. Cancel -> the user is notified that the modifications are not saved', async () => {
      await editPanel(page).locator('.attribute-form-btns button', { hasText: 'Cancel' }).click();
      await expect(modal(page), 'A message notifies that the modifications are not saved').toBeVisible();
      expect(await apiPoint(request, 'demo01_edit_point', id), 'The feature is unchanged').toEqual(before);
    });
  });

  test('#50 Delete feature', async ({ page, request }) => {
    const details = `pw-50-${Date.now()}`;
    const id = await createFeature(request, 'demo01_edit_point', point([X, Y]), { details });

    await test.step('1. Click on the map on the feature', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
      await selectFeatureOnMap(page, [X, Y]);
      await expect(formField(page, 'details')).toHaveValue(details);
    });

    await test.step('2. Delete -> the feature is not visible on the map any more', async () => {
      await editPanel(page).locator('#delete-btn').click();
      await expect(modal(page)).toContainText('Do you want to delete this feature?');
      await modal(page).locator('button', { hasText: 'Yes' }).click();
      await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature deleted');
      expect(await getFeature(request, 'demo01_edit_point', id), 'Feature removed from the database').toBeNull();
      await clickOnMap(page, [X, Y]);
      await expect(page.locator('girafe-edit-form .attribute-form'), 'No feature to select any more').toHaveCount(0);
    });
  });

  test('#51 Delete vertex menu', async ({ page, request }) => {
    const vertices: [number, number][] = [
      [X - 100, Y],
      [X, Y + 50],
      [X + 100, Y]
    ];
    await createFeature(request, 'demo02_edit_line', lineString(vertices), { details: `pw-51-${Date.now()}` });

    await test.step('1. A line with several vertices is being edited', async () => {
      await startEditing(page, 'demo02_edit_line');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
      await selectFeatureOnMap(page, vertices[1]);
    });

    await test.step('2. Right click on a vertex -> a submenu with a "Delete vertex" entry is displayed', async () => {
      await clickOnMap(page, vertices[1], { button: 'right' });
      await expect(page.getByText('Delete vertex')).toBeVisible();
    });

    await test.step('3. Delete vertex -> the vertex is removed and the line geometry updated', async () => {
      await page.getByText('Delete vertex').click();
      await editButton(page, 'Save').click();
      const [feature] = await findFeatures(request, 'demo02_edit_line', 'pw-51-');
      expect(feature.geometry.coordinates).toHaveLength(2);
    });
  });

  test('#52 Stop editing', async ({ page, request }) => {
    await createFeature(request, 'demo01_edit_point', point([X, Y]), { details: `pw-52-${Date.now()}` });

    await test.step('1. Select the layer to edit', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
    });

    await test.step('2. Select a feature of this layer', async () => {
      await selectFeatureOnMap(page, [X, Y]);
    });

    await test.step('3. Stop editing -> the layer is not editable any more', async () => {
      await toggleEditButtonInTree(page);
      await expect(editPanel(page).locator('#layer-selector')).toHaveCount(0);
      await clickOnMap(page, [X, Y]);
      await expect(page.locator('girafe-edit-form .attribute-form')).toHaveCount(0);
    });
  });

  test('#53 Stop editing with a drawn feature', async ({ page }) => {
    await test.step('1. Select the layer to edit', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
    });

    await test.step('2. Draw a feature', async () => {
      await editButton(page, 'Draw point').click();
      await clickOnMap(page, [X, Y]);
      await expect(page.locator('girafe-edit-form .attribute-form')).toBeVisible();
    });

    await test.step('3. Stop editing -> a message notifies about the unsaved changes', async () => {
      await toggleEditButtonInTree(page);
      await expect(modal(page)).toContainText('Cancel and discard the current changes?');
    });
  });

  test('#54 Stop editing with a modified feature', async ({ page, request }) => {
    await createFeature(request, 'demo01_edit_point', point([X, Y]), { details: `pw-54-${Date.now()}` });

    await test.step('1. Select the layer to edit', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
    });

    await test.step('2. Select a feature', async () => {
      await selectFeatureOnMap(page, [X, Y]);
    });

    await test.step('3. Modify the attributes', async () => {
      await formField(page, 'details').fill('pw-54-modified');
    });

    await test.step('4. Stop editing -> a message notifies about the unsaved changes', async () => {
      await toggleEditButtonInTree(page);
      await expect(modal(page)).toContainText('Cancel and discard the current changes?');
    });
  });

  for (const { collection, kind, vertices, geometry } of [
    {
      collection: 'demo02_edit_line',
      kind: 'line',
      vertices: [[X - 100, Y], [X, Y], [X + 100, Y]] as [number, number][],
      geometry: () => lineString([[X - 100, Y], [X, Y], [X + 100, Y]])
    },
    {
      collection: 'demo03_edit_polygon',
      kind: 'polygon',
      vertices: [[X - 100, Y - 100], [X + 100, Y - 100], [X + 100, Y + 100], [X - 100, Y + 100]] as [number, number][],
      geometry: () => polygon([[X - 100, Y - 100], [X + 100, Y - 100], [X + 100, Y + 100], [X - 100, Y + 100]])
    }
  ]) {
    test(`#55 Same for a ${kind} layer`, async ({ page, request }) => {
      const details = `pw-55-${kind}-${Date.now()}`;
      const id = await createFeature(request, collection, geometry(), { details });

      await test.step(`Select an existing ${kind}, the attributes are displayed`, async () => {
        await startEditing(page, collection);
        await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
        await selectFeatureOnMap(page, vertices[1]);
        await expect(formField(page, 'details')).toHaveValue(details);
      });

      await test.step('Move a vertex and save -> the modification is saved', async () => {
        await dragOnMap(page, vertices[0], [vertices[0][0] - 50, vertices[0][1] - 50]);
        await editButton(page, 'Save').click();
        await expect(modal(page), 'No error message').toHaveCount(0);
        await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature saved');
        const feature = await getFeature(request, collection, id);
        const first = kind === 'line' ? feature.geometry.coordinates[0] : feature.geometry.coordinates[0][0];
        const expected = lv95ToWgs84([vertices[0][0] - 50, vertices[0][1] - 50]);
        expect(first[0]).toBeCloseTo(expected[0], 3);
        expect(first[1]).toBeCloseTo(expected[1], 3);
      });

      await test.step('Delete it -> it is removed', async () => {
        await selectFeatureOnMap(page, vertices[1]);
        await editPanel(page).locator('#delete-btn').click();
        await modal(page).locator('button', { hasText: 'Yes' }).click();
        await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature deleted');
        expect(await getFeature(request, collection, id)).toBeNull();
      });
    });
  }

  test('#60 Select overlapping polygons', async ({ page, request }) => {
    await createFeature(
      request,
      'demo03_edit_polygon',
      polygon([[X - 200, Y - 200], [X + 100, Y - 200], [X + 100, Y + 100], [X - 200, Y + 100]]),
      { details: `pw-60-a-${Date.now()}` }
    );
    await createFeature(
      request,
      'demo03_edit_polygon',
      polygon([[X - 100, Y - 100], [X + 200, Y - 100], [X + 200, Y + 200], [X - 100, Y + 200]]),
      { details: `pw-60-b-${Date.now()}` }
    );

    await test.step('1-3. Open the editing panel and choose a layer with editable polygons', async () => {
      await startEditing(page, 'demo03_edit_polygon');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
    });

    await test.step('4. Select overlapping polygons -> a list with the names of all concerned polygons appears', async () => {
      await clickOnMap(page, [X, Y]);
      await expect(editPanel(page).getByText(/pw-60-a-/)).toBeVisible();
      await expect(editPanel(page).getByText(/pw-60-b-/)).toBeVisible();
    });

    await test.step('6. Click on a name of the list -> the polygon is opened for editing', async () => {
      await editPanel(page).getByText(/pw-60-b-/).click();
      await expect(formField(page, 'details')).toHaveValue(/pw-60-b-/);
    });
  });

  test('#61 Wrong values in the fields', async ({ page, request }) => {
    await createFeature(request, 'demo01_edit_point', point([X, Y]), { details: `pw-61-${Date.now()}` });

    await test.step('1-3. Open the editing panel and select an object', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
      await selectFeatureOnMap(page, [X, Y]);
    });

    await test.step('4. Enter wrong values -> the field shows an error and the save button is deactivated', async () => {
      // code: 3 upper case letters (pattern ^[A-Z]{3}$ of the schema)
      await formField(page, 'code').fill('a1');
      await formField(page, 'code').blur();
      await expect(page.locator('girafe-edit-form .validation-error').first()).toBeVisible();
      await expect(editButton(page, 'Save')).toBeDisabled();
    });
  });

  test('#189 OAPIF editing - schema-driven form', async ({ page, request }) => {
    const details = `pw-189-${Date.now()}`;
    await createFeature(request, 'demo01_edit_point', point([X, Y]), { details, code: 'ABC' });

    await test.step('1. Select a feature: fields ordered as in the schema, with the appropriate inputs', async () => {
      await startEditing(page, 'demo01_edit_point');
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
      await selectFeatureOnMap(page, [X, Y]);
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
      // Typed with the keyboard: the form validates the fields on keyup and change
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
      await editButton(page, 'Save').click();
      await expect(modal(page), 'No error message').toHaveCount(0);
      await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature saved');
      const [feature] = await findFeatures(request, 'demo01_edit_point', details);
      expect(feature.properties).toMatchObject({ code: 'XYZ', state: 'CLOSED' });
    });
  });

  test('#190 OAPIF editing - geometries and CRS', async ({ page, request }) => {
    const details = `pw-190-${Date.now()}`;
    await createFeature(request, 'demo05_edit_multipolygon', {
      type: 'MultiPolygon',
      coordinates: [polygon([[X - 100, Y - 100], [X + 100, Y - 100], [X + 100, Y + 100], [X - 100, Y + 100]]).coordinates]
    }, { details });
    const [before] = await findFeatures(request, 'demo05_edit_multipolygon', details);

    await test.step('1. Switch the map to a projection different from the collection CRS', async () => {
      await page.evaluate(() => ((document as any).geogirafe.state.projection = 'EPSG:3857'));
    });

    await test.step('2. Start editing -> the user is prompted to switch the map CRS', async () => {
      await startEditing(page, 'demo05_edit_multipolygon');
      await expect(modal(page)).toContainText('Please switch the map to the layer coordinate system');
      await modal(page).locator('button', { hasText: 'Ok, switch' }).click();
      await expect.poll(() => page.evaluate(() => (document as any).geogirafe.state.projection)).toBe('EPSG:2056');
    });

    await test.step('3. Modify a multi-polygon -> saved without precision loss, with the right dimensions', async () => {
      await centerMap(page, TEST_AREA.center, TEST_AREA.resolution);
      await selectFeatureOnMap(page, [X, Y]);
      await formField(page, 'code').fill('MPG');
      await formField(page, 'code').blur();
      await editButton(page, 'Save').click();
      await expect(modal(page), 'No error message').toHaveCount(0);
      await expect(editPanel(page).locator('.successMsg')).toHaveText('Feature saved');
      const [after] = await findFeatures(request, 'demo05_edit_multipolygon', details);
      expect(after.geometry.type).toBe('MultiPolygon');
      const flatBefore = before.geometry.coordinates.flat(3) as number[];
      const flatAfter = after.geometry.coordinates.flat(3) as number[];
      expect(flatAfter.length, '2D coordinates, same number of vertices').toBe(flatBefore.length);
      flatAfter.forEach((value, i) => expect(value).toBeCloseTo(flatBefore[i], 6));
    });
  });
});
