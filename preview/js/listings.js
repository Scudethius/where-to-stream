// Everything the page works out from one title's listings. Pure functions, no page code.
import { identify } from './services.js';
import { byName, exactCountry, km, matchCountries, plain, wordStart } from './places.js';

export const KINDS = { sub: 'Subscription', free: 'Free', rent: 'Rent', buy: 'Buy' };
const KIND_OF = { flatrate: 'sub', free: 'free', ads: 'free', rent: 'rent', buy: 'buy' };

// TMDB's nested answer → a flat list with one entry per country, kind and service.
export function readOffers(results) {
  const seen = new Map();
  for (const [cc, entry] of Object.entries(results || {})) {
    for (const [field, providers] of Object.entries(entry || {})) {
      if (!KIND_OF[field] || !Array.isArray(providers)) continue;
      for (const p of providers) {
        if (typeof p?.provider_name !== 'string') continue;
        const service = identify(p);
        // "Netflix with Ads" is a cheaper subscription, not a free service.
        const paidTier = field === 'ads' && / with ads$/i.test(p.provider_name.trim()) && !/free with ads$/i.test(p.provider_name.trim());
        const kind = paidTier ? 'sub' : KIND_OF[field], id = cc + kind + service.key;
        if (!seen.has(id)) seen.set(id, { cc, kind, ...service, logo: p.logo_path });
        else if (!seen.get(id).find.includes(service.find)) seen.get(id).find += ' ' + service.find;
      }
    }
  }
  // "Paramount+ via Prime Video" only earns a place among the major services where Paramount+ itself is missing.
  for (const o of seen.values()) if (o.key.includes('@') && seen.has(o.cc + o.kind + o.key.split('@')[0])) o.major = false;
  return [...seen.values()];
}

// place: one country, picked on the map. Text that names a country exactly ("PL") means just that country too,
// so it doesn't also find every service with a word starting that way ("Disney Plus").
export function filterOffers(offers, { scope = 'all', mine = new Set(), text = '', place = null }) {
  const q = plain(text), only = place || exactCountry(q), places = matchCountries(q);
  return offers.filter(o =>
    (scope === 'all' || mine.has(o.key) || (scope === 'major' && o.major)) &&
    (only ? o.cc === only : !q || places.has(o.cc) || wordStart(o.find, q)));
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
  const inRow = mineThenMajor(mine);
  for (const row of rows.values()) row.services.sort(inRow);
  return [...rows.values()].sort((a, b) => b.mine - a.mine || a.km - b.km || byName(a.cc, b.cc));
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

// Small overseas territories that a VPN is less likely to offer: suggested only when nowhere else will do.
const LAST_RESORT = new Set(['GF', 'GG', 'GI', 'GP', 'MQ', 'PF', 'RE', 'SM', 'TC', 'VA', 'YT']);

// The single most useful answer: the cheapest way to watch, preferring no VPN, then the nearest country.
// skip: countries the reader has said their VPN doesn't have.
export function bestOption(offers, { home, mine, skip = new Set() }) {
  const is = { mine: o => mine.has(o.key) && (o.kind === 'sub' || o.kind === 'free'), free: o => o.kind === 'free', sub: o => o.kind === 'sub', pay: o => o.kind === 'rent' || o.kind === 'buy' };
  const types = mine.size
    ? ['mine-home', 'free-home', 'mine-away', 'free-away', 'sub-home', 'pay-home', 'sub-away', 'pay-away']
    : ['free-home', 'sub-home', 'free-away', 'sub-away', 'pay-home', 'pay-away'];
  for (const type of types) {
    const [what, place] = type.split('-');
    const hits = offers.filter(o => is[what](o) && (place === 'home' ? o.cc === home : o.cc !== home && !skip.has(o.cc)));
    if (!hits.length) continue;
    const order = (a, b) => LAST_RESORT.has(a.cc) - LAST_RESORT.has(b.cc) || nearest(home)(a, b);
    const { cc } = hits.reduce((a, b) => (order(b, a) < 0 ? b : a));
    const all = offers.filter(is[what]), open = all.filter(o => o.cc === home || !skip.has(o.cc));
    const here = hits.filter(o => o.cc === cc), keys = new Set(here.map(o => o.key)), seen = new Set();
    return {
      type, cc,
      // Leave out "Paramount+ via Prime Video" when Paramount+ itself is there, unless it's the one they pay for.
      offers: here.filter(o => (mine.has(o.key) || !o.key.includes('@') || !keys.has(o.key.split('@')[0])) && !seen.has(o.key) && seen.add(o.key)).sort(mineThenMajor(mine)),
      kinds: new Set(here.map(o => o.kind)),
      countries: new Set(open.map(o => o.cc)).size, // not counting skipped ones
      skipped: all.length > open.length,
    };
  }
  return null;
}
