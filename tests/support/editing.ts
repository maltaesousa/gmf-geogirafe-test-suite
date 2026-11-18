import { APIRequestContext, BrowserContext, expect, Page } from '@playwright/test';
import { fixEditUrl, OAPIF_URL, treeItem, DEMO } from './helpers';

/**
 * Known GeoMapFish 2.10 bugs of the mapserv_proxy with OGC API - Features (tested strictly by Editing #189):
 * - the links of the QGIS Server responses point to /ogcapi/... instead of /mapserv_proxy/qgisserver/ogcapi/...
 * - the Allow header of the OPTIONS response is removed, GeoGirafe then doesn't allow to create or delete.
 * This workaround (with fixEditUrl, see Editing #188) allows testing the GeoGirafe editing itself.
 */
export async function fixOapifProxy(context: BrowserContext) {
  await fixEditUrl(context);
  await context.route(/\/ogcapi\//, async (route) => {
    const url = new URL(route.request().url());
    if (!url.pathname.startsWith('/mapserv_proxy/')) {
      url.pathname = url.pathname.replace(/^\/ogcapi\//, `/${OAPIF_URL}/`);
    }
    if (route.request().method() === 'OPTIONS') {
      const response = await route.fetch({ url: url.toString() });
      await route.fulfill({
        response,
        headers: { ...response.headers(), allow: 'GET, OPTIONS, POST, DELETE, PUT, PATCH' }
      });
      return;
    }
    await route.continue({ url: url.toString() });
  });
}

export const WORKAROUND_ANNOTATION = {
  type: 'workaround',
  description: 'Edit URL, OAPIF links and Allow header of the proxy fixed, see Editing #188 and #189'
};

/** Geometry in WGS84 (the CRS of the OAPIF GeoJSON) from EPSG:2056 coordinates */
export function point(c: [number, number]): OapifGeometry {
  return { type: 'Point', coordinates: lv95ToWgs84(c) };
}
export function lineString(cs: [number, number][]): OapifGeometry {
  return { type: 'LineString', coordinates: cs.map(lv95ToWgs84) };
}
export function polygon(cs: [number, number][]): OapifGeometry {
  return { type: 'Polygon', coordinates: [[...cs, cs[0]].map(lv95ToWgs84)] };
}

/** Ids of the features created by the tests, far from the ids of the demo data */
let nextId = 900000 + Math.floor(Math.random() * 90000);
export function newFeatureId() {
  return nextId++;
}

/** Converts EPSG:2056 to WGS84 (approximation, good to a few meters), the CRS of the OAPIF GeoJSON */
export function lv95ToWgs84([e, n]: number[]): [number, number] {
  const y = (e - 2600000) / 1000000;
  const x = (n - 1200000) / 1000000;
  const lon =
    2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y * y * y;
  const lat =
    16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.014 * x * x * x;
  return [(lon * 100) / 36, (lat * 100) / 36];
}

export type OapifGeometry = { type: string; coordinates: any };

/**
 * Creates a feature through the OGC API - Features (with basic auth), with an explicit id:
 * gmf_project.qgs evaluates the default values on the provider side, QGIS then inserts a NULL id
 */
export async function createFeature(
  request: APIRequestContext,
  collection: string,
  geometry: OapifGeometry,
  properties: Record<string, unknown>
) {
  const id = newFeatureId();
  const response = await request.post(`${OAPIF_URL}/collections/${collection}/items`, {
    headers: { 'Content-Type': 'application/geo+json' },
    data: { type: 'Feature', geometry, properties: { id, ...properties } }
  });
  expect(response.status(), `Create a feature in ${collection}: ${await response.text()}`).toBe(201);
  return id;
}

export async function getFeature(request: APIRequestContext, collection: string, id: number | string) {
  const response = await request.get(`${OAPIF_URL}/collections/${collection}/items/${id}?f=json`);
  return response.ok() ? response.json() : null;
}

/** The features of a collection whose details start with the given prefix */
export async function findFeatures(request: APIRequestContext, collection: string, detailsPrefix: string) {
  const response = await request.get(`${OAPIF_URL}/collections/${collection}/items?f=json&limit=1000`);
  expect(response.ok(), `GET ${collection} items: ${response.status()}`).toBe(true);
  const json = await response.json();
  return (json.features as any[]).filter((f) => `${f.properties.details ?? ''}`.startsWith(detailsPrefix));
}

export async function deleteFeature(request: APIRequestContext, collection: string, id: number | string) {
  await request.delete(`${OAPIF_URL}/collections/${collection}/items/${id}`);
}

/** Removes all the features created by the tests (details starting with pw-) */
export async function deleteTestFeatures(request: APIRequestContext, collections: string[], prefix = 'pw-') {
  for (const collection of collections) {
    const features = await findFeatures(request, collection, prefix).catch(() => []);
    for (const feature of features) {
      await deleteFeature(request, collection, feature.id);
    }
  }
}

export const EDIT_COLLECTIONS = [
  'demo01_edit_point',
  'demo02_edit_line',
  'demo03_edit_polygon',
  'demo04_edit_multiline',
  'demo05_edit_multipolygon'
];

/** A free area for the test features, far from the seed point (x >= 2565000) */
export const TEST_AREA = { center: [2566000, 1211000] as [number, number], resolution: 2 };

export function editPanel(page: Page) {
  return page.locator('girafe-edit');
}

/** Opens the editing panel from the layertree edit button of demo_edit, then selects a collection */
export async function startEditing(page: Page, collection: string) {
  await page.locator('girafe-tree-view-group button[tip="Expand / Collapse"]').first().click();
  await treeItem(page, DEMO.layer).hover();
  await page.locator('girafe-tree-view button[tip="Edit layer"]').first().click();
  await expect(editPanel(page).locator('#layer-selector')).toBeVisible();
  await editPanel(page).locator('#layer-selector').selectOption(collection);
}

/** A field of the attribute form, by the name of the schema property */
export function formField(page: Page, name: string) {
  return page.locator(`girafe-edit-form #form-${name}`);
}

export function editButton(page: Page, text: string) {
  return editPanel(page).locator('button', { hasText: text }).first();
}

/** Basic auth of the admin user on the requests to the geoportal (see the loggedIn fixture option) */
export const ADMIN_BASIC_AUTH = { loggedIn: true };
