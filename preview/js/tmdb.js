// The only file that talks to the internet. Everything goes to TMDB and nowhere else.
const API = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';
export const img = (path, size) => (/^\/[\w.-]+$/.test(path || '') ? IMG + size + path : '');

export class TmdbError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

// A long "read access token" has the short key inside it. Sending the short one saves the browser
// asking TMDB for permission before every request: about a third of a second each time.
export function shortKey(k) {
  if (!k.startsWith('eyJ')) return k;
  try {
    const { aud } = JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return /^[0-9a-f]{32}$/.test(aud) ? aud : '';
  } catch { return ''; }
}

const TIMEOUT = 12000;
let key = '';
const rejected = new Set(); // short keys TMDB refused, so the full token is used instead
const cache = new Map(); // path → promise, so going back or repeating a search costs nothing
export function setKey(k) { key = k; cache.clear(); }

const wait = ms => new Promise(r => setTimeout(r, ms));

async function request(path, params, withKey = key) {
  const isToken = withKey.startsWith('eyJ'), short = shortKey(withKey);
  for (let attempt = 0; ; attempt++) {
    const url = new URL(API + path), headers = { accept: 'application/json' }, viaShort = short && !rejected.has(short);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    if (viaShort || !isToken) url.searchParams.set('api_key', short);
    else headers.Authorization = 'Bearer ' + withKey;

    let res;
    try { res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) }); } catch (e) {
      if (e.name === 'TimeoutError') throw new TmdbError('TMDB is taking too long to answer. If your VPN is on, a closer server may help.', 'slow');
      throw new TmdbError('Can’t reach TMDB. Check your connection.', 'offline');
    }
    if (res.ok) return res.json();
    if (res.status === 401 && isToken && viaShort) { rejected.add(short); continue; }
    if (res.status === 401) throw new TmdbError('TMDB didn’t accept your key. Paste it again.', 'key');
    if (res.status === 404) throw new TmdbError('TMDB has no page for that title.', 'missing');
    if (attempt === 0 && (res.status === 429 || res.status >= 500)) { await wait(1000); continue; }
    throw new TmdbError('TMDB is having trouble (error ' + res.status + '). It usually passes in a minute.', 'server');
  }
}

function cached(path, params = {}) {
  const id = path + '?' + new URLSearchParams(params);
  if (!cache.has(id)) {
    const promise = request(path, params);
    cache.set(id, promise);
    promise.catch(() => cache.delete(id));
    if (cache.size > 60) cache.delete(cache.keys().next().value);
  }
  return cache.get(id);
}

const year = m => (m.release_date || m.first_air_date || '').slice(0, 4);
const slim = (m, type) => ({ type, id: m.id, name: m.title || m.name || 'Untitled', year: year(m), poster: m.poster_path || '' });

export async function checkKey(k) {
  await request('/authentication', {}, k);
}

export async function searchTitles(query) {
  const data = await cached('/search/multi', { query, include_adult: 'false' });
  return (data.results || []).filter(m => m.media_type === 'movie' || m.media_type === 'tv').map(m => slim(m, m.media_type));
}

// Title details and every country's listings in a single request.
export async function getTitle(type, id) {
  const d = await cached(`/${type}/${id}`, { append_to_response: 'watch/providers' });
  return {
    ...slim(d, type),
    genres: (d.genres || []).map(g => g.name),
    seasons: (d.seasons || []).filter(s => s.season_number > 0).map(s => ({ number: s.season_number, name: s.name || 'Season ' + s.season_number })),
    results: d['watch/providers']?.results || {},
  };
}

export async function getSeason(id, season) {
  return (await cached(`/tv/${id}/season/${season}/watch/providers`)).results || {};
}

// Services offered in one country, most used first, for the "My services" list.
export async function getServices(cc) {
  const lists = await Promise.all(['tv', 'movie'].map(t => cached('/watch/providers/' + t, { watch_region: cc })));
  return lists.flatMap(l => l.results || []).sort((a, b) => (a.display_priorities?.[cc] ?? 999) - (b.display_priorities?.[cc] ?? 999));
}
