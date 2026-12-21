import { test, expect } from './support/fixtures';
import { DEMO } from './support/helpers';
import { answerConfirm, expandGroup, IGNORE_CERTIFICATE_ERRORS, loginWithForm, treeElement } from './support/layertree';

// The authentication needs the service worker, see IGNORE_CERTIFICATE_ERRORS
test.use({ ...IGNORE_CERTIFICATE_ERRORS, serviceWorkers: 'allow' });

test.describe('Authentication', () => {
  test('#11 Legacy authentication', async ({ page }) => {
    await test.step('Logged out, the secured layer is not in the layertree', async () => {
      await expandGroup(page, DEMO.mixedGroup);
      await expect(treeElement(page, DEMO.mapserverLayer)).toBeVisible();
      await expect(treeElement(page, DEMO.privateLayer)).toHaveCount(0);
    });

    await test.step('Log in', async () => {
      await loginWithForm(page);
      await expect(page.locator('girafe-oauth button.logged-in')).toContainText(DEMO_USER);
    });

    await test.step('Layertree is reloaded, a secured layer can be seen', async () => {
      await expandGroup(page, DEMO.mixedGroup);
      await expect(treeElement(page, DEMO.privateLayer)).toBeVisible();
    });

    await test.step('Log out', async () => {
      await page.locator('girafe-oauth button.logged-in').click();
      await answerConfirm(page, 'Yes');
      await expect(page.locator('girafe-oauth #login-btn')).toBeVisible();
      await expect(treeElement(page, DEMO.privateLayer)).toHaveCount(0);
    });
  });

  test.describe('permalink with a secured layer', () => {
    test.use({ startPath: `?layers=${DEMO.privateLayer}` });

    test('#15 Open a link with a secured layer while logged out', async ({ page }) => {
      await test.step('The user is logged out', async () => {
        await expect(page.locator('girafe-oauth #login-btn')).toBeVisible();
      });

      await test.step('The user is asked to log in to see the secured layer', async () => {
        const loginRequest = page
          .locator('girafe-infobox .content > div, girafe-modals #content:not(.hidden)')
          .filter({ hasText: /log ?in/i });
        await expect(loginRequest.first()).toBeVisible();
      });
    });
  });

  test('#204 GeoMapFish login form (loginMode "form")', async ({ page }) => {
    await test.step('Click on login: the backend login.html form is used', async () => {
      await page.locator('girafe-oauth #login-btn').click();
      await page.waitForURL(/\/login\.html\?came_from=/);
      await expect(page.locator('form#loginForm')).toBeVisible();
    });

    await test.step('After the authentication, the user is logged in', async () => {
      await page.locator('#login').fill('admin');
      await page.locator('#password').fill('admin');
      await page.locator('input[type="submit"]').click();
      await page.waitForURL(/authentified=true/);
      await expect(page.locator('girafe-oauth button.logged-in')).toContainText(DEMO_USER);
    });
  });
});

const DEMO_USER = 'admin';
