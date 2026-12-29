import { BrowserContext, Page } from '@playwright/test';
import { test, expect, openApp } from './support/fixtures';
import { baseURL } from '../playwright.config';
import {
  activeBasemapNames,
  centerMap,
  DEMO,
  expectImagesToDiffer,
  getView,
  mapScreenshot,
  patchConfig,
  patchTreeItem,
  waitForApp,
  waitForMapRendered
} from './support/helpers';
import {
  activateLayer,
  answerConfirm,
  chooseTheme,
  clickTreeButton,
  createCustomTheme,
  deactivateLayer,
  displayedThemes,
  expandGroup,
  layerState,
  layerStates,
  openThemeSelector,
  themeCard,
  treeButton,
  treeElement,
  treeNames,
  wmsLayersOnMap
} from './support/layertree';
import { queryAt, selectedFeatures } from './support/query';
import { setSelectPreference } from './support/ui';

/** Demo layers are drawn with details */
const DETAIL_RESOLUTION = 1;
/** Set on DEMO.layer; the start resolution is ~11 */
const MAX_RESOLUTION = 2;

/** Activating a layer can already expand its legend */
async function showLegend(page: Page, name: string) {
  if (!(await layerState<boolean>(page, name, 'isLegendExpanded'))) {
    await clickTreeButton(page, name, 'Toggle legend');
  }
  await expect.poll(() => layerState(page, name, 'isLegendExpanded')).toBe(true);
}

const legendInput = (page: Page, name: string) =>
  treeElement(page, name).locator(':scope > #container > div.legend img.legend-img').first();

/** With several themes in the layertree */
async function openAppInAddMode(context: BrowserContext) {
  await patchConfig(context, { themes: { selectionMode: 'add' } });
  return openApp(context);
}

