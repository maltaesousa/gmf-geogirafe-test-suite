import { request as playwrightRequest } from '@playwright/test';
import { baseURL } from '../../playwright.config';
import { deleteFeatures, EDIT_COLLECTIONS, TEST_PREFIX } from './editing';
import { ADMIN_AUTHORIZATION } from './helpers';

/** Deletes the features left by an interrupted run, but not the ones of a run in progress */
export default async function globalSetup() {
  const request = await playwrightRequest.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    extraHTTPHeaders: { Authorization: ADMIN_AUTHORIZATION }
  });
  const isOld = (details: string) => !(Date.now() - Number(details.slice(TEST_PREFIX.length).split('-')[0]) < 600_000);
  await Promise.all(EDIT_COLLECTIONS.map((collection) => deleteFeatures(request, collection, TEST_PREFIX, isOld)));
  await request.dispose();
}
