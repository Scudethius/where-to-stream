// Opens the real pages in Chromium with every request answered from here: no network, no key, made-up titles.
import { after } from 'node:test';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
export const ORIGIN = 'http://127.0.0.1:45501';
export const NETFLIX = { provider_id: 8, provider_name: 'Netflix' };
export const DISNEY = { provider_id: 337, provider_name: 'Disney Plus' };
export const STORE = { provider_id: 2, provider_name: 'Apple TV Store' };
export const TINY = { provider_id: 99999, provider_name: 'Tiny Local Cinema Online' };
export const sub = (...providers) => ({ flatrate: providers });
export const show = (id = 42, name = 'Sample Show', results = { US: sub(NETFLIX) }) => ({
  id, name, media_type: 'tv', first_air_date: '2020-01-01', seasons: [{ season_number: 1 }, { season_number: 2 }], 'watch/providers': { results },
});
export const reply = (json, status = 200) => ({ json, status, headers: { 'access-control-allow-origin': '*' } });
export const SETTINGS = { home: 'US', mine: [], scope: 'major', view: 'country', recent: [], skip: [] };

// Holds a reply back until the test lets it go.
export function gate() {
  let open, reached;
  const opened = new Promise(r => { open = r; }), hit = new Promise(r => { reached = r; });
  return { open, hit, async hold() { reached(); await opened; } };
}

let browser; // started by the first test that needs it
after(async () => (await browser)?.close());

// api(path, params) → a reply, or nothing for the defaults: title 42 exists, searches find nothing.
export async function open(t, { at = '/preview/', settings = SETTINGS, key = 'DEMO', api = () => null, init, errors: allowed = false } = {}) {
  browser ??= chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  const page = await (await browser).newPage({ viewport: { width: 1280, height: 800 }, locale: 'en-US', timezoneId: 'America/Chicago', reducedMotion: 'reduce', serviceWorkers: 'block' });
  page.setDefaultTimeout(4000);
  const calls = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => { await page.close(); if (!allowed && errors.length) throw new Error('Errors on the page: ' + errors.join(' | ')); });
  if (init) await page.addInitScript(init);
  await page.addInitScript(([s, k]) => {
    try {
      if (sessionStorage.getItem('seeded')) return; // a reload keeps what the page itself saved
      sessionStorage.setItem('seeded', '1');
      if (s) localStorage.setItem('wts', JSON.stringify(s));
      if (k) localStorage.setItem('tmdbKey', k);
    } catch { /* a test that blocks storage */ }
  }, [settings, key]);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin === ORIGIN) {
      const file = path.join(ROOT, url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname);
      return existsSync(file) ? route.fulfill({ path: file }) : route.fulfill({ status: 404 });
    }
    if (url.hostname !== 'api.themoviedb.org') return route.abort();
    const where = url.pathname.replace(/^\/3/, '');
    calls.push(where);
    const answer = await api(where, url.searchParams) || reply(where === '/tv/42' ? show() : { results: [] });
    await (answer === 'offline' ? route.abort('failed') : route.fulfill(answer)).catch(() => {}); // the page may have closed
  });
  await page.goto(ORIGIN + at);
  return {
    page, calls, errors,
    hash: () => new URL(page.url()).hash,
    text: async at => (await page.innerText(at)).replace(/\s+/g, ' ').trim(),
    rows: () => page.locator('#list li[data-cc]').evaluateAll(all => all.map(r => r.dataset.cc)),
    stored: k => page.evaluate(k => localStorage.getItem(k), k),
  };
}
