// Searching, opening titles and changing seasons: what is on screen always belongs to one finished lookup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DISNEY, NETFLIX, SETTINGS, STORE, TINY, gate, open, reply, show, sub } from './helpers.js';

const film = (id, name = 'Choice ' + id) => ({ id, title: name, media_type: 'movie', release_date: '2024-05-12', overview: '', 'watch/providers': { results: { US: sub(NETFLIX) } } });
const many = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => film(from + i));
const searching = pages => (k, q) => {
  if (k.startsWith('/search/')) return reply({ total_pages: pages.length, results: pages[(q.get('page') || 1) - 1] });
  const id = k.match(/^\/movie\/(\d+)$/)?.[1];
  return id && reply(film(Number(id)));
};

test('01 a listing shows in the answer and the list', async t => {
  const { page, text, rows } = await open(t, { at: '/preview/#tv/42' });
  await page.waitForSelector('#list [data-cc="US"]');
  assert.match(await text('#say-on'), /Netflix/);
  assert.deepEqual(await rows(), ['US']);
});

test('05 a season that fails to load never sits above another season’s listings', async t => {
  let broken = true;
  const { page, text, rows, hash } = await open(t, {
    at: '/preview/#tv/42/1',
    api: k => k.includes('/season/1/') ? reply({ results: { US: { link: 'https://example.com/one', ...sub(NETFLIX) } } })
      : k.includes('/season/2/') ? (broken ? reply({ nothing: true }) : reply({ results: { GB: sub(DISNEY) } })) : null,
  });
  await page.waitForSelector('#say-on li');
  await page.selectOption('#season', '2');
  await page.waitForSelector('#retry:not([hidden])');
  assert.equal(await page.inputValue('#season'), '2');
  assert.equal(await text('#name'), 'Sample Show');
  assert.equal(await page.isVisible('#listings'), false);
  assert.equal(await page.locator('#say-on li, #say-actions a').count(), 0);
  assert.equal(await page.locator('#map .mine, #map .other').count(), 0);
  assert.equal(await page.getAttribute('#answer', 'aria-busy'), 'false');
  broken = false;
  await page.click('#retry');
  await page.waitForSelector('#list [data-cc="GB"]');
  assert.deepEqual([hash(), await rows()], ['#tv/42/2', ['GB']]);
});

test('05b while a season loads, the previous one is already gone', async t => {
  const slow = gate();
  const { page } = await open(t, { at: '/preview/#tv/42', api: async k => { if (k.includes('/season/2/')) { await slow.hold(); return reply({ results: {} }); } } });
  await page.waitForSelector('#say-on li');
  await page.selectOption('#season', '2');
  await slow.hit;
  assert.equal(await page.locator('#say-on li, #say-actions a').count(), 0);
  assert.equal(await page.isVisible('#listings'), false);
  slow.open();
  await page.getByText('No listings found for this season').waitFor();
});

test('05c a season TMDB has no page for says that, and another can be picked', async t => {
  const { page, text } = await open(t, { at: '/preview/#tv/42/2', api: k => k.includes('/season/') ? reply({}, 404) : null });
  await page.getByText('no listings page for this season').waitFor();
  assert.equal(await text('#name'), 'Sample Show');
  await page.selectOption('#season', '0');
  await page.waitForSelector('#list [data-cc="US"]');
  assert.equal(await page.isVisible('#notice'), false);
});

test('05d a show that doesn’t exist isn’t blamed on its season', async t => {
  const { page, text } = await open(t, { at: '/preview/#tv/7/2', api: () => reply({}, 404) });
  await page.waitForSelector('#notice');
  assert.equal(await text('#status'), 'TMDB has no page for that title.');
  assert.equal(await page.isVisible('#answer'), false);
});

test('06 an answer without its listings is an error with a retry that works', async t => {
  let broken = true;
  const { page, text, calls } = await open(t, { at: '/preview/#tv/42', api: () => broken ? reply({ id: 42, name: 'Example', seasons: [] }) : null });
  await page.waitForSelector('#retry:not([hidden])');
  assert.match(await text('#status'), /Couldn’t load/);
  assert.equal((await page.textContent('#say')).trim(), '');
  broken = false;
  await page.click('#retry');
  await page.waitForSelector('#list [data-cc="US"]');
  assert.equal(calls.length, 2);
});

