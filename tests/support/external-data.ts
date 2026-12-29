import { expect, Page } from '@playwright/test';
import { dropFileOnMap, openPanel, treeItem } from './helpers';

/** WGS84, near the demo data */
export const NEUCHATEL = {
  point: [6.8859, 47.0487],
  line: [
    [6.88, 47.045],
    [6.89, 47.05],
    [6.9, 47.048]
  ],
  polygon: [
    [6.87, 47.04],
    [6.88, 47.04],
    [6.88, 47.046],
    [6.87, 47.046],
    [6.87, 47.04]
  ]
};

function geojsonFile(): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name: 'pw point' }, geometry: { type: 'Point', coordinates: NEUCHATEL.point } },
      { type: 'Feature', properties: { name: 'pw line' }, geometry: { type: 'LineString', coordinates: NEUCHATEL.line } },
      { type: 'Feature', properties: { name: 'pw polygon' }, geometry: { type: 'Polygon', coordinates: [NEUCHATEL.polygon] } }
    ]
  });
}

/** Red line, width 4 */
function kmlFile(): string {
  const coordinates = NEUCHATEL.line.map((c) => c.join(',')).join(' ');
  return `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <Style id="red"><LineStyle><color>ff0000ff</color><width>4</width></LineStyle></Style>
    <Placemark>
      <name>pw kml line</name>
      <styleUrl>#red</styleUrl>
      <LineString><coordinates>${coordinates}</coordinates></LineString>
    </Placemark>
  </Document>
</kml>`;
}

export function gpxFile(): string {
  const points = NEUCHATEL.line.map(([lon, lat]) => `<trkpt lat="${lat}" lon="${lon}"></trkpt>`).join('');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="playwright" xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="${NEUCHATEL.point[1]}" lon="${NEUCHATEL.point[0]}"><name>pw waypoint</name></wpt>
  <trk><name>pw track</name><trkseg>${points}</trkseg></trk>
</gpx>`;
}

/** One feature inside, one outside the map max extent */
export function partlyOutOfBoundsGeojsonFile(): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name: 'inside' }, geometry: { type: 'Point', coordinates: NEUCHATEL.point } },
      { type: 'Feature', properties: { name: 'outside' }, geometry: { type: 'Point', coordinates: [-74, 40.7] } }
    ]
  });
}

/** Allowed by the CSP */
export const GEOADMIN_WMS = 'https://wms.geo.admin.ch/?lang=en';

/** A queryable layer of this WMS that covers Neuchâtel */
export const MUNICIPALITY_LAYER = 'Information about Municipality - CS';

export async function dropKml(page: Page) {
  await dropFileOnMap(page, 'pw.kml', 'application/vnd.google-earth.kml+xml', kmlFile());
  await expect(treeItem(page, 'pw.kml')).toBeVisible();
}

export async function dropGeojson(page: Page) {
  await dropFileOnMap(page, 'pw.geojson', 'application/geo+json', geojsonFile());
  await expect(treeItem(page, 'pw.geojson')).toBeVisible();
}

/** In the list of layers of a connected online resource */
export async function addExternalLayer(page: Page, title: string) {
  await page.locator('girafe-ext-layer #layer-search-field').fill(title);
  await page.locator('girafe-ext-layer li.result', { hasText: title }).first().locator('button').first().click();
  await page.locator('girafe-ext-layer #add').click();
  await expect(treeItem(page, title)).toBeVisible();
}

export async function importMunicipalityLayer(page: Page) {
  await openPanel(page, 'external-entry');
  await page.locator('girafe-ext-layer #url').fill(GEOADMIN_WMS);
  await page.locator('girafe-ext-layer button.scan-button').click();
  await expect(page.locator('girafe-ext-layer li.result').first()).toBeVisible({ timeout: 30_000 });
  await addExternalLayer(page, MUNICIPALITY_LAYER);
}
