import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanSettings, openStore } from '../js/settings.js';

const guess = () => 'AU';
const clean = (saved, old = {}) => cleanSettings(saved, old, guess);
const START = { v: 2, home: 'AU', mine: [], scope: 'all', view: 'service', recent: [], skip: [] };
const film = { type: 'movie', id: 5, name: 'Film', year: '2020', poster: '/a.jpg' };

test('a first visit gets the defaults', () => {
  assert.deepEqual(clean(null), START);
  for (const junk of ['x', 7, [], true]) assert.deepEqual(clean(junk), START);
});

test('settings from the first version of the site carry over', () => {
  const s = clean(null, { mine: ['netflix', 'amazon prime video'], onlyMine: true });
  assert.deepEqual([s.mine.map(m => m.key), s.scope], [['netflix', 'prime-video'], 'mine']);
  assert.equal(clean(null, { major: false }).scope, 'all');
});

test('the old starting view gives way to the full list, but a choice made since is kept', () => {
  // Until now every visit saved "major, by country", whether or not anyone had chosen it.
  const before = clean({ home: 'NZ', scope: 'major', view: 'country' });
  assert.deepEqual([before.home, before.scope, before.view], ['NZ', 'all', 'service']);
  assert.equal(clean({ scope: 'mine', view: 'country' }).scope, 'mine', 'nobody gets this one without choosing it');
  const since = clean({ v: 2, scope: 'major', view: 'country' });
  assert.deepEqual([since.scope, since.view], ['major', 'country']);
});

test('one broken field doesn’t take the others with it', () => {
  const good = { v: 2, home: 'NZ', mine: [{ key: 'netflix', label: 'Netflix', logo: '/n.jpg' }], scope: 'mine', view: 'country', recent: [film], skip: ['GB'] };
  assert.deepEqual(clean(good), good);
  for (const field of Object.keys(good).filter(f => f !== 'v')) {
    for (const junk of [undefined, null, 'nonsense', 12, {}]) {
      assert.deepEqual(clean({ ...good, [field]: junk }), { ...good, [field]: START[field] }, field + ' = ' + JSON.stringify(junk));
    }
  }
});

test('broken entries inside a list are dropped, good ones stay', () => {
  const s = clean({ mine: [null, {}, { key: 'netflix', label: 'Netflix' }, { key: 5, label: 'x' }], recent: [film, null, { type: 'person', id: 1, name: 'x' }, { type: 'tv', id: '4', name: 'x' }], skip: ['GB', 'nowhere', 3, 'GB'] });
  assert.deepEqual(s.mine.map(m => m.key), ['netflix']);
  assert.deepEqual(s.recent, [film]);
  assert.deepEqual(s.skip, ['GB']);
});

test('a service saved under an older name moves to today’s', () => {
  const s = clean({ mine: [{ key: 'channel 5', label: 'Channel 5', logo: '/5.jpg' }, { key: 'channel-5', label: 'Channel 5' }, { key: 'tiny local', label: 'Tiny Local' }, { key: 'paramount-plus@amazon', label: 'Paramount+ via Prime Video' }] });
  assert.deepEqual(s.mine.map(m => m.key), ['channel-5', 'tiny local', 'paramount-plus@amazon']);
  assert.equal(s.mine[0].logo, '/5.jpg');
});

test('storage that is blocked, full or damaged never throws', () => {
  const blocked = openStore(() => { throw new Error('SecurityError'); });
  assert.equal(blocked.works, false);
  assert.equal(blocked.get('a'), null);
  blocked.set('a', '1'); blocked.set('a', '');
  const full = openStore(() => ({ getItem: () => 'saved', setItem() { throw new Error('QuotaExceededError'); }, removeItem() {} }));
  assert.equal(full.works, false);
  assert.equal(full.get('a'), 'saved', 'what is there can still be read');
  const box = new Map(), fine = openStore(() => ({ getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, v), removeItem: k => box.delete(k) }));
  assert.equal(fine.works, true);
  fine.set('a', '1'); assert.equal(fine.get('a'), '1');
  fine.set('a', ''); assert.equal(fine.get('a'), null);
  box.set('bad', '{'); assert.equal(fine.json('bad'), null);
});
