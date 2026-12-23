import { test, expect } from './support/fixtures';
import { baseURL } from '../playwright.config';
import { centerMap, DEMO, findTreeItems, getView, patchConfig, patchThemes, waitForMapRendered, waitForApp } from './support/helpers';
import {
  activateLayer,
  basicAuthInBrowser,
  chooseTheme,
  createCustomTheme,
  openThemeSelector,
  annotateSimulation,
  answerConfirm,
  clickTreeButton,
  deactivateLayer,
  expandGroup,
  layerState,
  reloadApp,
  setMetadata,
  treeButton,
  treeElement,
  treeNames,
  wmsLayersOnMap
} from './support/layertree';
import { queryAt, selectedFeatures } from './support/query';

/** Demo layers are drawn with details */
const DETAIL_RESOLUTION = 1;
/** Set on DEMO.layer; the start resolution is ~11 */
const MAX_RESOLUTION = 2;

/** Activating a layer can already expand its legend */
async function showLegend(page: import('@playwright/test').Page, name: string) {
  if (!(await layerState<boolean>(page, name, 'isLegendExpanded'))) {
    await clickTreeButton(page, name, 'Toggle legend');
  }
  await expect.poll(() => layerState(page, name, 'isLegendExpanded')).toBe(true);
}

const legendInput = (page: import('@playwright/test').Page, name: string) =>
  treeElement(page, name).locator(':scope > #container > div.legend img.legend-img').first();