test('18 a title listed nowhere gets a plain answer, not an error', async t => {
  const { page, text } = await open(t, { at: '/preview/#tv/42', api: () => reply(show(42, 'Sample', {})) });
  await page.waitForSelector('#say:not(:empty)');
  assert.equal(await text('#say'), 'No listings found');
  assert.equal(await page.locator('#say-on li').count(), 0);
  assert.equal(await page.isVisible('#retry'), false);
});

test('08 a movie address with a season on it opens the movie', async t => {
  const { page, calls, hash } = await open(t, { at: '/preview/#movie/42/2', api: k => k === '/movie/42' ? reply(film(42, 'Example Film')) : null });
  await page.waitForSelector('#list [data-cc="US"]');
  assert.deepEqual(calls, ['/movie/42']);
  assert.equal(hash(), '#movie/42');
});

test('08b a season the show doesn’t have falls back to the whole show, and says so', async t => {
  const { page, calls, text, hash } = await open(t, { at: '/preview/#tv/42/9' });
  await page.waitForSelector('#list [data-cc="US"]');
  assert.deepEqual(calls, ['/tv/42']);
  assert.equal(hash(), '#tv/42');
  assert.equal(await page.inputValue('#season'), '0');
  assert.match(await text('#status'), /no season 9/);
});

test('11 typing cancels the search before it', async t => {
  const slow = gate();
  const { page, hash } = await open(t, { api: async (k, q) => { if (q.get('query') === 'Old') { await slow.hold(); return reply({ results: [show(42, 'Old')] }); } } });
  await page.fill('#q', 'Old'); await page.press('#q', 'Enter');
  await slow.hit;
  await page.evaluate(() => { const q = document.getElementById('q'); q.value = 'New'; q.dispatchEvent(new Event('input', { bubbles: true })); window.answered = fetch; });
  slow.open();
  await page.waitForFunction(() => location.hash === '#q=New');
  await page.getByText('No movie or show called “New”').waitFor();
  assert.equal(hash(), '#q=New');
  assert.equal(await page.inputValue('#q'), 'New');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'q');
});

test('11b leaving right after typing doesn’t drag you back to the search', async t => {
  const slow = gate();
  const { page, hash } = await open(t, { api: async k => { if (k === '/tv/42') { await slow.hold(); return reply(show()); } } });
  await page.evaluate(() => {
    const q = document.getElementById('q'); q.value = 'Something'; q.dispatchEvent(new Event('input', { bubbles: true }));
    location.hash = '#tv/42';
  });
  await page.waitForTimeout(300);
  slow.open();
  await page.waitForSelector('#list [data-cc="US"]', { state: 'attached' });
  assert.equal(hash(), '#tv/42');
  assert.equal(await page.isVisible('#listings'), true);
});

test('19 every result can be reached, page by page, without repeats', async t => {
  const { page, hash, text } = await open(t, { at: '/preview/#q=choice', api: searching([many(1, 20), [...many(20, 20), ...many(21, 39)], many(40, 41)]) });
  await page.waitForSelector('#matches a');
  assert.equal(await page.locator('#matches a').count(), 20);
  await page.click('#more');
  await page.waitForFunction(() => document.querySelectorAll('#matches a').length === 39);
  assert.equal(await page.evaluate(() => document.activeElement.hash), '#movie/21', 'focus moves to the first new one');
  await page.click('#more');
  await page.waitForFunction(() => document.querySelectorAll('#matches a').length === 41);
  assert.equal(await page.isVisible('#more'), false);
  assert.equal(hash(), '#q=choice');
  assert.equal(await page.inputValue('#q'), 'choice');
  assert.match(await text('#matches'), /Choice 41/);
});

test('19b a next page that fails can be tried again', async t => {
  let broken = true;
  const ok = searching([many(1, 20), many(21, 25)]);
  const { page, text } = await open(t, { at: '/preview/#q=choice', api: (k, q) => q.get('page') === '2' && broken ? 'offline' : ok(k, q) });
  await page.waitForSelector('#matches a');
  await page.click('#more');
  await page.getByText('Try again').last().waitFor();
  assert.match(await text('#more'), /Couldn’t load more/);
  assert.equal(await page.locator('#matches a').count(), 20);
  broken = false;
  await page.click('#more');
  await page.waitForFunction(() => document.querySelectorAll('#matches a').length === 25);
});

