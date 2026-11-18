import { Page } from '@playwright/test';

/** Drops a file on the OpenLayers viewport, like a drag and drop from the desktop */
export async function dropFileOnViewport(page: Page, fileName: string, mimeType: string, content: string) {
  const dataTransfer = await page.evaluateHandle(
    ([name, type, text]) => {
      const dt = new DataTransfer();
      dt.items.add(new File([text], name, { type }));
      return dt;
    },
    [fileName, mimeType, content]
  );
  const viewport = page.locator('girafe-map-2d .ol-viewport').first();
  await viewport.dispatchEvent('dragenter', { dataTransfer });
  await viewport.dispatchEvent('dragover', { dataTransfer });
  await viewport.dispatchEvent('drop', { dataTransfer });
}

/** Points, line and polygon around the demo data, in WGS84 (the projection of GeoJSON, KML and GPX) */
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

export function geojsonFile(): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name: 'pw point' }, geometry: { type: 'Point', coordinates: NEUCHATEL.point } },
      { type: 'Feature', properties: { name: 'pw line' }, geometry: { type: 'LineString', coordinates: NEUCHATEL.line } },
      { type: 'Feature', properties: { name: 'pw polygon' }, geometry: { type: 'Polygon', coordinates: [NEUCHATEL.polygon] } }
    ]
  });
}

/** A KML with a style: red line of width 4 */
export function kmlFile(): string {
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

/** A GeoJSON with one feature inside and one feature outside of the map maximum extent (in America) */
export function partlyOutOfBoundsGeojsonFile(): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { name: 'inside' }, geometry: { type: 'Point', coordinates: NEUCHATEL.point } },
      { type: 'Feature', properties: { name: 'outside' }, geometry: { type: 'Point', coordinates: [-74, 40.7] } }
    ]
  });
}

/** WMS of the Swiss federal geoportal, allowed by the Content Security Policy */
export const GEOADMIN_WMS = 'https://wms.geo.admin.ch/?lang=en';
