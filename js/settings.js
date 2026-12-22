// What this browser remembers: reading it back safely, whatever state it is in. Pure functions, no page code.
import { HUBS, guessHome } from './places.js';
import { migrateMine, refreshSaved } from './services.js';

// Storage can be blocked (private windows), full, or hold anything at all. None of that may stop the page.
export function openStore(find = () => localStorage) {
  let box = null, works = false;
  try { box = find(); box.setItem('wts-test', '1'); box.removeItem('wts-test'); works = true; } catch { /* settings last until the tab closes */ }
  const get = k => { try { return box.getItem(k); } catch { return null; } };
  return {
    works,
    get,
    json(k) { try { return JSON.parse(get(k)); } catch { return null; } },
    set(k, v) { try { v ? box.setItem(k, v) : box.removeItem(k); } catch { /* same */ } },
  };
}

const text = v => (typeof v === 'string' ? v : '');
const list = v => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : []);
const oneOf = (options, v) => (options.includes(v) ? v : options[0]);

function cleanMine(saved) {
  const out = new Map();
  for (const s of list(saved)) {
    if (!text(s.key) || !text(s.label)) continue;
    const { key, label } = refreshSaved(s), logo = text(s.logo) || out.get(key)?.logo;
    out.set(key, { key, label, ...(logo && { logo }) });
  }
  return [...out.values()];
}
const cleanRecent = saved => list(saved)
  .filter(r => (r.type === 'tv' || r.type === 'movie') && Number.isInteger(r.id) && text(r.name))
  .map(r => ({ type: r.type, id: r.id, name: r.name, year: text(r.year), poster: text(r.poster) }));

// Each field stands or falls alone, so one bad value never costs people the services they picked.
// old: what the first version of this site saved, used until there is something newer.
export function cleanSettings(saved, old = {}, guess = guessHome) {
  const s = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved
    : { mine: migrateMine(old.mine), scope: old.onlyMine ? 'mine' : 'all' };
  // Before version 2, "major, by country" was saved for everyone, so finding it says nothing about what they want.
  const chosen = s.v === 2;
  return {
    v: 2,
    home: Object.hasOwn(HUBS, text(s.home)) ? s.home : guess(),
    mine: cleanMine(s.mine),
    scope: oneOf(['all', 'mine', ...(chosen ? ['major'] : [])], s.scope),
    view: oneOf(['service', ...(chosen ? ['country'] : [])], s.view),
    recent: cleanRecent(s.recent),
    skip: [...new Set(Array.isArray(s.skip) ? s.skip : [])].filter(cc => typeof cc === 'string' && Object.hasOwn(HUBS, cc)), // countries their VPN doesn't have
  };
}