test('results can be limited to movies or TV shows', async t => {
  const { page, hash, calls } = await open(t, { api: searching([many(1, 3)]) });
  await page.fill('#q', 'choice');
  await page.waitForSelector('#matches a');
  await page.click('#narrow [value=movie]');
  await page.waitForFunction(() => location.hash === '#q=choice&in=movie');
  await page.waitForSelector('#matches a');
  assert.equal(calls.at(-1), '/search/movie');
  await page.reload();
  await page.waitForSelector('#matches a');
  assert.equal(await page.isChecked('#narrow [value=movie]'), true);
  assert.equal(await page.inputValue('#q'), 'choice');
  assert.equal(hash(), '#q=choice&in=movie');
});

test('choosing TV shows clears the movies at once', async t => {
  const slow = gate(), ok = searching([many(1, 3)]);
  const { page } = await open(t, { at: '/preview/#q=choice', api: async (k, q) => { if (k === '/search/tv') { await slow.hold(); return reply({ results: [show()] }); } return ok(k, q); } });
  await page.waitForSelector('#matches a');
  await page.click('#narrow [value=tv]');
  await slow.hit;
  assert.equal(await page.locator('#matches a').count(), 0);
  slow.open();
  await page.waitForSelector('#matches a[href="#tv/42"]');
});

test('Back returns to the same results, at the same place', async t => {
  const { page, calls } = await open(t, { at: '/preview/#q=choice', api: searching([many(1, 20), many(21, 40)]) });
  await page.waitForSelector('#matches a');
  await page.click('#more');
  await page.waitForFunction(() => document.querySelectorAll('#matches a').length === 40);
  await page.locator('#matches a').nth(34).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY), asked = calls.filter(c => c.startsWith('/search')).length;
  assert.ok(before > 500);
  await page.locator('#matches a').nth(34).click();
  await page.waitForSelector('#list [data-cc="US"]');
  assert.equal(await page.evaluate(() => scrollY), 0);
  await page.goBack();
  await page.waitForFunction(() => document.querySelectorAll('#matches a').length === 40);
  assert.ok(Math.abs(await page.evaluate(() => scrollY) - before) < 3);
  assert.equal(calls.filter(c => c.startsWith('/search')).length, asked, 'from memory');
});

test('Back returns to a title with its tab and filter as they were', async t => {
  const results = { US: { ...sub(NETFLIX), rent: [STORE] }, GB: { rent: [STORE] } };
  const { page, rows } = await open(t, { at: '/preview/#tv/42', api: k => k === '/tv/42' ? reply(show(42, 'Sample Show', results)) : k === '/movie/5' ? reply(film(5)) : null });
  await page.waitForSelector('#list [data-cc]');
  await page.click('#kinds [value=rent]');
  await page.fill('#filter', 'UK');
  assert.deepEqual(await rows(), ['GB']);
  await page.evaluate(() => { location.hash = '#movie/5'; });
  await page.waitForFunction(() => document.getElementById('name').textContent === 'Choice 5');
  assert.equal(await page.inputValue('#filter'), '');
  await page.goBack();
  await page.waitForFunction(() => document.getElementById('name').textContent === 'Sample Show');
  await page.waitForSelector('#list [data-cc]');
  assert.equal(await page.inputValue('#filter'), 'UK');
  assert.equal(await page.isChecked('#kinds [value=rent]'), true);
  assert.deepEqual(await rows(), ['GB']);
});

test('Back after searching from a title finds its filter as it was', async t => {
  const { page, rows, hash } = await open(t, { at: '/preview/#tv/42', api: k => k === '/tv/42' ? reply(show(42, 'Sample Show', { US: sub(NETFLIX), GB: sub(NETFLIX) })) : null });
  await page.waitForSelector('#list [data-cc]');
  await page.fill('#filter', 'UK');
  await page.fill('#q', 'other');
  await page.getByText('No movie or show called “other”').waitFor();
  await page.goBack();
  await page.waitForSelector('#list [data-cc]');
  assert.equal(hash(), '#tv/42');
  assert.equal(await page.inputValue('#filter'), 'UK');
  assert.deepEqual(await rows(), ['GB']);
});

