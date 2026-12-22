// What the site is for: enter a title, get every platform that has it and in which countries.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DISNEY, NETFLIX, SETTINGS, STORE, TINY, open, reply, show, sub } from './helpers.js';

const PLUTO = { provider_id: 300, provider_name: 'Pluto TV' };
const results = { US: { ...sub(NETFLIX), buy: [STORE] }, FR: sub(NETFLIX, DISNEY), DE: { ...sub(NETFLIX), ads: [PLUTO] }, PL: sub(TINY) };
const answer = (r = results) => at => (at === '/tv/42' ? reply(show(42, 'Sample Show', r)) : null);
const words = page => page.locator('#list .services > li').evaluateAll(all => all.map(li => li.innerText.replace(/\s+/g, ' ').trim()));

test('a title opens on every platform and its countries, with nothing to press first', async t => {
  const { page, text } = await open(t, { at: '/#tv/42', settings: { home: 'US' }, api: answer() });
  await page.waitForSelector('#list .services li');
  assert.equal(await text('#listings-h'), 'Where to watch Sample Show');
  assert.deepEqual(await words(page), [
    'Netflix Subscription, 3 countries Add to mine United States France Germany',
    'Apple TV Store Buy, 1 country Add to mine United States',
    'Disney+ Subscription, 1 country Add to mine France',
    'Pluto TV Free, 1 country Add to mine Germany',
    'Tiny Local Cinema Online Subscription, 1 country Add to mine Poland',
  ]);
  assert.deepEqual(await page.locator('#list h3').allInnerTexts(), ['In the United States', 'Only in other countries']);
  assert.equal(await text('#summary'), '4 countries, 5 services');
});

test('someone whose browser saved the old starting view gets the platform list too', async t => {
  const { page } = await open(t, { at: '/#tv/42', settings: { home: 'US', mine: [], scope: 'major', view: 'country', recent: [], skip: [] }, api: answer() });
  await page.waitForSelector('#list li');
  assert.equal((await words(page)).length, 5);
  await page.click('#view [value=country]');
  await page.reload();
  await page.waitForSelector('#list li');
  assert.equal((await words(page)).length, 0, 'and choosing "by country" now sticks');
});

test('searching for a title and picking it leads straight to the list', async t => {
  const { page } = await open(t, { settings: null, api: at => at.startsWith('/search') ? reply({ results: [show(42, 'Sample Show')] }) : answer()(at) });
  await page.fill('#q', 'sample');
  await page.click('#matches a');
  await page.waitForSelector('#list .services li');
  assert.match((await words(page)).join(), /Netflix.*France/);
});

test('your own services come first, under their own heading', async t => {
  const { page } = await open(t, { at: '/#tv/42', settings: { ...SETTINGS, view: 'service', scope: 'all', mine: [{ key: 'disney-plus', label: 'Disney+' }] }, api: answer() });
  await page.waitForSelector('#list .services li');
  assert.match((await words(page))[0], /^Disney\+/);
  assert.deepEqual(await page.locator('#list h3').allInnerTexts(), ['On your services', 'On other services in the United States', 'Only in other countries']);
});

test('a long tail of platforms waits behind a button, and the filter still finds them', async t => {
  const many = { US: sub(NETFLIX), FR: sub(...Array.from({ length: 30 }, (_, i) => ({ provider_id: 9000 + i, provider_name: 'Chaîne ' + String.fromCharCode(65 + i % 26) + i }))) };
  const { page, text } = await open(t, { at: '/#tv/42', settings: { home: 'US' }, api: answer(many) });
  await page.waitForSelector('#list .services li');
  assert.equal((await words(page)).length, 9);
  assert.equal(await text('[data-do=every]'), 'Show 22 more services');
  await page.fill('#filter', 'Chaîne D29');
  assert.equal((await words(page)).length, 1);
  assert.equal(await page.locator('#list h3').count(), 0, 'a filtered list makes no claims about where else it is');
  await page.fill('#filter', '');
  await page.click('[data-do=every]');
  assert.equal((await words(page)).length, 31);
  assert.equal(await page.evaluate(() => document.activeElement.closest('li')?.querySelector('h4').textContent.startsWith('Chaîne')), true, 'the keyboard carries on where the button was');
});

test('by country, each platform says how you get it there', async t => {
  const { page } = await open(t, { at: '/#tv/42', settings: { ...SETTINGS, scope: 'all' }, api: answer() });
  await page.waitForSelector('#list .countries li');
  assert.match((await page.innerText('#list li[data-cc=US]')).replace(/\s+/g, ' '), /Netflix Subscription.*Apple TV Store Buy/);
});

test('on a phone the list comes before the map, with its filters one tap away', async t => {
  const { page } = await open(t, { at: '/#tv/42', settings: { home: 'US' }, api: answer() });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForSelector('#list .services li');
  const top = at => page.evaluate(s => document.querySelector(s).getBoundingClientRect().top + scrollY, at);
  assert.ok(await top('#list') < await top('.chart'));
  assert.ok(await top('#list li') < 844, 'the first platform shows without scrolling');
  assert.equal(await page.isVisible('#filter'), false);
  await page.click('#tune');
  assert.equal(await page.isVisible('#filter'), true);
  await page.click('#tune');
  await page.locator('#map .land path[data-cc="FR"]').dispatchEvent('click');
  assert.equal(await page.inputValue('#filter'), 'France');
  assert.equal(await page.isVisible('#filter'), true, 'so the reader can see why the list is short');
});
