import test from 'node:test';
import assert from 'node:assert/strict';
import { checkKey, getSeason, getServices, getTitle, img, searchTitles, setKey, shortKey } from '../preview/js/tmdb.js';

const calls = [];
const answer = (status, body, headers = {}) => ({ ok: status < 400, status, headers: new Headers(headers), json: async () => body });
const fake = (...replies) => { calls.length = 0; globalThis.fetch = async (url, opt) => { calls.push({ url: new URL(url), opt }); const r = replies.length > 1 ? replies.shift() : replies[0]; if (r instanceof Error) throw r; return r; }; };

test('short keys go in the address, long tokens in a header', async () => {
  fake(answer(200, { results: [] }));
  setKey('abc'); await searchTitles('one');
  assert.equal(calls[0].url.searchParams.get('api_key'), 'abc');
  setKey('eyJtoken'); await searchTitles('one');
  assert.equal(calls[1].url.searchParams.get('api_key'), null);
  assert.equal(calls[1].opt.headers.Authorization, 'Bearer eyJtoken');
});

test('a token that contains the short key uses it, and falls back if TMDB refuses', async () => {
  const token = aud => 'eyJhbGciOiJIUzI1NiJ9.' + btoa(JSON.stringify({ aud })) + '.sig', a = 'a'.repeat(32), b = 'b'.repeat(32);
  assert.equal(shortKey(token(a)), a);
  assert.equal(shortKey(token('nonsense')), '');
  assert.equal(shortKey('eyJbroken'), '');
  fake(answer(200, { results: [] }));
  setKey(token(a)); await searchTitles('x');
  assert.equal(calls[0].url.searchParams.get('api_key'), a);
  assert.equal(calls[0].opt.headers.Authorization, undefined);
  fake(answer(401), answer(200, { results: [] }));
  setKey(token(b)); await searchTitles('x'); await searchTitles('y');
  assert.deepEqual(calls.map(c => c.opt.headers.Authorization ? 'token' : 'short'), ['short', 'token', 'token']);
});

test('a request that hangs is given up on', async () => {
  setKey('abc');
  fake(Object.assign(new Error(), { name: 'TimeoutError' }));
  await assert.rejects(searchTitles('hang'), { code: 'slow' });
  assert.ok(calls[0].opt.signal instanceof AbortSignal);
});

test('a repeated lookup is not downloaded twice, a failed one is', async () => {
  setKey('abc');
  fake(answer(200, { results: [{ media_type: 'tv', id: 1, name: 'A' }, { media_type: 'person', id: 2 }] }));
  assert.equal((await searchTitles('a')).titles.length, 1);
  await searchTitles('a');
  assert.equal(calls.length, 1);
  fake(new TypeError('offline'), answer(200, { results: [] }));
  await assert.rejects(searchTitles('b'), { code: 'offline' });
  assert.deepEqual((await searchTitles('b')).titles, []);
});

test('a busy server gets one retry, a bad key gets none', async () => {
  fake(answer(503), answer(200, { id: 5, title: 'Film', release_date: '2020-01-01', 'watch/providers': { results: { AU: {} } } }));
  const t = await getTitle('movie', 5);
  assert.deepEqual([t.name, t.year, Object.keys(t.results)[0], calls.length], ['Film', '2020', 'AU', 2]);
  fake(answer(401));
  await assert.rejects(checkKey('bad'), { code: 'key' });
  assert.equal(calls.length, 1);
});

test('only real TMDB image paths are used', () => {
  assert.equal(img('/abc_1.jpg', 'w92'), 'https://image.tmdb.org/t/p/w92/abc_1.jpg');
  assert.equal(img('"><script>', 'w92'), '');
  assert.equal(img(null, 'w92'), '');
});

test('an answer with the listings missing is an error, is not kept, and the next try works', async () => {
  setKey('abc');
  fake(answer(200, { id: 7, title: 'Film' }), answer(200, { id: 7, title: 'Film', 'watch/providers': { results: {} } }));
  await assert.rejects(getTitle('movie', 7), { code: 'incomplete' });
  assert.deepEqual((await getTitle('movie', 7)).results, {}, 'an empty list is a real answer');
  await getTitle('movie', 7);
  assert.equal(calls.length, 2, 'and is kept');
  for (const results of [undefined, null, [], 'x']) {
    setKey('abc'); fake(answer(200, { results }));
    await assert.rejects(getSeason(7, 1), { code: 'incomplete' });
  }
  setKey('abc'); fake(answer(200, {}));
  await assert.rejects(searchTitles('x'), { code: 'incomplete' });
});