test('choosing the same title again starts it afresh, from the top', async t => {
  const { page } = await open(t, { at: '/preview/#q=choice', api: searching([many(1, 20)]) });
  const pick = async () => { await page.locator('#matches a').nth(18).click(); await page.waitForSelector('#list [data-cc]'); };
  await page.waitForSelector('#matches a');
  await pick();
  await page.fill('#filter', 'US');
  await page.goBack();
  await page.waitForFunction(() => document.querySelectorAll('#matches a').length === 20 && scrollY > 500);
  await pick();
  assert.equal(await page.evaluate(() => scrollY), 0);
  assert.equal(await page.inputValue('#filter'), '');
});

test('an address with an empty search opens the start page', async t => {
  const { page, calls } = await open(t, { at: '/preview/#q=' });
  await page.waitForSelector('#search');
  assert.equal(await page.getAttribute('body', 'data-page'), 'start');
  assert.deepEqual(calls, []);
});

test('passing the pointer over results loads one title at most; pressing loads it at once', async t => {
  const { page, calls } = await open(t, { at: '/preview/#q=choice', api: searching([many(1, 8)]) });
  await page.waitForSelector('#matches a');
  const links = page.locator('#matches a'), titles = () => calls.filter(c => c.startsWith('/movie/'));
  for (let i = 0; i < 8; i++) await links.nth(i).hover();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  assert.ok(titles().length <= 1, titles().join());
  const before = titles().length;
  await links.nth(2).hover();
  await page.waitForTimeout(300);
  assert.equal(titles().length, before + 1, 'resting on one loads it');
  await links.nth(5).hover();
  await page.mouse.down();
  await page.waitForTimeout(50);
  assert.ok(titles().includes('/movie/6'));
});

test('with data saving on, nothing loads until it is chosen', async t => {
  const { page, calls } = await open(t, { at: '/preview/#q=choice', api: searching([many(1, 1)]), init: () => { Object.defineProperty(Navigator.prototype, 'connection', { get: () => ({ saveData: true }) }); } });
  await page.waitForSelector('#matches a');
  await page.hover('#matches a');
  await page.waitForTimeout(300);
  assert.deepEqual(calls, ['/search/multi']);
});

test('13 an answer the list leaves out says so, and one press shows it', async t => {
  const results = { US: { rent: [STORE] }, GB: sub(TINY), FR: sub(TINY) };
  const { page, text, rows } = await open(t, { at: '/preview/#tv/42', api: () => reply(show(42, 'Sample', results)) });
  await page.waitForSelector('#say-on li');
  assert.match(await text('#say-more'), /major services/);
  await page.click('#kinds [value=rent]');
  await page.click('[data-do=reveal]');
  assert.deepEqual(await rows(), ['GB']);
  assert.match(await text('#list'), /Tiny Local Cinema/);
  assert.equal(await page.isChecked('#kinds [value=sub]'), true);
  assert.equal(await page.locator('[data-do=reveal]').count(), 0);
  assert.doesNotMatch(await text('#say-more'), /major services/);
});

test('14 a rental says rent', async t => {
  const { page, text } = await open(t, { at: '/preview/#tv/42', api: () => reply(show(42, 'Sample', { US: { rent: [STORE] } })) });
  await page.waitForSelector('#say-on li');
  assert.equal(await text('#say'), 'Rent it at home');
});

test('17 skipping the only country with a subscription is explained, and can be undone', async t => {
  const { page, text } = await open(t, { at: '/preview/#tv/42', api: () => reply(show(42, 'Sample', { US: { buy: [STORE] }, GB: sub(NETFLIX) })) });
  await page.click('[data-skip=GB]');
  assert.equal(await text('#say'), 'Buy it at home');
  assert.match(await text('#say-more'), /countries you’ve skipped/);
  assert.match(await text('#say-skipped'), /United Kingdom/);
  await page.click('[data-do=unskip]');
  assert.equal(await text('#say'), 'Set your VPN to the United Kingdom');
});