test.describe('Layertree', () => {
  test('#91 Exclusive group: only one active layer at a time', async ({ page }) => {
    const { theme, group, layers } = DEMO.exclusive;
    const [points, lines] = layers;
    const activeLayers = async () => {
      const states = await layerStates(page);
      return layers.filter((layer) => states[`${theme}/${group}/${layer}`] === 'on');
    };
    const layersOnMap = async () => (await wmsLayersOnMap(page)).map((l) => l.layers);
    await chooseTheme(page, theme);
    await expandGroup(page, group);

    await test.step('Activate a layer: it appears on the map', async () => {
      await activateLayer(page, points);
      await expect.poll(activeLayers).toEqual([points]);
      await expect.poll(layersOnMap).toEqual([points]);
    });

    await test.step('Activate another layer: the first one is deactivated', async () => {
      await activateLayer(page, lines);
      await expect.poll(activeLayers).toEqual([lines]);
      await expect.poll(layersOnMap).toEqual([lines]);
    });

    await test.step('Deactivate the group, then activate it: only one layer is active', async () => {
      await treeButton(page, group, 'Activate / Deactivate').click();
      await expect.poll(activeLayers).toEqual([]);
      await treeButton(page, group, 'Activate / Deactivate').click();
      await expect.poll(activeLayers).toHaveLength(1);
    });
  });

  test('#92 Layer with errors shows an error icon', async ({ page, context }) => {
    await test.step('The WMS server returns an error for the layer images', async () => {
      await context.route(/mapserv_proxy.*REQUEST=GetMap/i, (route) => route.fulfill({ status: 500, body: 'error' }));
      await expandGroup(page, DEMO.group);
      await activateLayer(page, DEMO.layer);
    });

    await test.step('The layer shows an error icon with the error in the tooltip', async () => {
      const errorIcon = treeElement(page, DEMO.layer).locator(':scope > #container > header div[tip] img[alt="Error on layer"]');
      await expect(errorIcon).toBeVisible();
      await expect(errorIcon.locator('xpath=..')).toHaveAttribute('tip', /Image cannot be loaded|Error on layer/);
    });
  });

  test('#93 WMS (not mixed): select / deselect a layer', async ({ context }) => {
    await patchTreeItem(context, DEMO.layer, { metadata: { iconUrl: `${baseURL}static-frontend/favicon.ico` } });
    const page = await openApp(context);
    await expandGroup(page, DEMO.group);

    await test.step('Select the layer: it appears on the map', async () => {
      await activateLayer(page, DEMO.layer);
      await expect.poll(async () => (await wmsLayersOnMap(page)).some((l) => l.layers.includes(DEMO.layer))).toBe(true);
    });

    await test.step('There is a layer icon when the layer is active', async () => {
      await expect(treeElement(page, DEMO.layer).locator(':scope > #container > header img.legend-icon')).toBeVisible();
    });

    await test.step('Deselect the layer: it disappears and its name is grayed out', async () => {
      await deactivateLayer(page, DEMO.layer);
      await expect.poll(async () => (await wmsLayersOnMap(page)).some((l) => l.layers.includes(DEMO.layer))).toBe(false);
      await expect(treeElement(page, DEMO.layer).locator(':scope > #container > header .label-container > button:not([tip])')).toHaveClass(/gg-opacity/);
    });
  });

  test('#94 Zoom to visible level button', async ({ context }) => {
    await patchTreeItem(context, DEMO.layer, { maxResolutionHint: MAX_RESOLUTION });
    const page = await openApp(context);
    await expandGroup(page, DEMO.group);
    await activateLayer(page, DEMO.layer);
    const zoomButton = treeButton(page, DEMO.layer, 'Zoom to visible resolution');

    await test.step('The layer is out of scale: the zoom to visible level button is shown', async () => {
      await expect(zoomButton).toBeVisible();
    });

    await test.step('Click the button: the map zooms, the layer is visible and the button disappears', async () => {
      await zoomButton.click();
      await expect.poll(async () => (await getView(page)).resolution).toBeLessThanOrEqual(MAX_RESOLUTION);
      await expect(zoomButton).toBeHidden();
    });
  });

  test.describe('with legends', () => {
    test.beforeEach(async ({ context }) => {
      await patchTreeItem(context, DEMO.layer, { metadata: { legend: true }, maxResolutionHint: MAX_RESOLUTION });
    });

    test('#95 Button to hide / show all the legends', async ({ page }) => {
      await expandGroup(page, DEMO.group);
      await activateLayer(page, DEMO.layer);
      await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);

      const toggleAll = page.locator('girafe-tree-view button[tip="Toggle all legends"]');
      const initial = await layerState<boolean>(page, DEMO.layer, 'isLegendExpanded');

      await test.step('Toggle all the legends', async () => {
        await toggleAll.click();
        await expect.poll(() => layerState(page, DEMO.layer, 'isLegendExpanded')).toBe(!initial);
      });

      await test.step('Toggle all the legends again: the legends are shown / hidden', async () => {
        await toggleAll.click();
        await expect.poll(() => layerState(page, DEMO.layer, 'isLegendExpanded')).toBe(initial);
        if (initial) {
          await expect(legendInput(page, DEMO.layer)).toBeVisible();
        } else {
          await expect(legendInput(page, DEMO.layer)).toBeHidden();
        }
      });
    });

    test('#105 Legend collapses when the layer is unchecked', async ({ page }) => {
      await expandGroup(page, DEMO.group);
      await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);

      await test.step('Activate a layer and open its legend', async () => {
        await activateLayer(page, DEMO.layer);
        await showLegend(page, DEMO.layer);
        await expect(legendInput(page, DEMO.layer)).toBeVisible();
      });

      await test.step('Uncheck the layer: it is deactivated and the legend is collapsed', async () => {
        await deactivateLayer(page, DEMO.layer);
        await expect(legendInput(page, DEMO.layer)).toBeHidden();
        expect(await layerState(page, DEMO.layer, 'isLegendExpanded')).toBe(false);
      });
    });

    test('#211 Legend out of resolution', async ({ page }) => {
      await expandGroup(page, DEMO.group);
      await activateLayer(page, DEMO.layer);
      await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);

      await test.step('Display the legend of a layer with a max resolution', async () => {
        await showLegend(page, DEMO.layer);
        await expect(legendInput(page, DEMO.layer)).toBeVisible();
      });

      await test.step('Zoom out of the resolution range: the legend is hidden, no broken image', async () => {
        await centerMap(page, DEMO.seedPoint, MAX_RESOLUTION * 4);
        await expect(legendInput(page, DEMO.layer)).toHaveCount(0);
      });

      await test.step('Zoom back: the legend is displayed', async () => {
        await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);
        await expect(legendInput(page, DEMO.layer)).toBeVisible();
      });
    });

    test('#234 QGIS legend does not repeat the layer title', async ({ page }) => {
      await expandGroup(page, DEMO.group);
      await activateLayer(page, DEMO.layer);
      await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);

      await test.step('Display the legend of a QGIS Server layer', async () => {
        await showLegend(page, DEMO.layer);
        await expect(legendInput(page, DEMO.layer)).toBeVisible();
      });

      await test.step('The legend image is requested without the layer title and is loaded', async () => {
        const legend = legendInput(page, DEMO.layer);
        await expect(legend).toHaveAttribute('src', /LAYERTITLE=False/i);
        await expect.poll(() => legend.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
      });
    });

    test('#237 Layer name style according to visibility', async ({ page }) => {
      await expandGroup(page, DEMO.group);
      await activateLayer(page, DEMO.layer);
      const label = treeElement(page, DEMO.layer).locator(':scope > #container > header .label-container');
      const fontStyle = () => label.locator('span.gg-tree-label').evaluate((e) => getComputedStyle(e).fontStyle);

      await test.step('Out of its resolution range, the layer name is in italic', async () => {
        await centerMap(page, DEMO.seedPoint, MAX_RESOLUTION * 4);
        await expect(label).toHaveClass(/label-out-resolution/);
        await expect.poll(fontStyle).toBe('italic');
      });

      await test.step('In its resolution range, the layer name is normal', async () => {
        await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);
        await expect(label).not.toHaveClass(/label-out-resolution/);
        await expect.poll(fontStyle).toBe('normal');
      });
    });
  });

  test('#96 / #117 The layertree can be filtered', async ({ page }) => {
    const filter = page.locator('girafe-tree-view #treeview-search-field');

    await expandGroup(page, DEMO.group);

    await test.step('Filter the layers present in the layertree', async () => {
      await filter.fill('edit');
      await expect(treeElement(page, DEMO.layer)).toBeVisible();
      expect(await layerState(page, DEMO.layer, 'isVisible')).toBe(true);
    });

    await test.step('With a filter without match, no layer is shown', async () => {
      await filter.fill('no-layer-has-this-name');
      await expect(treeElement(page, DEMO.layer)).toBeHidden();
      expect(await layerState(page, DEMO.layer, 'isVisible')).toBe(false);
    });

    await test.step('Reset the filter: the layers are shown again', async () => {
      await page.locator('girafe-tree-view button:has(img[tip="Reset filter"])').click();
      await expect(filter).toHaveValue('');
      await expect(treeElement(page, DEMO.layer)).toBeVisible();
    });
  });

  test('#98 Any layer has the option to change its opacity', async ({ page }) => {
    await expandGroup(page, DEMO.group);
    await activateLayer(page, DEMO.layer);

    await test.step('Open the opacity control of the layer', async () => {
      await clickTreeButton(page, DEMO.layer, 'Control opacity');
      await expect(treeElement(page, DEMO.layer).locator('[data-tippy-root] input.gg-range')).toBeVisible();
    });

    await test.step('Change the opacity: the layer on the map gets the new opacity', async () => {
      await treeElement(page, DEMO.layer).locator('[data-tippy-root] input.gg-range').fill('10');
      expect(await layerState(page, DEMO.layer, 'opacity')).toBe(0.5);
      await expect
        .poll(async () => (await wmsLayersOnMap(page)).find((l) => l.layers.includes(DEMO.layer))?.opacity)
        .toBe(0.5);
    });
  });

  test('#100 Legend displayed per default and layers activated per default', async ({ context }) => {
    await patchTreeItem(context, DEMO.layer, { metadata: { legend: true, isLegendExpanded: true, isChecked: true } });
    const page = await openApp(context);
    await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);

    await test.step('Open another theme: the layer is activated per default', async () => {
      await chooseTheme(page, 'demo_bis');
      await expect.poll(() => layerState(page, DEMO.layer, 'active')).toBe(true);
    });

    await test.step('The legend of the layer is displayed per default', async () => {
      await expandGroup(page, DEMO.group);
      await expect(legendInput(page, DEMO.layer)).toBeVisible();
    });
  });

  test('#101 / #112 Swipe on a layer', async ({ page }) => {
    await expandGroup(page, DEMO.group);
    await activateLayer(page, DEMO.layer);
    const swiper = page.locator('girafe-map-2d #swiper');

    await test.step('Click the swipe right arrow of the layer: the map swiper appears', async () => {
      await clickTreeButton(page, DEMO.layer, 'Swipe layer to the right');
      await expect(swiper).toHaveCSS('display', 'block');
      await expect(page.locator('girafe-map-2d #close-swiper')).toBeVisible();
      expect(await layerState(page, DEMO.layer, 'swiped')).toBe('right');
      await expect(treeButton(page, DEMO.layer, 'Swipe layer to the right')).toHaveClass(/active/);
    });

    await test.step('The swipe bar can be moved', async () => {
      const before = await page.locator('girafe-map-2d #close-swiper').boundingBox();
      await swiper.evaluate((input: HTMLInputElement) => {
        input.value = '200';
        input.dispatchEvent(new Event('input'));
      });
      await expect(swiper).toHaveValue('200');
      await expect.poll(async () => (await page.locator('girafe-map-2d #close-swiper').boundingBox())!.x).not.toBe(before!.x);
    });

    await test.step('Switch the swipe off from the layer: the swiper disappears', async () => {
      await clickTreeButton(page, DEMO.layer, 'Swipe layer to the right');
      expect(await layerState(page, DEMO.layer, 'swiped')).toBe('no');
      await expect(swiper).toHaveCSS('display', 'none');
    });
  });

  test('#113 Close the swiper tool', async ({ page }) => {
    await expandGroup(page, DEMO.group);
    await activateLayer(page, DEMO.layer);
    const swiper = page.locator('girafe-map-2d #swiper');

    await test.step('Click on the close button: the swiper and the layer swipe state are removed', async () => {
      await clickTreeButton(page, DEMO.layer, 'Swipe layer to the left');
      await expect(swiper).toHaveCSS('display', 'block');
      await page.locator('girafe-map-2d #close-swiper').click();
      await expect(swiper).toHaveCSS('display', 'none');
      await expect(page.locator('girafe-map-2d #close-swiper')).toBeHidden();
      await expect(treeButton(page, DEMO.layer, 'Swipe layer to the left')).not.toHaveClass(/active/);
      expect(await layerState(page, DEMO.layer, 'swiped')).toBe('no');
    });

    await test.step('Reopen the tool and disable the layer: the layertree swipe icon is not visible', async () => {
      await clickTreeButton(page, DEMO.layer, 'Swipe layer to the left');
      await expect(swiper).toHaveCSS('display', 'block');
      await deactivateLayer(page, DEMO.layer);
      await expect(treeButton(page, DEMO.layer, 'Swipe layer to the left')).toBeHidden();
    });
  });

  test('#106 Layertree is translated', async ({ page }) => {
    const { theme, group, layers } = DEMO.exclusive;
    // Same texts as in setup/locale
    const translations = {
      en: ['Exclusive demo', 'One layer at a time', 'Demo points', 'Demo lines', 'Demo polygons'],
      fr: ['Démo exclusive', 'Une couche à la fois', 'Points de démo', 'Lignes de démo', 'Polygones de démo'],
      de: ['Exklusive Demo', 'Eine Ebene auf einmal', 'Demopunkte', 'Demolinien', 'Demopolygone']
    };
    await chooseTheme(page, theme);
    await expandGroup(page, group);

    for (const [language, labels] of Object.entries(translations)) {
      await test.step(`Language "${language}": the names are translated in the layertree and in the theme selector`, async () => {
        await setSelectPreference(page, 'language', language);
        for (const [i, name] of [theme, group, ...layers].entries()) {
          await expect(treeElement(page, name).locator(':scope > #container > header span.gg-tree-label')).toHaveText(labels[i]);
        }
        await openThemeSelector(page);
        await expect(themeCard(page, theme).locator('span.theme-name')).toHaveText(labels[0]);
      });
    }
  });

  test('#107 Theme selection in additive mode with info to user', async ({ context }) => {
    const page = await openAppInAddMode(context);

    await test.step('Select another theme: it is added and the previous one stays', async () => {
      await chooseTheme(page, 'demo_bis');
      await expect(treeElement(page, 'demo_bis')).toBeVisible();
      await expect(treeElement(page, DEMO.theme)).toBeVisible();
    });

    await test.step('Reselect a theme already present: it is highlighted, then no longer after a moment', async () => {
      const header = treeElement(page, DEMO.theme).locator(':scope > #container > header');
      await expect(header).not.toHaveClass(/highlight/);
      await chooseTheme(page, DEMO.theme);
      await expect(header).toHaveClass(/highlight/);
      await expect(header).toHaveCSS('animation-name', 'headerFade');
      await expect(header).not.toHaveClass(/highlight/);
      expect((await displayedThemes(page)).filter((name) => name === DEMO.theme)).toHaveLength(1);
    });
  });

  test('#108 Clear all layers', async ({ context }) => {
    const page = await openAppInAddMode(context);

    await test.step('Get a few themes in the layer tree', async () => {
      await chooseTheme(page, 'demo_bis');
      await expect(treeElement(page, 'demo_bis')).toBeVisible();
    });

    await test.step('Click on the clear all button: a message helps the user', async () => {
      await page.locator('girafe-tree-view button[tip="Remove all layers"]').click();
      const confirmVisible = await page.locator('girafe-modals .confirm-buttons button[i18n="Yes"]').isVisible();
      if (confirmVisible) {
        await answerConfirm(page, 'Yes');
      }
      await expect(page.locator('girafe-tree-view .no-data')).toBeVisible();
      expect(await treeNames(page)).toEqual([]);
    });
  });

  test('#109 Pre-defined opacity on a group is dispatched to the children', async ({ context }) => {
    await patchTreeItem(context, DEMO.group, { metadata: { opacity: 0.5 } });
    const page = await openApp(context);
    await treeButton(page, DEMO.group, 'Activate / Deactivate').click();
    await expect.poll(() => layerState(page, DEMO.group, 'activeState')).toBe('on');

    await test.step('The opacity slider of the group is different than 1', async () => {
      await clickTreeButton(page, DEMO.group, 'Control opacity');
      const slider = treeElement(page, DEMO.group).locator(':scope [data-tippy-root] input.gg-range').first();
      await expect(slider).toBeVisible();
      await expect(slider).not.toHaveValue('20');
    });

    await test.step('Move the slider to the right: the opacity is 1 and the layers fully opaque', async () => {
      await treeElement(page, DEMO.group).locator(':scope [data-tippy-root] input.gg-range').first().fill('20');
      await expect.poll(async () => (await wmsLayersOnMap(page)).every((l) => l.opacity === 1)).toBe(true);
    });
  });

  test('#110 / #250 Metadata window of a layer', async ({ context }) => {
    const title = 'Layer metadata';
    await patchTreeItem(context, DEMO.layer, { metadata: { metadataUrl: 'https://example.com/' } });
    await patchConfig(context, { infoWindow: { defaultMetadataTitle: title } });
    const page = await openApp(context);
    await expandGroup(page, DEMO.group);

    await test.step('Click on the info button of the layer: a window opens on the metadata URL', async () => {
      await clickTreeButton(page, DEMO.layer, 'Show metadata');
      await expect(page.locator('girafe-info-window #draggable')).toBeVisible();
      await expect(page.locator('girafe-info-window iframe')).toHaveAttribute('src', 'https://example.com/');
    });

    await test.step('#250 The window title is the configured one', async () => {
      await expect(page.locator('girafe-info-window #header .title')).toHaveText(title);
    });
  });

  test('#111 Default background of a theme', async ({ page }) => {
    await expect.poll(() => activeBasemapNames(page)).toEqual(['OpenStreetMap']);
    const before = await mapScreenshot(page);

    await test.step('Choose a theme with a default background: the background changes', async () => {
      await chooseTheme(page, DEMO.exclusive.theme);
      await expect.poll(() => activeBasemapNames(page)).toEqual([DEMO.exclusive.basemap]);
      expectImagesToDiffer(before, await mapScreenshot(page), 'The map background has changed');
    });

    await test.step('Choose a theme without default background: the background is kept', async () => {
      await chooseTheme(page, DEMO.theme);
      await expect(treeElement(page, DEMO.theme)).toBeVisible();
      expect(await activeBasemapNames(page)).toEqual([DEMO.exclusive.basemap]);
    });
  });

  test('#115 Toggle all legends and expand / collapse all', async ({ context }) => {
    await patchTreeItem(context, DEMO.layer, { metadata: { legend: true } });
    const page = await openApp(context);
    await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);

    await test.step('The button to expand all the layers is working', async () => {
      await page.locator('girafe-tree-view button[tip="Expand / Collapse all"]').click();
      await expect(treeElement(page, DEMO.layer)).toBeVisible();
      await page.locator('girafe-tree-view button[tip="Expand / Collapse all"]').click();
      await expect(treeElement(page, DEMO.layer)).toBeHidden();
    });

    await test.step('The button to toggle all legends is working', async () => {
      await page.locator('girafe-tree-view button[tip="Expand / Collapse all"]').click();
      await activateLayer(page, DEMO.layer);
      const initial = await layerState<boolean>(page, DEMO.layer, 'isLegendExpanded');
      await page.locator('girafe-tree-view button[tip="Toggle all legends"]').click();
      await expect.poll(() => layerState(page, DEMO.layer, 'isLegendExpanded')).toBe(!initial);
      await page.locator('girafe-tree-view button[tip="Toggle all legends"]').click();
      await expect.poll(() => layerState(page, DEMO.layer, 'isLegendExpanded')).toBe(initial);
    });
  });

  test('#116 Custom theme saved in the local storage', async ({ page }) => {
    const name = `custom-${Date.now()}`;

    await test.step('Create a custom theme', async () => {
      await createCustomTheme(page, name);
    });

    await test.step('Close and reopen the application: the custom theme is loaded from the local storage', async () => {
      await page.reload();
      await waitForApp(page);
      await openThemeSelector(page);
      await page.locator('girafe-theme-select #choose-themes-type-custom').click();
      await expect(page.locator('girafe-theme-select .theme-card span.theme-name', { hasText: name })).toBeVisible();
    });
  });

  test('#193 Custom theme with several themes in "replace" mode', async ({ page }) => {
    const name = `custom-multi-${Date.now()}`;

    await test.step('Add a second theme through the search', async () => {
      await page.locator('girafe-search #search').fill('demo_bis');
      const result = page.locator('girafe-search .result.entry', { hasText: 'Theme demo_bis' });
      await result.locator('button').first().click();
      await expect(treeElement(page, 'demo_bis')).toBeVisible();
      await expect(treeElement(page, DEMO.theme)).toBeVisible();
    });

    await test.step('Save them as a custom theme', async () => {
      await createCustomTheme(page, name);
    });

    await test.step('Load another theme, then the custom theme: all its themes are restored', async () => {
      await chooseTheme(page, 'demo_bis');
      await expect(treeElement(page, DEMO.theme)).toHaveCount(0);
      await chooseTheme(page, name, 'custom');
      await expect(treeElement(page, 'demo_bis')).toBeVisible();
      await expect(treeElement(page, DEMO.theme)).toBeVisible();
    });
  });

  test('#235 Themes selector tabs', async ({ page }) => {
    const selector = page.locator('girafe-theme-select');

    await test.step('Open the themes selector: tabs All, Favorites and Custom, themes shown as cards', async () => {
      await selector.locator('> button[tip="Theme selection"]').click();
      await expect(selector.locator('#choose-themes-type-all')).toBeVisible();
      await expect(selector.locator('#choose-themes-type-favorites')).toBeVisible();
      await expect(selector.locator('#choose-themes-type-custom')).toBeVisible();
      await expect(selector.locator('.theme-card span.theme-name')).toContainText([DEMO.theme, 'demo_bis']);
    });

    await test.step('Add a theme to favorites: it is listed in the Favorites tab', async () => {
      await themeCard(page, 'demo_bis').locator('img.theme-favorite').click();
      await selector.locator('#choose-themes-type-favorites').click();
      await expect(selector.locator('.theme-card span.theme-name')).toHaveText(['demo_bis']);
    });

    await test.step('Create a custom theme: it is listed in the Custom tab', async () => {
      const name = `custom-tab-${Date.now()}`;
      await createCustomTheme(page, name);
      await openThemeSelector(page);
      await selector.locator('#choose-themes-type-custom').click();
      await expect(selector.locator('.theme-card span.theme-name', { hasText: name })).toBeVisible();
    });
  });

  test('#236 Active theme highlighting in "replace" mode', async ({ page }) => {
    await test.step('In "replace" mode, select a theme: it is highlighted in the theme selector', async () => {
      await chooseTheme(page, 'demo_bis');
      await openThemeSelector(page);
      await expect(themeCard(page, 'demo_bis')).toHaveClass(/selected/);
      await expect(themeCard(page, DEMO.theme)).not.toHaveClass(/selected/);
    });
  });

  test('#236 Active theme highlighting in "add" mode', async ({ context }) => {
    const page = await openAppInAddMode(context);
    const card = themeCard(page, 'demo_bis');

    await test.step('In "add" mode, a theme missing from the layertree is not highlighted', async () => {
      await openThemeSelector(page);
      await expect(card).not.toHaveClass(/selected/);
    });
    await test.step('Select it: it is added to the layertree and highlighted', async () => {
      await chooseTheme(page, 'demo_bis');
      await expect(treeElement(page, 'demo_bis')).toBeVisible();
      await openThemeSelector(page);
      await expect(card).toHaveClass(/selected/);
    });
  });

  test('Layer from a second QGIS project', async ({ page }) => {
    const { theme, group, layer, ogcServer } = DEMO.secondProject;
    await chooseTheme(page, theme);
    await expandGroup(page, group);

    await test.step('Activate the layer: its image comes from its own OGC server', async () => {
      const getMap = page.waitForResponse(
        (response) =>
          /REQUEST=GetMap/i.test(response.url()) &&
          new URL(response.url()).searchParams.get('ogcserver') === ogcServer &&
          (new URL(response.url()).searchParams.get('LAYERS') ?? '').includes(layer)
      );
      await activateLayer(page, layer);
      const response = await getMap;
      expect(response.status()).toBe(200);
      expect(response.headers()['content-type']).toContain('image/png');
    });

    await test.step('Query the layer: the feature of the second project is returned', async () => {
      await queryAt(page, DEMO.seedPoint, 1);
      expect((await selectedFeatures(page)).map((f) => f.properties.parent_name)).toContain(DEMO.parentName);
    });
  });
});

