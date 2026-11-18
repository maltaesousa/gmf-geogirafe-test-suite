import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { setSelectPreference } from './support/ui';

const newsIcon = (page: Page) => page.locator('girafe-news-button button[tip="news"] img');

/** Sum of the RGB components of a CSS color */
function brightness(color: string) {
  const [r, g, b] = color.match(/\d+(\.\d+)?/g)!.map(Number);
  return r + g + b;
}

async function expectReadableNews(page: Page) {
  const item = page.locator('girafe-news .news-item').first();
  await expect(item.locator('.news-title')).toBeVisible();
  await expect(item.locator('.news-title')).not.toHaveText('');
  const [text, background] = await item.evaluate((element) => {
    const title = element.querySelector('.news-title')!;
    let node: Element | null = element;
    let bkg = 'rgba(0, 0, 0, 0)';
    while (node && (bkg === 'rgba(0, 0, 0, 0)' || bkg === 'transparent')) {
      bkg = getComputedStyle(node).backgroundColor;
      node = node.parentElement ?? ((node.getRootNode() as ShadowRoot).host as Element | null);
    }
    return [getComputedStyle(title).color, bkg];
  });
  expect(Math.abs(brightness(text) - brightness(background)), `Contrast of ${text} on ${background}`).toBeGreaterThan(300);
}

test.describe('News', () => {
  test('#232 News panel', async ({ page }) => {
    await test.step('News configured (Atom feed): the news button indicates unread news', async () => {
      await expect(newsIcon(page)).toHaveAttribute('src', /bell-warn\.svg/, { timeout: 30_000 });
    });

    await test.step('Open the news panel: the news are listed and readable (light mode)', async () => {
      await page.locator('girafe-news-button button[tip="news"]').click();
      await expect(page.locator('girafe-news .news-item').first()).toBeVisible({ timeout: 30_000 });
      expect(await page.locator('girafe-news .news-item').count()).toBeGreaterThan(0);
      await expectReadableNews(page);
    });

    await test.step('The news are readable in dark mode', async () => {
      await setSelectPreference(page, 'darkFrontendMode', 'dark');
      await page.locator('girafe-news-button button[tip="news"]').click();
      await expect(page.locator('girafe-news .news-item').first()).toBeVisible();
      await expectReadableNews(page);
    });

    await test.step('The news button indicates that there are no more unread news', async () => {
      await expect(newsIcon(page)).toHaveAttribute('src', /bell\.svg/);
      await expect(newsIcon(page)).not.toHaveAttribute('src', /bell-warn/);
    });
  });
});
