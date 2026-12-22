// The design has to hold in the states that are easy to miss: errors, blocked storage, a list that half loaded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open, reply, show, SETTINGS } from './helpers.js';

// Empty space between the bottom of one thing and the top of the next.
const gap = (page, above, below) => page.evaluate(([a, b]) => {
  const [x, y] = [a, b].map(s => document.querySelector(s).getBoundingClientRect());
  return y.top - x.bottom;
}, [above, below]);

test('an error keeps its distance from the title below it', async t => {
  const { page } = await open(t, { at: '/preview/#tv/42/2', api: at => at === '/tv/42' ? reply(show()) : at.includes('/season/') && reply({}, 500) });
  await page.waitForSelector('#retry:not([hidden])');
  assert.ok(await gap(page, '#notice', '#answer') >= 16);
});

test('the blocked storage note sits inside the ticket, not on its edge', async t => {
  const { page } = await open(t, { key: '', init: () => Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }) });
  const room = await page.evaluate(() => {
    const words = document.createRange(), note = document.querySelector('#setup > .soft');
    words.selectNodeContents(note);
    return note.parentElement.getBoundingClientRect().bottom - words.getBoundingClientRect().bottom;
  });
  assert.ok(room >= 16, `only ${room}px`);
});

test('the "couldn’t be loaded" note keeps its distance from the search box above it', async t => {
  const { page } = await open(t, { api: at => at === '/watch/providers/movie' && reply({}, 404) });
  await page.click('#open-services');
  await page.waitForSelector('#services-note:not([hidden])');
  assert.ok(await gap(page, '#find-service', '#services-note') >= 8);
});

test('the map key uses the same colours as the map, light and dark', async t => {
  const { page } = await open(t, { at: '/preview/#tv/42', settings: { ...SETTINGS, mine: [{ key: 'disney', label: 'Disney+' }] } });
  await page.waitForSelector('#map .other');
  for (const colorScheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    const [map, key] = await page.evaluate(() => [getComputedStyle(document.querySelector('#map .other')).fill, getComputedStyle(document.querySelector('.k-other'), '::before').backgroundColor]);
    assert.equal(key, map, colorScheme);
  }
});

test('the tab says the name the way the page does', async t => {
  const { page } = await open(t);
  const name = await page.innerText('.brand span');
  assert.equal(await page.title(), name);
  await page.evaluate(() => { location.hash = '#tv/42'; });
  await page.waitForSelector('#list li');
  assert.equal(await page.title(), 'Sample Show – ' + name);
});

const LONG = 'The Extraordinarily Long Adventures of Somebody Unpronounceable';
const picture = { ...show(42, LONG), poster_path: '/p.jpg' };
for (const width of [320, 768, 1280]) {
  test(`a long title stays clear of its poster at ${width}px`, async t => {
    const { page } = await open(t, { at: '/preview/#tv/42', api: at => at === '/tv/42' && reply(picture) });
    await page.setViewportSize({ width, height: 800 });
    await page.waitForSelector('#list li');
    const apart = await page.evaluate(() => document.getElementById('name').getBoundingClientRect().left - document.querySelector('#poster img').getBoundingClientRect().right);
    assert.ok(apart >= 12, `${apart}px apart`);
  });
}

test('the first page keeps its poster full size beside a long title', async t => {
  const { page } = await open(t, { at: '/', api: at => at.startsWith('/search/') ? reply({ results: [picture] }) : at === '/tv/42/watch/providers' && reply({ results: picture['watch/providers'].results }) });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.fill('#q', 'long');
  await page.press('#q', 'Enter');
  await page.waitForSelector('.head img');
  assert.equal(await page.evaluate(() => document.querySelector('.head img').getBoundingClientRect().width), 75);
});
