// Everything the page works out from one title's listings. Pure functions, no page code.
import { identify } from './services.js';
import { byName, km, matchCountries, plain, wordStart } from './places.js';

export const KINDS = { sub: 'Subscription', free: 'Free', rent: 'Rent', buy: 'Buy' };
const KIND_OF = { flatrate: 'sub', free: 'free', ads: 'free', rent: 'rent', buy: 'buy' };

// TMDB's nested answer → a flat list with one entry per country, kind and service.
export function readOffers(results) {
  const seen = new Map();
  for (const [cc, entry] of Object.entries(results || {})) {
    for (const [field, providers] of Object.entries(entry)) {
      if (!KIND_OF[field] || !Array.isArray(providers)) continue;
      for (const p of providers) {
        const service = identify(p);
        // "Netflix with Ads" is a cheaper subscription, not a free service.
        const paidTier = field === 'ads' && / with ads$/i.test(p.provider_name.trim()) && !/free with ads$/i.test(p.provider_name.trim());
        const kind = paidTier ? 'sub' : KIND_OF[field], id = cc + kind + service.key;
        if (!seen.has(id)) seen.set(id, { cc, kind, ...service, logo: p.logo_path });
      }
    }
  }
  // "Paramount+ via Prime Video" only earns a place among the major services where Paramount+ itself is missing.
  for (const o of seen.values()) if (o.key.includes('@') && seen.has(o.cc + o.kind + o.key.split('@')[0])) o.major = false;
  return [...seen.values()];
}

export function filterOffers(offers, { scope = 'all', mine = new Set(), text = '' }) {
  const q = plain(text), places = matchCountries(q);
  return offers.filter(o =>
    (scope === 'all' || mine.has(o.key) || (scope === 'major' && o.major)) &&
    (!q || places.has(o.cc) || wordStart(o.find, q)));
}

const nearest = home => (a, b) => km(home, a.cc) - km(home, b.cc) || byName(a.cc, b.cc);
const mineThenMajor = mine => (a, b) => mine.has(b.key) - mine.has(a.key) || b.major - a.major || a.label.localeCompare(b.label);

// One row per country: countries with your services first, nearest first within each half.
export function byCountry(offers, { home, mine }) {
  const rows = new Map();
  for (const o of offers) {
    if (!rows.has(o.cc)) rows.set(o.cc, { cc: o.cc, km: km(home, o.cc), mine: false, services: [] });
    const row = rows.get(o.cc);
    row.services.push(o);
    row.mine ||= mine.has(o.key);
  }
  const order = nearest(home), inRow = mineThenMajor(mine);
  for (const row of rows.values()) row.services.sort(inRow);
  return [...rows.values()].sort((a, b) => b.mine - a.mine || order(a, b));
}

// One row per service: yours first, then whichever reaches the most countries.
export function byService(offers, { mine }) {
  const rows = new Map();
  for (const o of offers) {
    if (!rows.has(o.key)) rows.set(o.key, { key: o.key, label: o.label, logo: o.logo, mine: mine.has(o.key), countries: [] });
    rows.get(o.key).countries.push(o.cc);
  }
  for (const row of rows.values()) row.countries.sort(byName);
  return [...rows.values()].sort((a, b) => b.mine - a.mine || b.countries.length - a.countries.length || a.label.localeCompare(b.label));
}

// The single most useful answer: the cheapest way to watch, preferring no VPN, then the nearest country.
export function bestOption(offers, { home, mine }) {
  const is = { mine: o => mine.has(o.key) && (o.kind === 'sub' || o.kind === 'free'), free: o => o.kind === 'free', sub: o => o.kind === 'sub', pay: o => o.kind === 'rent' || o.kind === 'buy' };
  const order = mine.size
    ? ['mine-home', 'free-home', 'mine-away', 'free-away', 'sub-home', 'pay-home', 'sub-away', 'pay-away']
    : ['free-home', 'sub-home', 'free-away', 'sub-away', 'pay-home', 'pay-away'];
  for (const type of order) {
    const [what, place] = type.split('-');
    const hits = offers.filter(o => is[what](o) && (o.cc === home) === (place === 'home'));
    if (!hits.length) continue;
    const { cc } = hits.reduce((a, b) => (nearest(home)(b, a) < 0 ? b : a));
    const seen = new Set();
    return {
      type, cc,
      offers: hits.filter(o => o.cc === cc && !seen.has(o.key) && seen.add(o.key)).sort(mineThenMajor(mine)),
      countries: new Set(offers.filter(is[what]).map(o => o.cc)).size,
    };
  }
  return null;
}
