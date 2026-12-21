import test from 'node:test';
import assert from 'node:assert/strict';
import { checkKey, getTitle, img, searchTitles, setKey, shortKey } from '../js/tmdb.js';

const calls = [];
const answer = (status, body) => ({ ok: status < 400, status, json: async () => body });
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
  assert.equal((await searchTitles('a')).length, 1);
  await searchTitles('a');
  assert.equal(calls.length, 1);
  fake(new TypeError('offline'), answer(200, { results: [] }));
  await assert.rejects(searchTitles('b'), { code: 'offline' });
  assert.deepEqual(await searchTitles('b'), []);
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