test.describe('Layertree', () => {
  test('#90 Tree panel resize', async ({ page }) => {
    const panel = page.locator('girafe-lr-panel[dock="left"]').first();
    const gutter = panel.locator('#gutter');
    const initialWidth = (await panel.boundingBox())!.width;

    await test.step('Move the layertree handle to the right: the layertree is resized', async () => {
      const box = (await gutter.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + 150, box.y + box.height / 2, { steps: 5 });
      await page.mouse.up();
      await expect.poll(async () => (await panel.boundingBox())!.width).toBeGreaterThan(initialWidth + 100);
    });

    const resizedWidth = (await panel.boundingBox())!.width;

    await test.step('Collapse the panel (double click on the handle): it is hidden completely', async () => {
      test.info().annotations.push({ type: 'adapted', description: 'GeoGirafe collapses the panel with a double click on the handle' });
      await gutter.dblclick();
      await expect.poll(async () => (await panel.boundingBox())!.width).toBeLessThanOrEqual((await gutter.boundingBox())!.width + 1);
    });

    await test.step('Extend the panel again: it takes back its full width', async () => {
      await gutter.dblclick();
      await expect.poll(async () => Math.round((await panel.boundingBox())!.width)).toBe(Math.round(resizedWidth));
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

  test('#93 WMS (not mixed): select / deselect a layer', async ({ page, context }) => {
    await patchThemes(context, (themes) =>
      setMetadata(themes, DEMO.layer, { iconUrl: `${baseURL}static-frontend/favicon.ico` }, findTreeItems)
    );
    annotateSimulation(`iconUrl metadata added on ${DEMO.layer}`);
    await reloadApp(page);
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

  test('#94 Zoom to visible level button', async ({ page, context }) => {
    await patchThemes(context, (themes) => {
      for (const item of findTreeItems(themes, DEMO.layer)) {
        item.maxResolutionHint = MAX_RESOLUTION;
      }
    });
    annotateSimulation(`maxResolutionHint ${MAX_RESOLUTION} on ${DEMO.layer}`);
    await reloadApp(page);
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
      await patchThemes(context, (themes) => {
        setMetadata(themes, DEMO.layer, { legend: true }, findTreeItems);
        for (const item of findTreeItems(themes, DEMO.layer)) {
          item.maxResolutionHint = MAX_RESOLUTION;
        }
      });
      annotateSimulation(`legend metadata and maxResolutionHint ${MAX_RESOLUTION} on ${DEMO.layer}`);
    });
    test.beforeEach(async ({ page }) => {
      await reloadApp(page);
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

  test('#100 Legend displayed per default and layers activated per default', async ({ page, context }) => {
    await patchThemes(context, (themes) =>
      setMetadata(themes, DEMO.layer, { legend: true, isLegendExpanded: true, isChecked: true }, findTreeItems)
    );
    annotateSimulation(`legend, isLegendExpanded and isChecked metadata on ${DEMO.layer}`);
    await reloadApp(page);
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

  test('#107 Theme selection in additive mode with info to user', async ({ page, context }) => {
    await patchConfig(context, (config) => (config.themes.selectionMode = 'add'));
    annotateSimulation('themes.selectionMode = "add"');
    await reloadApp(page);

    await test.step('Select another theme: it is added and the previous one stays', async () => {
      await chooseTheme(page, 'demo_bis');
      await expect(treeElement(page, 'demo_bis')).toBeVisible();
      await expect(treeElement(page, DEMO.theme)).toBeVisible();
    });

    await test.step('Reselect a theme already present: a message is shown, then hidden after a moment', async () => {
      await chooseTheme(page, DEMO.theme);
      const message = page.locator('girafe-infobox .content > div', { hasText: 'is already present in the treeview' });
      await expect(message).toBeVisible();
      await expect(message).toBeHidden({ timeout: 10_000 });
      expect((await treeNames(page)).filter((n) => n === DEMO.theme)).toHaveLength(1);
    });
  });

  test('#108 Clear all layers', async ({ page, context }) => {
    await patchConfig(context, (config) => (config.themes.selectionMode = 'add'));
    annotateSimulation('themes.selectionMode = "add", to have several themes in the layertree');
    await reloadApp(page);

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

  test('#109 Pre-defined opacity on a group is dispatched to the children', async ({ page, context }) => {
    await patchThemes(context, (themes) => setMetadata(themes, DEMO.group, { opacity: 0.5 }, findTreeItems));
    annotateSimulation(`opacity metadata 0.5 on ${DEMO.group}`);
    await reloadApp(page);
    await treeElement(page, DEMO.group).locator(':scope > #container > header button[tip="Activate / Deactivate"]').first().click();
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

  test('#110 / #250 Metadata window of a layer', async ({ page, context }) => {
    const title = 'Layer metadata';
    await patchThemes(context, (themes) => setMetadata(themes, DEMO.layer, { metadataUrl: 'https://example.com/' }, findTreeItems));
    await patchConfig(context, (config) => (config.infoWindow = { ...(config.infoWindow ?? {}), defaultMetadataTitle: title }));
    annotateSimulation(`metadataUrl metadata on ${DEMO.layer}, infoWindow.defaultMetadataTitle in the configuration`);
    await reloadApp(page);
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

  test('#115 Toggle all legends and expand / collapse all', async ({ page, context }) => {
    await patchThemes(context, (themes) => setMetadata(themes, DEMO.layer, { legend: true }, findTreeItems));
    annotateSimulation(`legend metadata on ${DEMO.layer}`);
    await reloadApp(page);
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
      await selector.locator('.theme-card').filter({ has: page.locator('span.theme-name[i18n="demo_bis"]') }).locator('img.theme-favorite').click();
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
      const card = (name: string) =>
        page.locator('girafe-theme-select .theme-card').filter({ has: page.locator(`span.theme-name[i18n="${name}"]`) });
      await expect(card('demo_bis')).toHaveClass(/selected/);
      await expect(card(DEMO.theme)).not.toHaveClass(/selected/);
    });
  });

  test('#236 Active theme highlighting in "add" mode', async ({ page, context }) => {
    await patchConfig(context, (config) => (config.themes.selectionMode = 'add'));
    annotateSimulation('themes.selectionMode = "add"');
    await reloadApp(page);

    const card = page
      .locator('girafe-theme-select .theme-card')
      .filter({ has: page.locator('span.theme-name[i18n="demo_bis"]') });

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
      await queryAt(page, DEMO.seedPoint);
      expect((await selectedFeatures(page)).map((f) => f.properties.parent_name)).toContain(DEMO.parentName);
    });
  });
});

test.describe('Layertree (logged in)', () => {
  // Same non-mixed group as DEMO.layer
  const LINE = DEMO.layers[1];
  test.use({ loggedIn: true });
  test.beforeEach(async ({ context, page }) => {
    await basicAuthInBrowser(context, baseURL);
    await reloadApp(page);
  });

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
