// The original page at the site's root, for as long as it stays public.
import test from 'node:test';
import assert from 'node:assert/strict';
import { NETFLIX, gate, open, reply, show, sub } from './helpers.js';

const root = (t, options) => open(t, { at: '/simple/', settings: null, init: () => { try { localStorage.setItem('major', 'false'); } catch { /* */ } }, ...options });
const lookup = async (page, q = 'Sample') => { await page.fill('#q', q); await page.press('#q', 'Enter'); };
const listing = results => k => reply({ results: k === '/search/multi' ? [show()] : results });

test('02 the latest search wins', async t => {
  const slow = gate();
  const { page } = await root(t, {
    api: async (k, q) => {
      if (k !== '/search/multi') return reply({ results: { US: sub(NETFLIX) } });
      const old = q.get('query') === 'Old';
      if (old) await slow.hold();
      return reply({ results: [show(old ? 1 : 2, old ? 'Old' : 'New')] });
    },
  });
  await lookup(page, 'Old'); await slow.hit; await lookup(page, 'New');
  await page.getByRole('heading', { name: 'New', exact: true }).waitFor();
  slow.open();
  await page.waitForTimeout(250);
  assert.equal(await page.innerText('.head h2'), 'New');
});

test('03 UK means the United Kingdom, in both groupings', async t => {
  const { page } = await root(t, { api: listing({ GB: sub(NETFLIX), UA: sub(NETFLIX) }) });
  await lookup(page);
  await page.fill('#flt', 'UK');
  assert.deepEqual(await page.locator('.chips a').allTextContents(), ['United Kingdom']);
  await page.click('[data-view=country]');
  assert.deepEqual(await page.locator('.card h3').allTextContents(), ['United Kingdom']);
  await page.fill('#flt', 'netf');
  assert.equal(await page.locator('.card').count(), 2);
});

test('04 a paid plan with ads is a subscription; a free service is free', async t => {
  const { page } = await root(t, { api: listing({ US: { flatrate: [NETFLIX], ads: [{ provider_id: 1796, provider_name: 'Netflix Standard with Ads' }, { provider_id: 73, provider_name: 'Tubi TV' }, { provider_id: 613, provider_name: 'Amazon Prime Video Free with Ads' }] } }) });
  await lookup(page);
  await page.waitForSelector('[data-kind=free]');
  assert.match(await page.innerText('[data-kind=free]'), /\(2\)/);
  assert.match(await page.innerText('[data-kind=sub]'), /\(1\)/, 'and it is the same Netflix');
});

test('06 missing listings are an error, not “nowhere”', async t => {
  const { page } = await root(t, { api: k => k === '/search/multi' ? reply({ results: [show()] }) : reply({ id: 42 }) });
  await lookup(page);
  await page.getByText('Try again').waitFor();
  assert.doesNotMatch(await page.innerText('#out'), /anywhere/);
});

test('19 all twenty results are offered', async t => {
  const { page } = await root(t, { api: () => reply({ results: Array.from({ length: 20 }, (_, i) => show(i + 1, 'Choice ' + i)) }) });
  await lookup(page);
  await page.waitForSelector('.match');
  assert.equal(await page.locator('.match').count(), 20);
});

test('saving a blank or refused key keeps the one that works', async t => {
  const { page, stored } = await root(t, { api: (k, q) => k === '/authentication' ? reply({}, q.get('api_key') === 'GOOD' ? 200 : 401) : null });
  await page.click('#keysum');
  await page.click('#savekey');
  assert.equal(await stored('tmdbKey'), 'DEMO');
  await page.fill('#key', 'BAD'); await page.click('#savekey');
  await page.getByText('did not accept').waitFor();
  assert.equal(await stored('tmdbKey'), 'DEMO');
  await page.fill('#key', 'GOOD'); await page.click('#savekey');
  await page.waitForFunction(() => localStorage.getItem('tmdbKey') === 'GOOD');
  await page.click('#keysum');
  await page.click('#forget');
  assert.equal(await stored('tmdbKey'), null);
});
