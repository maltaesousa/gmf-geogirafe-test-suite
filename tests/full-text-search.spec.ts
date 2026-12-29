import { test, expect, openApp } from './support/fixtures';
import { DEMO, getState, getView, patchConfig, selectBasemap, setLanguage, waitForMapRendered } from './support/helpers';
import { lv95ToWgs84 } from './support/editing';
import { chooseTheme, displayedThemes, layerStates, removeAllLayers, treeNames } from './support/layertree';
import { addLayerSearchResult, search, searchInput, searchResult, searchResultLayer, searchResults } from './support/search';

/** Search entry without geometry; only in the demo theme, not demo_bis */
const SEARCHED_LAYER = DEMO.mapserverLayer;

/** Needed to display results with a marker, as on the production instance */
const OBJECT_PREVIEW = { search: { objectPreview: true } };

test.describe('Full-text search', () => {
  test('#83 Search field result with coordinates', async ({ context }) => {
    await patchConfig(context, OBJECT_PREVIEW);
    const page = await openApp(context);
    const centers: Record<string, number[]> = {};
    for (const term of ['47 7', '7 47', '2600000 1200000', '46.5 6.5']) {
      await test.step(`"${term}" gives one result`, async () => {
        await search(page, term);
        await expect(searchResults(page)).toHaveCount(1);
      });
      await test.step(`Click the result of "${term}": the map is recentered and a marker is displayed`, async () => {
        await searchResults(page).first().click();
        await expect.poll(async () => (await searchResultLayer(page))?.count).toBe(1);
        const view = await getView(page);
        centers[term] = view.center;
        const extent = [2420000, 1030000, 2900000, 1360000];
        expect(view.center[0]).toBeGreaterThan(extent[0]);
        expect(view.center[0]).toBeLessThan(extent[2]);
        expect(view.center[1]).toBeGreaterThan(extent[1]);
        expect(view.center[1]).toBeLessThan(extent[3]);
      });
    }
    await test.step('The map is centered on the searched coordinates', async () => {
      expect(centers['2600000 1200000'][0]).toBeCloseTo(2600000, -1);
      expect(centers['2600000 1200000'][1]).toBeCloseTo(1200000, -1);
      // Lat/lon in any order
      expect(centers['47 7'][0]).toBeCloseTo(centers['7 47'][0], -1);
      expect(centers['47 7'][1]).toBeCloseTo(centers['7 47'][1], -1);
      expect(Math.abs(centers['46.5 6.5'][1] - centers['47 7'][1])).toBeGreaterThan(10000);
    });
  });

  test('#84 Color of search result', async ({ context }) => {
    await patchConfig(context, OBJECT_PREVIEW);
    const page = await openApp(context);
    await test.step('Enter a query in the search field and select a result', async () => {
      await search(page, 'Parent');
      await searchResult(page, DEMO.parentName).click();
      await expect.poll(async () => (await searchResultLayer(page))?.count).toBe(1);
    });

    const colorButton = page.locator('girafe-search #colorPickerBtn');
    await test.step('A colour picker button is next to the search field', async () => {
      await expect(colorButton).toBeVisible();
    });

    await test.step('Pick a new colour: the search result uses it', async () => {
      await colorButton.click();
      const editor = page.locator('girafe-search .picker_editor input').first();
      await expect(editor).toBeVisible();
      await editor.fill('#ff0000');
      await expect.poll(async () => (await searchResultLayer(page))?.strokeColor?.toLowerCase()).toMatch(/^#ff0000/);
    });
  });

  test('#85 Search for an address or real estate, the map zooms to the feature', async ({ page }) => {
    const before = await getView(page);
    await test.step(`Search "${DEMO.seedPointDetails}" and click on the result`, async () => {
      await search(page, DEMO.seedPointDetails);
      await searchResult(page, DEMO.seedPointDetails).click();
    });
    await test.step('The map zooms on the feature', async () => {
      await expect
        .poll(async () => {
          const view = await getView(page);
          return Math.hypot(view.center[0] - DEMO.seedPoint[0], view.center[1] - DEMO.seedPoint[1]);
        })
        .toBeLessThan(10);
      const after = await getView(page);
      expect(after.resolution).toBeLessThan(before.resolution);
    });
  });

  test('#86 Search for a layer, it is added to the top of the layertree', async ({ context }) => {
    const label = await addLayerSearchResult(context, SEARCHED_LAYER);
    const page = await openApp(context);

    await test.step('Load another theme, without the layer', async () => {
      await removeAllLayers(page);
      await chooseTheme(page, 'demo_bis');
      await expect(page.locator('girafe-tree-view-theme span[i18n="demo_bis"]')).toBeVisible();
    });
    await test.step('Search the layer and select it', async () => {
      await search(page, 'Layer');
      await searchResult(page, label).click();
    });
    await test.step('The layer is at the top of the layertree and active', async () => {
      await expect.poll(() => displayedThemes(page)).toEqual([DEMO.theme, 'demo_bis']);
      expect((await layerStates(page))[`${DEMO.theme}/${DEMO.mixedGroup}/${SEARCHED_LAYER}`]).toBe('on');
    });
  });

  test('#87 Navigate through search results with the keyboard', async ({ page }) => {
    await test.step('Search something with several results', async () => {
      await search(page, 'demo');
      await expect(searchResults(page)).toHaveCount(2);
    });
    const selected = page.locator('girafe-search #results .result.selected > button');
    await test.step('Arrow down selects the first result, then the second one', async () => {
      await searchInput(page).press('ArrowDown');
      await expect(selected).toHaveText(await searchResults(page).nth(0).innerText());
      await searchInput(page).press('ArrowDown');
      await expect(selected).toHaveText(await searchResults(page).nth(1).innerText());
    });
    await test.step('Arrow up goes back to the first result', async () => {
      await searchInput(page).press('ArrowUp');
      await expect(selected).toHaveText(await searchResults(page).nth(0).innerText());
    });
    await test.step('Enter selects the result', async () => {
      const label = await selected.innerText();
      await searchInput(page).press('Enter');
      await expect(page.locator('girafe-search #results')).toBeHidden();
      await expect(searchInput(page)).toHaveValue(label.trim());
    });
  });

  test.describe('with object and layer preview', () => {
    test.beforeEach(async ({ context }) => {
      await patchConfig(context, { search: { objectPreview: true, layerPreview: true } });
    });

    test('#88 Preview layer on hover over a search result', async ({ page }) => {
      await test.step('Empty the layer tree', async () => {
        await removeAllLayers(page);
      });
      await test.step('Hover a search result: the object and its layer are previewed', async () => {
        await search(page, 'Parent');
        // Its search entry has the action add_layer demo06_edit_parent
        await searchResult(page, DEMO.parentName).hover();
        await expect.poll(async () => (await searchResultLayer(page))?.count).toBe(1);
        await expect.poll(() => treeNames(page)).toContain(DEMO.parentLayer);
      });
      await test.step('Leave the result: the preview is removed', async () => {
        await page.locator('girafe-map-2d').first().hover();
        await expect.poll(async () => (await searchResultLayer(page))?.count).toBe(0);
        await expect.poll(() => treeNames(page)).not.toContain(DEMO.parentLayer);
      });
    });
  });

  test.describe('with search filter shortcuts and examples', () => {
    test.beforeEach(async ({ context }) => {
      await patchConfig(context, {
        search: { filterShortcuts: { thm: ['themes'] }, filterExamples: { [DEMO.group]: DEMO.parentName } }
      });
    });

    test('#195 Search filter by categories', async ({ page }) => {
      const filterButton = page.locator('girafe-search-filter #search-filter-button');
      const categoryRow = (category: string) =>
        page.locator(`girafe-search-filter #search-filter-menu input[value$="${category}"]`).first();

      await test.step('Click on the filter button of the search bar: the categories are listed', async () => {
        await filterButton.click();
        await expect(page.locator('girafe-search-filter #search-filter-menu .category-row')).toHaveCount(4);
      });
      await test.step('Select a category and search: only results of this category, shown as chip', async () => {
        await categoryRow('groups').check();
        await filterButton.click();
        await expect(page.locator('girafe-search-filter #search-filter-chips .chip')).toHaveCount(1);
        await search(page, 'demo');
        await expect(searchResults(page)).toHaveCount(1);
        await expect(searchResults(page).first()).toHaveText(`Group ${DEMO.group}`);
      });
      await test.step('Remove the chip: all the results are displayed again', async () => {
        await page.locator('girafe-search-filter #search-filter-chips .chip-remove').first().click();
        await expect(page.locator('girafe-search-filter #search-filter-chips .chip')).toHaveCount(0);
        await expect(searchResults(page)).toHaveCount(2);
      });
      await test.step('Type a configured shortcut: a shortcut menu appears, it filters the results', async () => {
        await searchInput(page).fill('');
        await searchInput(page).pressSequentially('#', { delay: 20 });
        await expect(page.locator('girafe-search-filter #shortcut-list .shortcut-row')).toHaveCount(1);
        await searchInput(page).pressSequentially('thm demo', { delay: 20 });
        await expect(searchResults(page)).toHaveCount(1);
        await expect(searchResults(page).first()).toHaveText('Theme demo_bis');
        await expect(page.locator('girafe-search-filter #search-filter-chips .chip')).toHaveCount(1);
      });
    });

    test('#196 Search filter examples', async ({ page }) => {
      await test.step('Open the search filter menu: the example is shown below the category', async () => {
        await page.locator('girafe-search-filter #search-filter-button').click();
        const label = page
          .locator('girafe-search-filter .category-row')
          .filter({ has: page.locator(`input[value$="${DEMO.group}"]`) })
          .locator('.category-label');
        await expect(label.locator('.category-example')).toHaveText(`(${DEMO.parentName})`);
        await expect(label).toHaveAttribute('title', new RegExp(`\\(${DEMO.parentName}\\)$`));
      });
    });
  });

  // Logged in: the demo theme has the private layer
  test('#205 Add a full theme from the search', async ({ context }) => {
    const label = await addLayerSearchResult(context, SEARCHED_LAYER);
    const page = await openApp(context, { loggedIn: true });

    await test.step('Search a layer of a theme: a button allows to add the full theme', async () => {
      await search(page, 'Layer');
      await searchResult(page, label).hover();
      await expect(
        page.locator('girafe-search .result').filter({ hasText: label }).locator('button.addFullTree')
      ).toBeVisible();
    });
    await test.step('Add only one layer of the theme: the theme shows that it is incomplete', async () => {
      await removeAllLayers(page);
      await search(page, 'Layer');
      await searchResult(page, label).click();
      await expect.poll(() => treeNames(page)).toContain(SEARCHED_LAYER);
      await expect(page.locator('girafe-tree-view-theme button[tip="Complete the theme"]')).toBeVisible();
    });
    await test.step('Click this button: the missing layers are added, deactivated', async () => {
      await page.locator('girafe-tree-view-theme button[tip="Complete the theme"]').click();
      await expect(page.locator('girafe-tree-view-theme button[tip="Complete the theme"]')).toBeHidden();
      await expect.poll(() => treeNames(page)).toContain(DEMO.privateLayer);
    });
    await test.step('Select a theme from the search, then select it again: it is replaced, not duplicated', async () => {
      await search(page, 'Theme demo');
      await searchResult(page, 'Theme demo_bis').click();
      await expect.poll(() => displayedThemes(page)).toContain('demo_bis');
      await search(page, 'Theme demo');
      await searchResult(page, 'Theme demo_bis').click();
      await expect(page.locator('girafe-search #results')).toBeHidden();
      await waitForMapRendered(page);
      expect((await displayedThemes(page)).filter((name) => name === 'demo_bis')).toHaveLength(1);
      expect(await treeNames(page)).toContain(DEMO.layer);
    });
  });

  test('#216 Search coordinates when map is in another projection', async ({ page }) => {
    // Canton of Neuchâtel
    const [longitude, latitude] = lv95ToWgs84([2550000, 1200000]).map((degrees) => (degrees * Math.PI) / 180);
    const expected = [6378137 * longitude, 6378137 * Math.log(Math.tan(Math.PI / 4 + latitude / 2))];
    const distance = ([x, y]: number[]) => Math.hypot(x - expected[0], y - expected[1]);

    await test.step('Select a vector tiles background: the map is in Web Mercator', async () => {
      await selectBasemap(page, 'Swisstopo Vector-Tiles');
      await expect.poll(() => getState(page, 'projection')).toBe('EPSG:3857');
      await waitForMapRendered(page);
    });

    await test.step('Search a Swiss coordinate: the result is in the coordinates of the map', async () => {
      await search(page, '2550000 1200000');
      await expect(searchResults(page)).toHaveCount(1);
      const label = await searchResults(page).first().innerText();
      expect(distance(label.trim().split(' ').map(Number)), label).toBeLessThan(10);
    });

    await test.step('Click on the result: the map zooms to it', async () => {
      const { center, resolution } = await getView(page);
      expect(distance(center)).toBeGreaterThan(10_000);
      await searchResults(page).first().click();
      await expect.poll(async () => distance((await getView(page)).center)).toBeLessThan(10);
      expect((await getView(page)).resolution).toBeLessThan(resolution);
    });
  });

  test.describe('with the GeoAdmin search provider', () => {
    test.beforeEach(async ({ context }) => {
      await patchConfig(context, (config) => {
        config.search.providers.push({ type: 'geoadminch', providerName: 'GeoAdmin' });
      });
    });

    test('#218 GeoAdmin search provider', async ({ page }) => {
      await test.step('Search a locality in Switzerland: the results are grouped by provider', async () => {
        await search(page, 'Neuchâtel');
        await expect(page.locator('girafe-search #results .provider.entry').filter({ hasText: 'GeoAdmin' })).toBeVisible();
      });
      await test.step('Select a result: the map zooms on it', async () => {
        const before = await getView(page);
        await searchResults(page).filter({ hasText: /Neuch/ }).first().click();
        await expect.poll(async () => (await getView(page)).center[0]).not.toBeCloseTo(before.center[0], -1);
        const after = await getView(page);
        // Neuchâtel is around 2561000 / 1205000
        expect(Math.abs(after.center[0] - 2561000)).toBeLessThan(15000);
        expect(Math.abs(after.center[1] - 1205000)).toBeLessThan(15000);
      });
    });
  });

  test('#233 Search tooltip', async ({ page }) => {
    const tooltip = page.locator('[data-tippy-root]').filter({ hasText: /Search for a place|Rechercher un lieu/ });
    await test.step('Hover the search field: a tooltip explains how to search', async () => {
      await searchInput(page).hover();
      await expect(tooltip).toHaveText(/Search for a place, address, map, or geographic data\./);
    });
    await test.step('Start typing: the tooltip disappears', async () => {
      await searchInput(page).pressSequentially('Par', { delay: 20 });
      await expect(searchResults(page).first()).toBeVisible();
      await expect(tooltip).toHaveCount(0);
    });
    await test.step('In French, the tooltip is translated', async () => {
      await searchInput(page).fill('');
      await page.locator('girafe-map-2d').first().hover();
      await setLanguage(page, 'fr');
      // The translations are loaded asynchronously
      await expect(searchInput(page)).toHaveAttribute('placeholder', 'Rechercher...');
      await searchInput(page).hover();
      await expect(tooltip).toHaveText(/Rechercher un lieu, une adresse, une carte ou une donnée géographique\./);
    });
  });
});
