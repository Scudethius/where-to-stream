// The map version used to live at /preview/. Links people saved or shared there still have to work.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open, ORIGIN, SETTINGS } from './helpers.js';

test('an old preview link opens the same title at the new address', async t => {
  const { page, text } = await open(t, { at: '/preview/#tv/42' });
  await page.waitForSelector('#list li');
  assert.equal(page.url(), ORIGIN + '/#tv/42');
  assert.equal(await text('#name'), 'Sample Show');
});

test('Back from a forwarded link does not get stuck on the old address', async t => {
  const { page } = await open(t, { at: '/simple/', settings: SETTINGS });
  await page.goto(ORIGIN + '/preview/');
  await page.waitForURL(ORIGIN + '/');
  await page.goBack();
  assert.equal(page.url(), ORIGIN + '/simple/');
});

test('the key and services saved on the first page carry over to the map version', async t => {
  const { page, stored } = await open(t, { at: '/simple/', settings: null, init: () => localStorage.setItem('mine', '["Netflix"]') });
  await page.goto(ORIGIN + '/');
  await page.waitForSelector('#search:not([hidden])'); // no key would show the setup ticket instead
  assert.equal(await stored('tmdbKey'), 'DEMO');
  await page.click('#open-services');
  assert.equal(await page.locator('#service-list input:checked').count(), 1);
});
