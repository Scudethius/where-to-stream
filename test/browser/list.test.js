// The list, its filters and the map: always the same countries, redrawn only where something changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DISNEY, NETFLIX, SETTINGS, STORE, TINY, open, reply, show, sub } from './helpers.js';

const CODES = 'US CA MX GB FR DE ES IT PT NL BE CH AT PL CZ SE NO DK FI IE AU NZ JP KR IN BR AR CL CO PE'.split(' ');
const wide = Object.fromEntries(CODES.map(cc => [cc, { ...sub(NETFLIX, DISNEY), rent: [STORE] }]));
const title = results => () => reply(show(42, 'Sample', results));

test('07 an exact country code, typed or clicked on the map, shows only that country', async t => {
  const { page, rows, text } = await open(t, { at: '/preview/#tv/42', api: title({ PL: sub(NETFLIX), FR: sub(DISNEY) }) });
  await page.waitForSelector('#list [data-cc]');
  await page.fill('#filter', 'PL');
  assert.deepEqual(await rows(), ['PL']);
  await page.fill('#filter', '');
  await page.waitForSelector('#map .land path[data-cc="PL"].mine');
  await page.locator('#map .land path[data-cc="PL"]').dispatchEvent('click');
  assert.deepEqual(await rows(), ['PL']);
  assert.equal(await page.inputValue('#filter'), 'Poland');
  await page.locator('#map .land path[data-cc="DE"]').dispatchEvent('click');
  assert.deepEqual(await rows(), []);
  assert.match(await text('#list'), /Germany/);
  await page.fill('#filter', 'Disney');
  assert.deepEqual(await rows(), ['FR'], 'typing replaces the map’s choice');
});

test('07c letters on the way to “Netflix” don’t jump to Niger, but stopping there does', async t => {
  const { page, rows } = await open(t, { at: '/preview/#tv/42', api: title({ NE: sub(NETFLIX), FR: sub(NETFLIX) }) });
  await page.waitForSelector('#list [data-cc]');
  await page.fill('#filter', 'ne');
  assert.equal((await rows()).length, 2);
  await page.waitForFunction(() => document.querySelectorAll('#list li[data-cc]').length === 1);
  assert.deepEqual(await rows(), ['NE']);
  await page.fill('#filter', 'net');
  assert.equal((await rows()).length, 2);
});

test('07b a country hidden only by “Major” offers to show it', async t => {
  const { page, rows } = await open(t, { at: '/preview/#tv/42', api: title({ PL: sub(TINY), FR: sub(DISNEY) }) });
  await page.waitForSelector('#list [data-cc]');
  await page.fill('#filter', 'Poland');
  await page.click('#list [data-do=all]');
  assert.deepEqual(await rows(), ['PL']);
});

test('15 filtering and regrouping ask TMDB for nothing', async t => {
  const { page, calls } = await open(t, { at: '/preview/#tv/42', api: title(wide) });
  await page.waitForSelector('#list [data-cc]');
  const before = calls.length;
  await page.fill('#filter', 'Net'); await page.click('#view [value=service]'); await page.fill('#filter', ''); await page.click('#scope [value=all]');
  assert.equal(calls.length, before);
});

test('rows that stay in the list are kept, not rebuilt', async t => {
  const { page } = await open(t, { at: '/preview/#tv/42', api: title(wide) });
  await page.waitForSelector('#list [data-cc]');
  const kept = await page.evaluate(() => {
    const filter = document.getElementById('filter'), rows = () => [...document.querySelectorAll('#list .countries>li')];
    const type = q => { filter.value = q; filter.dispatchEvent(new Event('input', { bubbles: true })); };
    const before = rows();
    let replaced = 0;
    for (const q of ['n', 'ne', 'net', 'netf', 'netflix', '']) { type(q); replaced += before.filter(r => !r.isConnected).length; }
    return { before: before.length, replaced, same: rows().every((r, i) => r === before[i]), text: rows()[0].innerText };
  });
  assert.equal(kept.before, CODES.length);
  assert.equal(kept.replaced, 0);
  assert.equal(kept.same, true);
  assert.match(kept.text, /Disney\+[\s\S]*Netflix/, 'and the rest of the row is back');
});

test('an opened service stays open through setup and through adding a service', async t => {
  const { page } = await open(t, { at: '/preview/#tv/42', settings: { ...SETTINGS, view: 'service' }, api: k => k === '/tv/42' ? title(wide)() : null });
  await page.waitForSelector('.services details');
  const opened = () => page.locator('.services details[open]').count();
  await page.locator('.services details summary').first().click();
  await page.click('#open-services'); await page.click('.foot button');
  assert.equal(await opened(), 1);
  await page.locator('[data-star]').first().click();
  assert.equal(await page.getAttribute('[data-star] >> nth=0', 'aria-pressed'), 'true');
  assert.equal(await opened(), 1);
});

test('the map is touched only where it changes', async t => {
  const { page } = await open(t, { at: '/preview/#tv/42', api: title(wide) });
  await page.waitForSelector('#map .land path[data-cc="US"].mine');
  const n = await page.evaluate(() => {
    let changes = 0;
    const { toggle } = DOMTokenList.prototype;
    DOMTokenList.prototype.toggle = function (...args) { if (['mine', 'other', 'hit'].includes(args[0])) changes++; return toggle.apply(this, args); };
    const count = f => { changes = 0; f(); return changes; };
    const filter = document.getElementById('filter'), type = q => { filter.value = q; filter.dispatchEvent(new Event('input', { bubbles: true })); };
    const over = node => node.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    const row = document.querySelector('#list li[data-cc=US]');
    return {
      typing: count(() => ['net', 'netf', 'netflix'].forEach(type)),
      first: count(() => over(row)),
      again: count(() => { over(row.querySelector('a')); over(row.querySelector('li')); }),
      lit: [...new Set([...document.querySelectorAll('#map .hit')].map(e => e.dataset.cc))],
    };
  });
  assert.equal(n.typing, 0);
  assert.ok(n.first > 0 && n.first < 10, 'only the United States: ' + n.first);
  assert.equal(n.again, 0);
  assert.deepEqual(n.lit, ['US']);
});

test('the map follows the list', async t => {
  const { page } = await open(t, { at: '/preview/#tv/42', settings: { ...SETTINGS, mine: [{ key: 'netflix', label: 'Netflix' }] }, api: k => k === '/tv/42' ? title({ US: sub(NETFLIX), FR: sub(DISNEY), JP: { rent: [STORE] } })() : null });
  const coloured = cls => page.evaluate(c => [...new Set([...document.querySelectorAll('#map .' + c)].map(e => e.dataset.cc))].sort(), cls);
  await page.waitForSelector('#map .mine');
  assert.deepEqual([await coloured('mine'), await coloured('other')], [['US'], ['FR']]);
  await page.click('#kinds [value=rent]');
  assert.deepEqual([await coloured('mine'), await coloured('other')], [[], ['JP']]);
  await page.click('.top .brand');
  await page.waitForFunction(() => !document.querySelector('#map .mine, #map .other'));
});
