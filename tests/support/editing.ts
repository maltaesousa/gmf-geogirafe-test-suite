import { APIRequestContext, expect, Page } from '@playwright/test';
import { OAPIF_URL, treeItem, DEMO } from './helpers';
import { expandGroup } from './layertree';

/** EPSG:2056 in, WGS84 out (OAPIF GeoJSON CRS) */
export function point(c: [number, number]): OapifGeometry {
  return { type: 'Point', coordinates: lv95ToWgs84(c) };
}
export function lineString(cs: [number, number][]): OapifGeometry {
  return { type: 'LineString', coordinates: cs.map(lv95ToWgs84) };
}
export function polygon(cs: [number, number][]): OapifGeometry {
  return { type: 'Polygon', coordinates: [[...cs, cs[0]].map(lv95ToWgs84)] };
}

/** Approximation, accurate to a few meters */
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

/** Returns the id of the created feature */
export async function createFeature(
  request: APIRequestContext,
  collection: string,
  geometry: OapifGeometry,
  properties: Record<string, unknown>
) {
  // The id comes from a DB sequence, read it from the Location header
  const response = await request.post(`${OAPIF_URL}/collections/${collection}/items`, {
    headers: { 'Content-Type': 'application/geo+json' },
    data: { type: 'Feature', geometry, properties }
  });
  expect(response.status(), `Create a feature in ${collection}: ${await response.text()}`).toBe(201);
  const id = Number(response.headers()['location']?.split('/').pop());
  expect(id, `Id of the created feature (Location: ${response.headers()['location']})`).toBeGreaterThan(0);
  return id;
}

export async function getFeature(request: APIRequestContext, collection: string, id: number | string) {
  const response = await request.get(`${OAPIF_URL}/collections/${collection}/items/${id}?f=json`);
  return response.ok() ? response.json() : null;
}

export async function findFeatures(request: APIRequestContext, collection: string, detailsPrefix: string) {
  const response = await request.get(`${OAPIF_URL}/collections/${collection}/items?f=json&limit=1000`);
  expect(response.ok(), `GET ${collection} items: ${response.status()}`).toBe(true);
  const json = await response.json();
  return (json.features as any[]).filter((f) => `${f.properties.details ?? ''}`.startsWith(detailsPrefix));
}

export async function deleteFeature(request: APIRequestContext, collection: string, id: number | string) {
  await request.delete(`${OAPIF_URL}/collections/${collection}/items/${id}`);
}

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

/** Free of demo features */
export const TEST_AREA = { center: [2563000, 1199000] as [number, number], resolution: 2 };

export function editPanel(page: Page) {
  return page.locator('girafe-edit');
}

export async function openEditPanel(page: Page) {
  await expandGroup(page, DEMO.group);
  await treeItem(page, DEMO.layer).hover();
  await page.locator('girafe-tree-view button[tip="Edit layer"]').first().click();
  await expect(editPanel(page).locator('#layer-selector')).toBeVisible();
}

export async function selectEditLayer(page: Page, collection: string) {
  await editPanel(page).locator('#layer-selector').selectOption(collection);
}

export async function startEditing(page: Page, collection: string) {
  await openEditPanel(page);
  await selectEditLayer(page, collection);
}

export function formField(page: Page, name: string) {
  return page.locator(`girafe-edit-form #form-${name}`);
}

export function editButton(page: Page, text: string) {
  return editPanel(page).locator('button', { hasText: text }).first();
}

export const ADMIN_BASIC_AUTH = { loggedIn: true };
