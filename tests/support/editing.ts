import { APIRequestContext, BrowserContext, expect, Page } from '@playwright/test';
import { DEMO, OAPIF_URL, patchJsonResponse, treeItem } from './helpers';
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

/** Layers of DEMO.group where the tests create features */
export const EDIT_COLLECTIONS = DEMO.layers.slice(0, 5);

/** Prefix of the details of the features created by the tests */
export const TEST_PREFIX = 'pw-';

async function createFeature(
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

/** Features of one test, with their own details and their own area: the tests run in parallel on the same data */
export class TestFeatures {
  /** Details of the features, or their prefix */
  readonly details: string;
  /** 1 km wide, free of demo features. The layer demo06_edit_parent covers it */
  readonly center: [number, number];
  private readonly collections = new Set([DEMO.layer]);

  constructor(
    private readonly request: APIRequestContext,
    parallelIndex: number
  ) {
    this.details = `${TEST_PREFIX}${Date.now()}-${parallelIndex}`;
    this.center = [2563000 + parallelIndex * 1000, 1199000];
  }

  /** Coordinate relative to the center */
  readonly at = (dx: number, dy: number): [number, number] => [this.center[0] + dx, this.center[1] + dy];

  /** Returns the id of the created feature */
  readonly create = (collection: string, geometry: OapifGeometry, properties: Record<string, unknown> = {}) => {
    this.collections.add(collection);
    return createFeature(this.request, collection, geometry, { details: this.details, ...properties });
  };

  /** Only the ones of this test, also when created in the editing panel (in DEMO.layer) */
  async deleteAll() {
    for (const collection of this.collections) {
      await deleteFeatures(this.request, collection, this.details);
    }
  }
}

export async function deleteFeatures(
  request: APIRequestContext,
  collection: string,
  detailsPrefix: string,
  filter: (details: string) => boolean = () => true
) {
  for (const { id, properties } of await findFeatures(request, collection, detailsPrefix)) {
    if (filter(properties.details)) {
      await request.delete(`${OAPIF_URL}/collections/${collection}/items/${id}`);
    }
  }
}

/** Simulates another configuration of the fields in QGIS: keywords merged into the schema, by property */
export async function patchSchema(context: BrowserContext, collection: string, keywords: Record<string, object>) {
  await patchJsonResponse(context, `**/collections/${collection}/schema*`, ({ properties }) => {
    for (const [name, values] of Object.entries(keywords)) {
      Object.assign(properties[name], values);
    }
  });
}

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

export function formField(page: Page, name: string) {
  return page.locator(`girafe-edit-form #form-${name}`);
}

export function editButton(page: Page, text: string) {
  return editPanel(page).locator('button', { hasText: text }).first();
}
