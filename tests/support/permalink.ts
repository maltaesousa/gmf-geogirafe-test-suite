import { Browser, BrowserContext, BrowserContextOptions, expect, Page } from '@playwright/test';
import LZString from 'lz-string';
import { baseURL } from '../../playwright.config';
import { waitForMapRendered } from './helpers';

export async function selectedFeatures(page: Page): Promise<Record<string, unknown>[]> {
  return page.evaluate(() =>
    ((document as any).geogirafe.state.selection.selectedFeatures ?? []).map((feature: any) => {
      const properties = { ...feature.getProperties() };
      delete properties.geometry;
      delete properties.boundedBy;
      return properties;
    })
  );
}

export async function drawnFeatures(page: Page): Promise<{ type: string }[]> {
  return page.evaluate(() =>
    ((document as any).geogirafe.state.extendedState.drawing?.features ?? []).map((feature: any) => ({
      type: feature.olFeature?.getGeometry?.()?.getType?.() ?? feature.type ?? String(feature.shape)
    }))
  );
}

/** Keyed by tree path */
export async function layerStates(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const states: Record<string, string> = {};
    const walk = (layers: any[], path: string) => {
      for (const layer of layers ?? []) {
        const name = `${path}${layer.name}`;
        states[name] = layer.activeState;
        walk(layer.children, `${name}/`);
      }
    };
    walk((document as any).geogirafe.state.layers.layersList, '');
    return states;
  });
}

export async function longShareLink(page: Page): Promise<string> {
  const hash = await page.evaluate(() => (document as any).geogirafe.context.shareManager.getStateToShare());
  return `${baseURL}#${hash}`;
}

/** Hash = LZString(LZString(state) + '-' + LZString(extendedState)) */
export function rewriteShareLink(link: string, mutate: (state: Record<string, string>) => void): string {
  const [base, hash] = link.split('#');
  const [state, extendedState] = LZString.decompressFromBase64(hash)!.split('-');
  const parsedState = JSON.parse(LZString.decompressFromBase64(state)!);
  mutate(parsedState);
  const newHash = LZString.compressToBase64(`${LZString.compressToBase64(JSON.stringify(parsedState))}-${extendedState}`);
  return `${base}#${newHash}`;
}

/** Like another user (state is per-tab). Doesn't inherit playwright.config.ts: service workers allowed */
export async function openInNewContext(
  browser: Browser,
  url: string,
  prepare?: (context: BrowserContext) => Promise<void>,
  options?: BrowserContextOptions
): Promise<Page> {
  const context = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    locale: 'en-US',
    viewport: { width: 1600, height: 900 },
    ...options
  });
  await context.addInitScript((key) => {
    if (!window.localStorage.getItem(key)) {
      window.localStorage.setItem(key, JSON.stringify({ onboardingTourAlreadyDone: 'true' }));
    }
  }, baseURL);
  if (prepare) {
    await prepare(context);
  }
  const page = await context.newPage();
  await page.goto(url);
  await page.locator('div#splash-screen').waitFor({ state: 'detached' });
  await waitForMapRendered(page);
  return page;
}

export async function generateShortLink(page: Page): Promise<string> {
  await page.locator('button[tip="share-panel"]').first().click();
  await page.locator('girafe-share #btn-copy-short').click();
  const input = page.locator('girafe-share input[aria-label="Share link"]');
  await expect(input).toHaveValue(/^https?:\/\//);
  return input.inputValue();
}