test('an answer that isn’t JSON is an error people can retry', async () => {
  setKey('abc');
  fake({ ...answer(200), json: async () => JSON.parse('<html>') });
  await assert.rejects(searchTitles('portal'), { code: 'incomplete' });
  fake({ ...answer(200), json: async () => { throw Object.assign(new Error(), { name: 'TimeoutError' }); } });
  await assert.rejects(searchTitles('stalls halfway'), { code: 'slow' });
});

test('a rate limit is waited out if short, and explained if long', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const settle = () => new Promise(r => setImmediate(r));
  setKey('abc');
  fake(answer(429, {}, { 'retry-after': '3' }), answer(200, { results: [] }));
  const found = searchTitles('busy');
  await settle(); t.mock.timers.tick(2900); await settle();
  assert.equal(calls.length, 1, 'still waiting');
  t.mock.timers.tick(200); await found;
  assert.equal(calls.length, 2);
  fake(answer(429, {}, { 'retry-after': '60' }));
  await assert.rejects(searchTitles('very busy'), { code: 'server', message: /60 seconds/ });
  assert.equal(calls.length, 1);
});

test('kept answers go stale: listings in half an hour, the services list in a day', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const MIN = 60000;
  setKey('abc');
  fake(answer(200, { id: 1, results: [], 'watch/providers': { results: {} } }));
  await getTitle('tv', 1); await getServices('US', 'tv');
  t.mock.timers.tick(29 * MIN);
  await getTitle('tv', 1); await getServices('US', 'tv');
  assert.equal(calls.length, 2);
  t.mock.timers.tick(2 * MIN);
  await getTitle('tv', 1); await getServices('US', 'tv');
  assert.equal(calls.length, 3);
  t.mock.timers.tick(24 * 60 * MIN);
  await getServices('US', 'tv');
  assert.equal(calls.length, 4);
});

const film = (id, title, year, extra) => ({ id, title, release_date: year + '-01-01', ...extra });

test('search has pages, and can be limited to movies or shows', async () => {
  setKey('abc');
  fake(answer(200, { total_pages: 3, results: [film(1, 'A', 2000, { media_type: 'movie' })] }));
  const { titles, page, pages } = await searchTitles('a', { page: 2 });
  assert.deepEqual([titles.length, page, pages, calls[0].url.searchParams.get('page')], [1, 2, 3, '2']);
  fake(answer(200, { total_pages: 1, results: [film(1, 'A', 2000)] }));
  assert.equal((await searchTitles('a', { type: 'movie' })).titles[0].type, 'movie');
  assert.equal(calls[0].url.pathname, '/3/search/movie');
});

test('a year after the title picks out the right remake', async () => {
  setKey('abc');
  const byPath = replies => { calls.length = 0; globalThis.fetch = async url => { const u = new URL(url); calls.push(u); return answer(200, { total_pages: 1, results: replies[u.pathname.slice(2)] || [] }); }; };
  byPath({ '/search/multi': [film(9, 'An Icon 1942–1984', 2017, { media_type: 'movie' })], '/search/movie': [film(841, 'Dune', 1984), film(3, 'Old thing', 1915)] });
  assert.deepEqual((await searchTitles('dune 1984')).titles.map(t => t.id), [841, 9]);
  assert.equal(calls.find(u => u.pathname.endsWith('/movie')).searchParams.get('query'), 'dune');
  byPath({ '/search/multi': [film(5, 'Blade Runner 2049', 2017, { media_type: 'movie' })], '/search/movie': [film(6, 'Blade Runner: Fan Cut', 2049)] });
  assert.equal((await searchTitles('blade runner 2049')).titles[0].id, 5, 'a year that is part of the name still wins');
  byPath({});
  await searchTitles('1917');
  assert.deepEqual(calls.map(u => u.pathname), ['/3/search/multi']);
});
