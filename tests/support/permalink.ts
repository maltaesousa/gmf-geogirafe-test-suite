import { Browser, BrowserContext, expect, Page } from '@playwright/test';
import LZString from 'lz-string';
import { baseURL } from '../../playwright.config';
import { openApp } from './fixtures';
import { openPanel } from './helpers';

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
  prepare?: (context: BrowserContext) => Promise<void>
): Promise<Page> {
  const context = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    locale: 'en-US',
    viewport: { width: 1600, height: 900 }
  });
  await prepare?.(context);
  return openApp(context, { path: url });
}

/** Opens the share panel */
export async function generateShortLink(page: Page): Promise<string> {
  await openPanel(page, 'share-panel');
  await page.locator('girafe-share #btn-copy-short').click();
  const input = page.locator('girafe-share input[aria-label="Share link"]');
  await expect(input).toHaveValue(/^https?:\/\//);
  return input.inputValue();
}
