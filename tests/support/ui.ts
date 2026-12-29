import { Locator, Page } from '@playwright/test';
import { boundingBox, getState, openPanel } from './helpers';

export async function setSelectPreference(page: Page, id: string, value: string) {
  await showUserPreferences(page);
  await page.locator(`girafe-user-preferences select#${id}`).selectOption(value);
}

export async function showUserPreferences(page: Page) {
  if (!(await getState(page, 'interface.userPreferencesPanelVisible'))) {
    await openPanel(page, 'user-preferences-panel');
  }
}

/** From the element center */
export async function dragBy(page: Page, locator: Locator, dx: number, dy: number) {
  const box = await boundingBox(locator);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 5 });
  await page.mouse.move(x + dx, y + dy, { steps: 5 });
  await page.mouse.up();
}

export function collectErrors(page: Page, errors: string[] = []): string[] {
  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(message.text());
    }
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}
