import type { BrowserContext, Page } from '@playwright/test';
import { getState, openPanel, patchConfig } from './helpers';

export type Photo = { id: string; lonLat: [number, number] };
type Provider = 'mapillary' | 'google';

/** Colors of the simulated 360° photos in each direction */
export const DIRECTION_COLORS = { north: [255, 0, 0], east: [0, 255, 0], south: [0, 0, 255], west: [255, 255, 0] };

/** Equirectangular photo, with the north in the middle, as a BMP: no encoder needed */
function photoBmp(): Buffer {
  const [width, height] = [1024, 512];
  const bmp = Buffer.alloc(54 + width * height * 3);
  bmp.write('BM');
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18);
  bmp.writeInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  const { north, east, south, west } = DIRECTION_COLORS;
  const colors = [south, west, north, east];
  for (let i = 0; i < width * height; i++) {
    const [r, g, b] = colors[Math.floor(((i % width) / width) * 4 + 0.5) % 4];
    bmp.set([b, g, r], 54 + i * 3);
  }
  return bmp;
}

/** Simulates the API of Mapillary; the viewer is the real one, loaded from unpkg.com. Returns the searches of GeoGirafe. */
export async function mockMapillary(context: BrowserContext, photos: () => Photo[]): Promise<URLSearchParams[]> {
  await patchConfig(context, { streetview: { mapillary: { accessToken: 'fake-token' } } });
  const searches: URLSearchParams[] = [];
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await context.route('https://graph.mapillary.com/**', async (route) => {
    const url = new URL(route.request().url());
    const ids = url.searchParams.get('image_ids')?.split(',');
    if (url.searchParams.has('lng')) {
      searches.push(url.searchParams);
    }
    const data = photos()
      .filter((photo) => !ids || ids.includes(photo.id))
      .map(({ id, lonLat }) => ({
        id,
        geometry: { type: 'Point', coordinates: lonLat },
        computed_geometry: { type: 'Point', coordinates: lonLat },
        sequence: `sequence-${id}`,
        altitude: 1000,
        computed_altitude: 2,
        atomic_scale: 1,
        camera_parameters: [],
        camera_type: 'spherical',
        captured_at: 1_700_000_000_000,
        compass_angle: 0,
        computed_compass_angle: 0,
        // Camera looking at the north
        computed_rotation: [Math.PI / 2, 0, 0],
        exif_orientation: 1,
        width: 1024,
        height: 512,
        merge_cc: 1,
        quality_score: 1,
        thumb_1024_url: 'https://scontent.xx.fbcdn.net/photo.bmp',
        thumb_2048_url: 'https://scontent.xx.fbcdn.net/photo.bmp'
      }));
    await route.fulfill({ headers, json: { data } });
  });
  await context.route('https://*.fbcdn.net/**', (route) => route.fulfill({ headers, contentType: 'image/bmp', body: photoBmp() }));
  return searches;
}

/** Replaces the Google Maps API, which can't be loaded without a key: the panorama only shows the id of the photo */
export async function mockGoogleStreetView(context: BrowserContext, photos: Photo[]): Promise<URLSearchParams[]> {
  await patchConfig(context, { streetview: { google: { apiKey: 'fake-key' } } });
  const loadings: URLSearchParams[] = [];
  const api = (panos: Photo[], callback: string) => {
    const listeners: Record<string, () => void> = {};
    class StreetViewPanorama {
      private pano?: Photo;
      private pov = { heading: 0, pitch: 0 };
      constructor(private readonly target: HTMLElement) {}
      addListener(type: string, listener: () => void) {
        listeners[type] = listener;
      }
      getPosition() {
        const lonLat = this.pano?.lonLat;
        return lonLat && { lng: () => lonLat[0], lat: () => lonLat[1] };
      }
      getPov() {
        return this.pov;
      }
      setPov(pov: { heading: number; pitch: number }) {
        this.pov = pov;
        listeners.pov_changed();
      }
      setPano(id: string) {
        this.pano = panos.find((pano) => pano.id === id);
        this.target.textContent = id;
        // The user turns the view
        this.target.onclick = () => this.setPov({ heading: 90, pitch: 0 });
        listeners.position_changed();
      }
      setVisible(visible: boolean) {
        this.target.style.visibility = visible ? 'visible' : 'hidden';
      }
    }
    class StreetViewService {
      async getPanorama({ location, radius }: { location: { lng: number; lat: number }; radius: number }) {
        const distance = ({ lonLat }: Photo) =>
          Math.hypot((lonLat[0] - location.lng) * 76_000, (lonLat[1] - location.lat) * 111_000);
        const [pano] = panos.filter((p) => distance(p) <= radius).sort((a, b) => distance(a) - distance(b));
        if (!pano) {
          throw Object.assign(new Error('ZERO_RESULTS'), { code: 'ZERO_RESULTS' });
        }
        return { data: { location: { pano: pano.id } } };
      }
    }
    const library = { StreetViewPanorama, StreetViewService, StreetViewPreference: { NEAREST: 'nearest' } };
    (window as any).google = { maps: { importLibrary: async () => library } };
    (window as any)[callback]();
  };
  await context.route('https://maps.googleapis.com/maps/api/js?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    loadings.push(params);
    return route.fulfill({
      contentType: 'text/javascript',
      body: `(${api})(${JSON.stringify(photos)}, ${JSON.stringify(params.get('callback'))})`
    });
  });
  return loadings;
}

/** Next to the 2D map */
export async function showStreetView(page: Page, provider: Provider) {
  await openPanel(page, 'layout-panel');
  await page.locator('girafe-layout button[tip="2x1"]').click();
  await page.locator('girafe-layout select.cell-select').nth(1).selectOption(`streetview-${provider}`);
  await openPanel(page, 'layout-panel');
}

export const streetViewHeading = (page: Page, provider: Provider): Promise<number | undefined> =>
  getState(page, `streetview.views.${provider}.heading`);

/** On the map; the rotation in degrees */
export async function streetViewMarker(page: Page): Promise<{ position: number[]; rotation: number } | undefined> {
  return page.evaluate(() => {
    for (const layer of (document as any).geogirafe.context.mapManager.getMap().getLayers().getArray()) {
      for (const feature of layer.getSource?.()?.getFeatures?.() ?? []) {
        const image = feature.getStyle?.()?.getImage?.();
        if (image?.getSrc?.()?.includes('streetview-marker')) {
          return { position: feature.getGeometry().getCoordinates(), rotation: (image.getRotation() * 180) / Math.PI };
        }
      }
    }
    return undefined;
  });
}
