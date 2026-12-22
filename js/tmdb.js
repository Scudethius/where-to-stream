// The only file that talks to the internet. Everything goes to TMDB and nowhere else.
import { plain } from './places.js';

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
const PATIENCE = 5; // seconds to wait out a rate limit before handing the choice back to the reader
const MINUTE = 60000;
let key = '';
const rejected = new Set(); // short keys TMDB refused, so the full token is used instead
const cache = new Map(); // path → { answer: promise, until }, so going back or repeating a search costs nothing
export function setKey(k) { key = k; cache.clear(); }

const wait = ms => new Promise(r => setTimeout(r, ms));
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const incomplete = () => new TmdbError('Couldn’t load that. TMDB’s answer was incomplete.', 'incomplete');

async function request(path, params, withKey = key) {
  const isToken = withKey.startsWith('eyJ'), short = shortKey(withKey);
  for (let attempt = 0; ; attempt++) {
    const url = new URL(API + path), headers = { accept: 'application/json' }, viaShort = short && !rejected.has(short);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    if (viaShort || !isToken) url.searchParams.set('api_key', short);
    else headers.Authorization = 'Bearer ' + withKey;

    let res;
    try {
      res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT) });
      if (res.ok) return await res.json();
    } catch (e) {
      if (e.name === 'TimeoutError') throw new TmdbError('TMDB is taking too long to answer. If your VPN is on, a closer server may help.', 'slow');
      if (e instanceof SyntaxError) throw incomplete(); // a hotel login page, for example
      throw new TmdbError('Can’t reach TMDB. Check your connection.', 'offline');
    }
    if (res.status === 401 && isToken && viaShort) { rejected.add(short); continue; }
    if (res.status === 401) throw new TmdbError('TMDB didn’t accept your key. Paste it again.', 'key');
    if (res.status === 404) throw new TmdbError('TMDB has no page for that title.', 'missing');
    const after = Number(res.headers.get('retry-after')) || 1;
    if (attempt === 0 && after <= PATIENCE && (res.status === 429 || res.status >= 500)) { await wait(after * 1000); continue; }
    if (res.status === 429) throw new TmdbError(`TMDB is asking for a pause. Try again in ${after > 1 ? after + ' seconds' : 'a minute'}.`, 'server');
    throw new TmdbError('TMDB is having trouble (error ' + res.status + '). It usually passes in a minute.', 'server');
  }
}

// Only answers that pass the check are kept, so an incomplete one is never mistaken for "nothing listed".
function cached(path, params, { minutes = 30, check }) {
  const id = path + '?' + new URLSearchParams(params), kept = cache.get(id);
  if (kept && kept.until > Date.now()) return kept.answer;
  const answer = request(path, params).then(data => { if (!check(data)) throw incomplete(); return data; });
  const entry = { answer, until: Date.now() + minutes * MINUTE };
  cache.delete(id);
  cache.set(id, entry);
  answer.catch(() => { if (cache.get(id) === entry) cache.delete(id); });
  if (cache.size > 60) cache.delete(cache.keys().next().value);
  return answer;
}

const year = m => (m.release_date || m.first_air_date || '').slice(0, 4);
const slim = (m, type) => ({ type, id: m.id, name: m.title || m.name || 'Untitled', year: year(m), poster: m.poster_path || '' });

export async function checkKey(k) {
  await request('/authentication', {}, k);
}

async function searchPage(query, type, page, extra = {}) {
  const params = { query, include_adult: 'false', ...(page > 1 && { page }), ...extra };
  const data = await cached('/search/' + (type || 'multi'), params, { check: d => Array.isArray(d?.results) });
  const titles = data.results.map(m => slim(m, type || m.media_type)).filter(m => m.type === 'movie' || m.type === 'tv');
  return { titles, page, pages: data.total_pages || 1 };
}

// One page of results, for movies, TV shows ("tv") or both ("").
export async function searchTitles(query, { type = '', page = 1 } = {}) {
  const [, name, wanted] = query.match(/^(.+\S)\s+\(?((?:19|20)\d\d)\)?$/) || [];
  if (!name || page > 1) return searchPage(query, type, page);
  // "dune 1984": TMDB would look for a title with 1984 in it, so also ask for "dune" from that year.
  const [exact, ...dated] = await Promise.all([
    searchPage(query, type, 1),
    ...(type ? [type] : ['movie', 'tv']).map(t => searchPage(name, t, 1, { [t === 'tv' ? 'first_air_date_year' : 'year']: wanted })),
  ]);
  const named = t => plain(t.name).includes(plain(name)); // "Blade Runner 2049" is a name, not a year
  const order = [...exact.titles.filter(named), ...dated.flatMap(d => d.titles).filter(t => t.year === wanted), ...exact.titles];
  return { ...exact, titles: [...new Map(order.map(t => [t.type + t.id, t])).values()] };
}

// Title details and every country's listings in a single request.
export async function getTitle(type, id) {
  const d = await cached(`/${type}/${id}`, { append_to_response: 'watch/providers' }, { check: a => isObject(a?.['watch/providers']?.results) });
  return {
    ...slim(d, type),
    genres: (d.genres || []).map(g => g.name),
    seasons: (d.seasons || []).filter(s => s.season_number > 0).map(s => ({ number: s.season_number, name: s.name || 'Season ' + s.season_number })),
    results: d['watch/providers'].results,
  };
}

export async function getSeason(id, season) {
  return (await cached(`/tv/${id}/season/${season}/watch/providers`, {}, { check: a => isObject(a?.results) })).results;
}

// Services offered in one country for "tv" or "movie", for the "My services" list. rank: lower is more used.
export async function getServices(cc, type) {
  const { results } = await cached('/watch/providers/' + type, { watch_region: cc }, { minutes: 24 * 60, check: a => Array.isArray(a?.results) });
  return results.map(p => ({ ...p, rank: p.display_priorities?.[cc] ?? 999 }));
}