test.describe('Layertree (logged in)', () => {
  // Same non-mixed group as DEMO.layer
  const LINE = DEMO.layers[1];
  test.use({ loggedIn: true });

  test('#97 Restricted layers have a locker icon', async ({ page }) => {
    await expandGroup(page, DEMO.mixedGroup);
    await expect(
      treeElement(page, DEMO.privateLayer).locator(':scope > #container > header img[alt="Protected layer"]')
    ).toBeVisible();
    await expect(
      treeElement(page, DEMO.mapserverLayer).locator(':scope > #container > header img[alt="Protected layer"]')
    ).toBeHidden();
  });

  test('#102 WMS mixed: one request for the layers of a group', async ({ page }) => {
    await expandGroup(page, DEMO.group);
    await activateLayer(page, DEMO.layer);
    await activateLayer(page, LINE);

    // Let the requests of the activations end
    await waitForMapRendered(page);

    await test.step('Zoom in: only one WMS request is sent for the activated layers', async () => {
      const getMaps: string[] = [];
      page.on('request', (request) => {
        if (/mapserv_proxy.*REQUEST=GetMap/i.test(request.url())) {
          getMaps.push(decodeURIComponent(new URL(request.url()).searchParams.get('LAYERS') ?? ''));
        }
      });
      await centerMap(page, DEMO.seedPoint, DETAIL_RESOLUTION);
      await expect.poll(() => getMaps.length).toBeGreaterThan(0);
      expect(getMaps).toHaveLength(1);
      expect(getMaps[0]).toContain(DEMO.layer);
      expect(getMaps[0]).toContain(LINE);
    });
  });

  test('#103 Reordering the layers', async ({ page }) => {
    await expandGroup(page, DEMO.group);
    await activateLayer(page, DEMO.layer);
    await activateLayer(page, LINE);
    const lineIsAbove = async () =>
      (await layerState<number>(page, LINE, 'order')) < (await layerState<number>(page, DEMO.layer, 'order'));
    const initiallyAbove = await lineIsAbove();
    const wmsLayers = async () => (await wmsLayersOnMap(page)).map((l) => l.layers).join('|');
    const before = await wmsLayers();

    await test.step('Change the order with the drag button: the drawing follows the layertree order', async () => {
      test.info().annotations.push({ type: 'adapted', description: 'HTML5 drag and drop simulated with dragstart / dragenter / dragend events' });
      const dataTransfer = await page.evaluateHandle(() => new DataTransfer());
      await treeElement(page, LINE).locator(':scope > #container > header').hover();
      await treeButton(page, LINE, 'Move').dispatchEvent('dragstart', { dataTransfer });
      await treeElement(page, DEMO.layer).dispatchEvent('dragenter', { dataTransfer });
      await treeButton(page, LINE, 'Move').dispatchEvent('dragend', { dataTransfer });
      await expect.poll(lineIsAbove).toBe(!initiallyAbove);
      await expect.poll(wmsLayers).not.toBe(before);
    });

    await test.step('Remove the group: its layers disappear from the map', async () => {
      await clickTreeButton(page, DEMO.group, 'Remove group');
      await expect.poll(async () => (await wmsLayersOnMap(page)).length).toBe(0);
    });
  });

  test('#114 Grouped WMS options: opacity of one layer', async ({ page }) => {
    await expandGroup(page, DEMO.group);
    await activateLayer(page, DEMO.layer);
    await activateLayer(page, LINE);

    await test.step('Change the opacity of one layer: the other layer keeps its opacity', async () => {
      await clickTreeButton(page, DEMO.layer, 'Control opacity');
      await treeElement(page, DEMO.layer).locator('[data-tippy-root] input.gg-range').fill('10');
      expect(await layerState(page, DEMO.layer, 'opacity')).toBe(0.5);
      expect(await layerState(page, LINE, 'opacity')).toBe(1);
      await expect
        .poll(async () => (await wmsLayersOnMap(page)).find((l) => l.layers.includes(DEMO.layer))?.opacity)
        .toBe(0.5);
      await expect
        .poll(async () => (await wmsLayersOnMap(page)).find((l) => l.layers === LINE)?.opacity)
        .toBe(1);
    });
  });

  test('#238 Remove empty groups', async ({ page }) => {
    await expandGroup(page, DEMO.mixedGroup);

    await test.step('Remove all the layers of a group one by one: the group is removed', async () => {
      await clickTreeButton(page, DEMO.mapserverLayer, 'Remove layer');
      await expect(treeElement(page, DEMO.mixedGroup)).toBeVisible();
      await clickTreeButton(page, DEMO.privateLayer, 'Remove layer');
      await expect(treeElement(page, DEMO.mixedGroup)).toHaveCount(0);
      await expect(treeElement(page, DEMO.theme)).toBeVisible();
    });

    await test.step('Remove all the layers of the last group: the group and its parent theme are removed', async () => {
      await expandGroup(page, DEMO.group);
      for (const layer of DEMO.layers) {
        await clickTreeButton(page, layer, 'Remove layer');
      }
      await expect(treeElement(page, DEMO.group)).toHaveCount(0);
      await expect(treeElement(page, DEMO.theme)).toHaveCount(0);
    });
  });
});
