import { Page } from '@playwright/test';
import { test, expect } from './support/fixtures';
import { centerMap, clickOnMap, DEMO, waitForMapRendered } from './support/helpers';
import {
  activateLayer,
  answerConfirm,
  chooseTheme,
  expandGroup,
  IGNORE_CERTIFICATE_ERRORS,
  loginWithForm,
  openThemeSelector,
  treeElement
} from './support/layertree';
import { selectedFeatures } from './support/query';

// The authentication needs the service worker, see IGNORE_CERTIFICATE_ERRORS
test.use({ ...IGNORE_CERTIFICATE_ERRORS, serviceWorkers: 'allow' });

const { theme: RESTRICTED_THEME, group: RESTRICTED_GROUP, layer: RESTRICTED, points: POINTS } = DEMO.restriction;

const featureNames = (gml: string) => [...gml.matchAll(/<ms:name>([^<]*)/g)].map((m) => m[1]);

async function isDrawnAt(page: Page, coordinate: [number, number]): Promise<boolean> {
  return page.evaluate(
    ([c, name]) => {
      const map = (document as any).geogirafe.context.mapManager.getMap();
      const layer = map.getAllLayers().find((l: any) => `${l.getSource()?.getParams?.().LAYERS}`.split(',').includes(name));
      return (layer?.getData(map.getPixelFromCoordinate(c))?.[3] ?? 0) > 0;
    },
    [coordinate, RESTRICTED] as const
  );
}

/** Names in the WFS response, so an empty result isn't mistaken for a late one */
async function queryNamesAt(page: Page, coordinate: [number, number]): Promise<string[]> {
  const response = page.waitForResponse(
    (r) => r.request().method() === 'POST' && (r.request().postData() ?? '').includes(RESTRICTED)
  );
  await clickOnMap(page, coordinate);
  return featureNames(await (await response).text());
}

test.describe('Authentication', () => {
  test.describe('#9 Restriction areas', () => {
    test('#9 Logged out, the restricted layer is not accessible', async ({ page, request }) => {
      await test.step('Its theme is not proposed', async () => {
        await openThemeSelector(page);
        await expect(page.locator('girafe-theme-select .theme-card span.theme-name[i18n="demo_bis"]')).toBeVisible();
        await expect(page.locator(`girafe-theme-select .theme-card span.theme-name[i18n="${RESTRICTED_THEME}"]`)).toHaveCount(0);
      });

      await test.step('The WFS returns no feature, even with forged roles', async () => {
        const roles = Array.from({ length: 200 }, (_, i) => i + 1).join(',');
        for (const forged of ['', `&role_ids=${roles}`, `&ROLE_IDS=${roles}`]) {
          const response = await request.get(
            `mapserv_proxy?ogcserver=MapServer&service=WFS&version=1.1.0&request=GetFeature&typename=${RESTRICTED}${forged}`
          );
          const gml = await response.text();
          expect(gml).toContain('FeatureCollection');
          expect(featureNames(gml)).toEqual([]);
        }
      });
    });

    for (const [username, visible] of [
      ['est', ['Est']],
      ['ouest', ['Ouest']],
      ['multi', ['Ouest', 'Est']]
    ] as const) {
      test(`#9 User ${username} only sees the features of their areas: ${visible.join(', ')}`, async ({ page }) => {
        await test.step('Log in and activate the restricted layer', async () => {
          await loginWithForm(page, { username, password: username });
          await chooseTheme(page, RESTRICTED_THEME);
          await expandGroup(page, RESTRICTED_GROUP);
          await activateLayer(page, RESTRICTED);
          await centerMap(page, POINTS.Est, 25);
          await waitForMapRendered(page);
        });

        for (const [name, coordinate] of Object.entries(POINTS)) {
          const expected = (visible as readonly string[]).includes(name);
          await test.step(`${name}: ${expected ? 'drawn and queryable' : 'neither drawn nor queryable'}`, async () => {
            await expect.poll(() => isDrawnAt(page, coordinate), 'drawn on the map').toBe(expected);
            const names = expected ? [name] : [];
            expect(await queryNamesAt(page, coordinate), 'WFS response').toEqual(names);
            await expect.poll(async () => (await selectedFeatures(page)).map((f) => f.properties.name)).toEqual(names);
          });
        }
      });
    }
  });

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
