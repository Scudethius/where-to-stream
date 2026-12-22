// The key, the saved settings and the setup panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SETTINGS, gate, open, reply, show } from './helpers.js';

test('09 damaged settings don’t stop the page, and the good parts survive', async t => {
  const { page, text } = await open(t, { settings: { home: 'NZ', mine: [{ key: 'netflix', label: 'Netflix' }], skip: 'x' } });
  await page.waitForSelector('#search');
  assert.match(await text('#open-services'), /New Zealand/);
  assert.equal(await page.getAttribute('#open-services', 'data-count'), '1');
});

test('09b with storage blocked the page works and says settings won’t last', async t => {
  const { page, text } = await open(t, { init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }); }, api: k => k === '/authentication' ? reply({ success: true }) : null });
  await page.waitForSelector('#setup');
  assert.match(await text('#setup'), /won’t be remembered/);
  await page.fill('#key', 'GOOD'); await page.click('#key-form button');
  await page.waitForSelector('#search:not([hidden])');
});

test('10 a refused key can still be removed', async t => {
  const { page, stored, text } = await open(t, { at: '/preview/#tv/42', api: () => reply({}, 401) });
  await page.waitForSelector('#key-error:not([hidden])');
  assert.match(await text('#key-error'), /didn’t accept/);
  assert.equal(await page.isVisible('#search'), false);
  await page.click('#forget');
  assert.equal(await stored('tmdbKey'), null);
  assert.equal(await page.isVisible('#forget'), false);
  assert.equal(await page.isVisible('#key-error'), false);
});

test('10b a new key after a refused one goes straight to the title', async t => {
  const { page, stored } = await open(t, { at: '/preview/#tv/42', api: (k, q) => q.get('api_key') === 'GOOD' ? (k === '/authentication' ? reply({ success: true }) : null) : reply({}, 401) });
  await page.waitForSelector('#key-error:not([hidden])');
  await page.fill('#key', 'GOOD'); await page.click('#key-form button');
  await page.waitForSelector('#list [data-cc="US"]');
  assert.equal(await stored('tmdbKey'), 'GOOD');
});

test('12 Forget is final, even while a new key is being checked', async t => {
  const slow = gate();
  const { page, stored } = await open(t, { at: '/preview/#key', api: async k => { if (k === '/authentication') { await slow.hold(); return reply({ success: true }); } } });
  await page.fill('#key', 'REPLACEMENT'); await page.click('#key-form button');
  await slow.hit;
  await page.click('#forget');
  slow.open();
  await page.waitForTimeout(250);
  assert.equal(await stored('tmdbKey'), null);
  assert.equal(await page.inputValue('#key'), '');
  await page.reload();
  await page.waitForSelector('#setup');
  assert.equal(await stored('tmdbKey'), null);
});

test('12b closing the key panel cancels the check too', async t => {
  const slow = gate();
  const { page, stored } = await open(t, { at: '/preview/#key', api: async k => { if (k === '/authentication') { await slow.hold(); return reply({ success: true }); } } });
  await page.fill('#key', 'REPLACEMENT'); await page.click('#key-form button');
  await slow.hit;
  await page.click('#key-close');
  slow.open();
  await page.waitForTimeout(250);
  assert.equal(await stored('tmdbKey'), 'DEMO');
});

test('20 a key is only saved once TMDB has accepted it', async t => {
  let n = 0;
  const { page, stored } = await open(t, { key: '', api: k => k === '/authentication' ? reply({}, ++n === 1 ? 503 : 401) : null });
  await page.fill('#key', 'BAD'); await page.click('#key-form button');
  await page.waitForSelector('#key-error:not([hidden])');
  assert.equal(await stored('tmdbKey'), null);
});

test('16 changing country drops the old country’s services, keeps yours, and recovers from half an answer', async t => {
  let broken = true;
  const { page, text, calls } = await open(t, {
    api: (k, q) => {
      if (!k.startsWith('/watch/providers/')) return null;
      const jp = q.get('watch_region') === 'JP';
      if (jp && k.endsWith('/movie') && broken) return reply({}, 404);
      const name = jp ? (k.endsWith('/movie') ? 'Example Films' : 'Example Japan') : 'Example America';
      return reply({ results: [{ provider_id: name.length * 1000, provider_name: name }, ...(jp ? [] : [{ provider_id: 5, provider_name: 'Example Pinned' }])] });
    },
  });
  await page.click('#open-services');
  await page.getByLabel('Example Pinned').check();
  await page.selectOption('#home', 'JP');
  await page.getByText('Example Japan').waitFor();
  await page.fill('#find-service', 'Example');
  assert.equal(await text('#service-list'), 'Example Pinned Example Japan');
  assert.match(await text('#services-note'), /Japan/);
  broken = false;
  const before = calls.length;
  await page.click('#services-note button');
  await page.getByText('Example Films').waitFor();
  assert.equal(calls.length, before + 1, 'only the part that failed');
  assert.equal(await page.isVisible('#services-note'), false);
});

test('16b a slow answer for the previous country is ignored', async t => {
  const slow = gate();
  const { page, text } = await open(t, {
    api: async (k, q) => {
      if (!k.startsWith('/watch/providers/')) return null;
      const cc = q.get('watch_region');
      if (cc === 'US') await slow.hold();
      return reply({ results: [{ provider_id: cc === 'US' ? 1111 : 2222, provider_name: 'Example ' + cc }] });
    },
  });
  await page.click('#open-services');
  await slow.hit;
  await page.selectOption('#home', 'JP');
  await page.getByText('Example JP').waitFor();
  slow.open();
  await page.waitForTimeout(150);
  await page.fill('#find-service', 'Example');
  assert.equal(await text('#service-list'), 'Example JP');
});

test('the service finder knows TMDB’s names too', async t => {
  const { page, text } = await open(t, { api: k => k.startsWith('/watch/providers/') ? reply({ results: [{ provider_id: 9, provider_name: 'Amazon Prime Video', logo_path: '/p.jpg' }] }) : null });
  await page.click('#open-services');
  await page.waitForSelector('#service-list img');
  await page.fill('#find-service', 'amazon prime');
  assert.equal(await text('#service-list'), 'Prime Video');
});

test('looked-up titles are remembered', async t => {
  const { page } = await open(t, { at: '/preview/#tv/42', settings: SETTINGS, api: () => reply(show()) });
  await page.waitForSelector('#list [data-cc]');
  await page.click('.top .brand');
  await page.waitForSelector('#recent-list a[href="#tv/42"]');
});
