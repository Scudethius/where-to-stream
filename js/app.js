// The page: settings, addresses (#tv/123), and drawing. All the thinking is in listings.js.
import { HUBS, byName, cname, guessHome, inSentence, km, plain, wordStart } from './places.js';
import { MAJORS, identify, migrateMine } from './services.js';
import { KINDS, bestOption, byCountry, byService, filterOffers, readOffers } from './listings.js';
import { checkKey, getSeason, getServices, getTitle, img, searchTitles, setKey } from './tmdb.js';
import { createMap } from './map.js';

const $ = id => document.getElementById(id);

// ---- Safe HTML: everything put into a template is escaped unless it is itself a template.
class Safe { constructor(s) { this.s = s; } }
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const put = v => Array.isArray(v) ? v.map(put).join('') : v instanceof Safe ? v.s : v == null || v === false ? '' : String(v).replace(/[&<>"']/g, c => ESC[c]);
const html = (strings, ...values) => new Safe(strings.reduce((out, s, i) => out + put(values[i - 1]) + s));
const fill = (node, content) => { node.innerHTML = put(content); };
const picture = (path, size, w, h) => img(path, size) && html`<img src="${img(path, size)}" alt="" width="${w}" height="${h}" loading="lazy" decoding="async">`;
const plural = (n, one, many = one + 's') => n.toLocaleString('en') + ' ' + (n === 1 ? one : many);
const list = new Intl.ListFormat('en', { type: 'conjunction' }), either = new Intl.ListFormat('en', { type: 'disjunction' });

// ---- Settings, kept in this browser only.
const read = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window: settings last until the tab closes */ } };
const readKey = () => { try { return localStorage.getItem('tmdbKey') || ''; } catch { return ''; } };
const writeKey = k => { try { k ? localStorage.setItem('tmdbKey', k) : localStorage.removeItem('tmdbKey'); } catch { /* same */ } };

const settings = read('wts', null) || {
  home: guessHome(),
  mine: migrateMine(read('mine', [])), // saved by the first version of this page
  scope: read('onlyMine', false) ? 'mine' : read('major', true) ? 'major' : 'all',
  view: 'country',
  recent: [],
  skip: [], // countries their VPN doesn't have
};
settings.skip ||= [];
const save = () => write('wts', settings);
const mineKeys = () => new Set(settings.mine.map(s => s.key));
let key = readKey();
setKey(key);

// ---- What is on screen.
const state = { page: 'start', title: null, season: 0, offers: [], kind: 'sub', text: '' };
let turn = 0; // goes up on every new page or search, so a slow answer can't replace a newer one
let map = null;

function show(page) {
  state.page = document.body.dataset.page = page;
  if (page !== 'search') $('hello').hidden = page === 'title' || page === 'loading'; // while typing, leave it: the box shouldn't jump
  $('search').hidden = !key;
  $('setup').hidden = page !== 'setup';
  $('forget').hidden = !key;
  $('matches').hidden = page !== 'search';
  $('answer').hidden = $('listings').hidden = $('legend').hidden = page !== 'title';
  $('recent').hidden = page !== 'start' || !settings.recent.length;
  if (page !== 'title') { map?.paint(new Map()); map?.course(settings.home, null); }
  if (page !== 'title') document.title = 'Where to stream';
}
function status(text) { $('status').hidden = !text; $('status').textContent = text || ''; }
function fail(error) {
  if (error.name === 'AbortError') return;
  if (!error.code) console.error(error);
  if (error.code === 'key') { key = ''; show('setup'); keyError(error.message); return; }
  status(error.code ? error.message : 'Something went wrong on this page. Reload it and try again.');
}

// ---- Addresses: "#" start, "#q=mob" search, "#tv/123" or "#tv/123/2" title and season, "#key" setup.
function route() {
  let hash = location.hash.slice(1);
  try { hash = decodeURIComponent(hash); } catch { /* a stray % in the address: use it as it is */ }
  const title = hash.match(/^(tv|movie)\/(\d+)(?:\/(\d+))?$/);
  turn++;
  status('');
  if (!key || hash === 'key') return show('setup');
  if (title) return openTitle(title[1], title[2], Number(title[3] || 0));
  if (hash.startsWith('q=')) { $('q').value = hash.slice(2); return search(); }
  $('q').value = '';
  show('start');
  renderRecent();
}
addEventListener('hashchange', route);

// ---- Search as you type.
let timer, inflight;
$('q').addEventListener('input', () => {
  clearTimeout(timer);
  inflight?.abort();
  timer = setTimeout(goSearch, 250);
});
$('search').addEventListener('submit', async e => {
  e.preventDefault();
  clearTimeout(timer);
  const found = await goSearch();
  if (found?.length === 1) location.hash = `${found[0].type}/${found[0].id}`;
  else $('matches').querySelector('a')?.focus();
});
function goSearch() {
  const q = $('q').value.trim();
  if (!q) { if (state.page === 'search') location.hash = ''; return; }
  // The first letters add a step to the back button; the rest of the typing doesn't.
  history[state.page === 'search' ? 'replaceState' : 'pushState'](null, '', '#q=' + encodeURIComponent(q));
  turn++;
  return search();
}
async function search() {
  const mine = turn, q = $('q').value.trim();
  inflight?.abort();
  inflight = new AbortController();
  if (state.page !== 'search') { fill($('matches'), ''); show('search'); }
  if (!$('matches').children.length) status('Searching…');
  try {
    const found = await searchTitles(q, inflight.signal);
    if (mine !== turn) return;
    status(found.length ? '' : `No movie or show called “${q}”. Check the spelling, or try fewer words.`);
    fill($('matches'), found.map(m => html`<li><a href="#${m.type}/${m.id}">
      <span class="thumb">${picture(m.poster, 'w92', 46, 69)}</span>
      <span><b>${m.name}</b><small>${[m.type === 'tv' ? 'TV show' : 'Movie', m.year].filter(Boolean).join(', ')}</small></span></a></li>`));
    return found;
  } catch (e) { if (mine === turn) { fill($('matches'), ''); fail(e); } }
}
function renderRecent() {
  fill($('recent-list'), settings.recent.map(m => html`<li><a href="#${m.type}/${m.id}" title="${m.name}">${picture(m.poster, 'w185', 92, 138) || html`<span>${m.name}</span>`}<span class="unseen">${m.name}</span></a></li>`));
}

// ---- One title.
async function openTitle(type, id, season) {
  const mine = turn, same = state.title?.type === type && String(state.title.id) === id;
  if (!same) { fill($('matches'), ''); show('loading'); status('Looking it up…'); }
  try {
    const title = await getTitle(type, id);
    const results = season ? await getSeason(id, season) : title.results;
    if (mine !== turn) return;
    Object.assign(state, { title, season, offers: readOffers(results), links: results });
    if (!same) {
      state.text = $('filter').value = '';
      $('q').value = '';
      const { name, year, poster } = title;
      settings.recent = [{ type, id: title.id, name, year, poster }, ...settings.recent.filter(r => r.type !== type || r.id !== title.id)].slice(0, 8);
      save();
    }
    const kinds = new Set(state.offers.map(o => o.kind));
    if (!same || !kinds.has(state.kind)) state.kind = Object.keys(KINDS).find(k => kinds.has(k)) || 'sub';
    status('');
    show('title');
    renderTitle();
    renderAnswer();
    renderListings();
    if (!same) { scrollTo(0, 0); $('name').focus({ preventScroll: true }); }
  } catch (e) { if (mine === turn) { if (!same) show('loading'); fail(e); } }
}
function renderTitle() {
  const t = state.title;
  document.title = t.name + ' – Where to stream';
  $('name').textContent = t.name;
  $('about').textContent = [t.type === 'tv' ? 'TV show' : 'Movie', t.year, ...t.genres.slice(0, 2)].filter(Boolean).join(', ');
  fill($('poster'), picture(t.poster, 'w185', 92, 138));
  $('season-label').hidden = t.seasons.length < 2;
  fill($('season'), [html`<option value="0">Any season</option>`, t.seasons.map(s => html`<option value="${s.number}">${s.name}</option>`)]);
  $('season').value = state.season;
}
$('season').addEventListener('change', e => {
  const s = Number(e.target.value);
  location.hash = `tv/${state.title.id}` + (s ? '/' + s : '');
});

const MILES = new Set(['US', 'GB', 'LR']);
function distance(cc) {
  const far = km(settings.home, cc), inMiles = MILES.has(settings.home);
  if (!far || far === Infinity) return '';
  const n = inMiles ? far / 1.609 : far, round = n < 1000 ? 10 : 100;
  return Math.max(round, Math.round(n / round) * round).toLocaleString('en') + (inMiles ? ' mi' : ' km');
}
const away = cc => { const d = distance(cc); return d && `, about ${d} away`; };
const linkFor = cc => { const l = state.links?.[cc]?.link; return /^https:\/\//.test(l || '') ? l : 'https://www.themoviedb.org/'; };

function renderAnswer() {
  const { home } = settings, mine = mineKeys(), skip = new Set(settings.skip), best = bestOption(state.offers, { home, mine, skip });
  const what = state.season ? 'this season' : 'it';
  let say, more = [];
  if (!best && state.offers.length) {
    say = 'Only in countries you’ve skipped';
    more = ['Every country that has ' + what + ' is on your “not on my VPN” list.'];
  } else if (!best) {
    say = state.season ? 'This season isn’t listed anywhere' : 'Not listed anywhere yet';
    more = ['No country has ' + what + ' to stream, rent or buy right now.'];
  } else {
    const names = best.offers.slice(0, 3).map(o => o.label), on = list.format(names), or = either.format(names);
    const there = inSentence(best.cc), others = best.countries - 1;
    const onMine = state.offers.some(o => mine.has(o.key) && (o.kind === 'sub' || o.kind === 'free'));
    const noneMine = !mine.size ? '' : onMine ? `Your services only have ${what} in countries you’ve skipped.` : `None of your services have ${what} in any country.`;
    say = {
      'mine-home': `It’s on ${on} at home`, 'free-home': `Free at home on ${on}`, 'sub-home': `At home it’s on ${on}`, 'pay-home': 'Rent or buy it at home',
      'mine-away': `Set your VPN to ${there}`, 'free-away': `Free in ${there}`, 'sub-away': `Set your VPN to ${there}`, 'pay-away': `Rent or buy it in ${there}`,
    }[best.type];
    more = {
      'mine-home': ['No VPN needed.', others > 0 && `Your services also have it in ${plural(others, 'other country', 'other countries')}.`],
      'free-home': ['No VPN or subscription needed.'],
      'sub-home': [noneMine],
      'pay-home': [noneMine || 'No subscription service has it in any country.', `At home you can get it from ${or}.`],
      'mine-away': [`It’s on ${on} there${away(best.cc)}.`, others > 0 && `Your services also have it in ${plural(others, 'other country', 'other countries')}.`],
      'free-away': [noneMine, `Set your VPN to ${there} and it’s free on ${or}${away(best.cc)}.`],
      'sub-away': [noneMine, `It’s on ${on} there${away(best.cc)}.`],
      'pay-away': [noneMine, `It’s sold there by ${or}${away(best.cc)}.`],
    }[best.type];
  }
  $('say').textContent = say;
  $('say-more').textContent = more.filter(Boolean).join(' ');
  fill($('say-actions'), [
    best && html`<a class="button" href="${linkFor(best.cc)}" target="_blank" rel="noopener">See the ${cname(best.cc)} listing</a>`,
    best?.type.endsWith('away') && html`<button type="button" class="quiet" data-skip="${best.cc}">Not on my VPN</button>`,
    !mine.size && html`<button type="button" class="quiet" data-do="services">Choose my services</button>`,
  ]);
  fill($('say-skipped'), skip.size > 0 && html`Skipping ${list.format([...skip].map(cname))}. <button type="button" class="link" data-do="unskip">Undo</button>`);
  map?.course(home, best?.cc);
}

// ---- The full list and the map colours, which always show the same thing.
function visible() {
  return filterOffers(state.offers.filter(o => o.kind === state.kind), { scope: settings.scope, mine: mineKeys(), text: state.text });
}
function renderKinds() {
  const mine = mineKeys(), shown = filterOffers(state.offers, { scope: settings.scope, mine });
  const count = k => new Set(shown.filter(o => o.kind === k).map(o => o.cc)).size;
  if (!$('kinds').querySelector('input')) {
    $('kinds').insertAdjacentHTML('beforeend', put(Object.entries(KINDS).map(([k, label]) => html`<label><input type="radio" name="kind" value="${k}"><span>${label} <b></b></span></label>`)));
  }
  for (const input of $('kinds').querySelectorAll('input')) {
    input.checked = input.value === state.kind;
    input.nextElementSibling.querySelector('b').textContent = count(input.value);
  }
}
const logo = (o, size) => html`<span class="logo">${picture(o.logo, 'w92', size, size)}</span>`;
function renderListings() {
  const mine = mineKeys(), offers = visible(), { home } = settings;
  renderKinds();
  document.querySelector(`#scope [value=${settings.scope}]`).checked = true;
  document.querySelector(`#view [value=${settings.view}]`).checked = true;

  const countries = byCountry(offers, { home, mine }), services = byService(offers, { mine });
  $('summary').textContent = offers.length ? `${KINDS[state.kind]}: ${plural(countries.length, 'country', 'countries')}, ${plural(services.length, 'service')}` : '';
  paintMap(countries, mine);

  if (!offers.length) return renderEmpty(mine);
  if (settings.view === 'country') {
    const row = r => html`<li data-cc="${r.cc}">
      <a href="${linkFor(r.cc)}" target="_blank" rel="noopener">${cname(r.cc)}</a>
      <small>${r.cc === home ? 'Home' : settings.skip.includes(r.cc) ? 'Not on VPN' : distance(r.cc)}</small>
      <ul>${r.services.map(s => html`<li class="${mine.has(s.key) ? 'is-mine' : ''}">${logo(s, 24)}${s.label}</li>`)}</ul></li>`;
    const yours = countries.filter(r => r.mine), rest = countries.filter(r => !r.mine);
    fill($('list'), [
      yours.length > 0 && html`<h2>On your services, nearest first</h2><ul class="countries">${yours.map(row)}</ul>`,
      rest.length > 0 && html`<h2>${yours.length || mine.size ? 'On other services' : 'Every country'}, nearest first</h2><ul class="countries">${rest.map(row)}</ul>`,
    ]);
  } else {
    const link = cc => html`<a href="${linkFor(cc)}" target="_blank" rel="noopener" data-cc="${cc}">${cname(cc)}</a> `;
    fill($('list'), html`<ul class="services">${services.map(s => html`<li data-cc="${s.countries.join(' ')}">
      ${logo(s, 44)}<div><h2>${s.label}</h2><small>${plural(s.countries.length, 'country', 'countries')}</small></div>
      <button type="button" class="quiet" data-star="${s.key}" aria-pressed="${s.mine}">${s.mine ? 'My service' : 'Add to mine'}</button>
      <p>${s.countries.slice(0, 14).map(link)}</p>
      ${s.countries.length > 14 && html`<details><summary>${s.countries.length - 14} more countries</summary><p>${s.countries.slice(14).map(link)}</p></details>`}</li>`)}</ul>`);
  }
}
function renderEmpty(mine) {
  const kind = KINDS[state.kind].toLowerCase(), any = state.offers.some(o => o.kind === state.kind);
  const [text, action, label] = !any ? [`No country lists it under ${kind}.`]
    : state.text ? [`Nothing under ${kind} matches “${state.text}”.`, 'clear', 'Clear filter']
      : [settings.scope === 'mine' ? `None of your services list it under ${kind}.` : `No major service lists it under ${kind}.`, 'all', 'Show all services'];
  fill($('list'), html`<p class="empty">${text} ${action && html`<button type="button" class="quiet" data-do="${action}">${label}</button>`}</p>`);
}
function paintMap(countries, mine) {
  if (!map) return;
  map.paint(new Map(countries.map(r => [r.cc, r.mine || !mine.size ? 'mine' : 'other'])));
  $('legend-mine').textContent = mine.size ? 'On your services' : 'Has it';
  $('legend-other').hidden = !mine.size;
  $('map').setAttribute('aria-label', `World map. ${plural(countries.length, 'country', 'countries')} highlighted. The same countries are listed below.`);
}

$('kinds').addEventListener('change', e => { state.kind = e.target.value; renderListings(); });
$('view').addEventListener('change', e => { settings.view = e.target.value; save(); renderListings(); });
$('scope').addEventListener('change', e => {
  settings.scope = e.target.value; save(); renderListings();
  if (settings.scope === 'mine' && !settings.mine.length) openServices();
});
$('filter').addEventListener('input', e => { state.text = e.target.value.trim(); renderListings(); });

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.do === 'services') openServices();
  if (b.dataset.do === 'clear') { state.text = $('filter').value = ''; renderListings(); $('filter').focus(); }
  if (b.dataset.do === 'all') { settings.scope = 'all'; save(); renderListings(); }
  if (b.dataset.skip) {
    settings.skip = [...settings.skip, b.dataset.skip]; save();
    renderAnswer(); renderListings();
    ($('say-actions').querySelector('[data-skip]') || $('name')).focus();
  }
  if (b.dataset.do === 'unskip') { settings.skip = []; save(); renderAnswer(); renderListings(); $('name').focus(); }
  if (b.dataset.star) {
    const s = state.offers.find(o => o.key === b.dataset.star);
    toggleMine({ key: s.key, label: s.label, logo: s.logo });
    renderAnswer(); renderListings();
    $('list').querySelector(`[data-star="${CSS.escape(s.key)}"]`)?.focus();
  }
});
for (const type of ['pointerover', 'focusin']) {
  $('list').addEventListener(type, e => map?.highlight(codesAt(e.target)));
}
for (const type of ['pointerleave', 'focusout']) $('list').addEventListener(type, () => map?.highlight(null));
const codesAt = node => { const row = node.closest('[data-cc]'); return row && new Set(row.dataset.cc.split(' ')); };

// ---- Home and my services.
fill($('home'), Object.keys(HUBS).sort(byName).map(cc => html`<option value="${cc}">${cname(cc)}</option>`));
$('home').value = settings.home;
$('home').addEventListener('change', e => {
  settings.home = e.target.value; save();
  if (state.page === 'title') { renderAnswer(); renderListings(); } else map?.course(settings.home, null);
});

function toggleMine(service) {
  const had = settings.mine.some(s => s.key === service.key);
  settings.mine = had ? settings.mine.filter(s => s.key !== service.key) : [...settings.mine, service];
  save();
  $('mine-count').textContent = settings.mine.length;
}
$('mine-count').textContent = settings.mine.length;

let choices = [];
async function openServices() {
  const merge = lists => { const m = new Map(); for (const s of lists.flat()) if (!m.get(s.key)?.logo) m.set(s.key, s); return [...m.values()]; };
  const here = state.offers.map(({ key: k, label, logo: l }) => ({ key: k, label, logo: l }));
  const start = settings.mine;
  choices = merge([start, MAJORS]);
  $('find-service').value = '';
  renderChoices();
  $('services').showModal();
  try {
    const local = key ? (await getServices(settings.home)).map(p => ({ ...identify(p), logo: p.logo_path })) : [];
    choices = merge([start, local, MAJORS, here]);
    // Services saved by the old version had no logo; pick it up now.
    settings.mine = settings.mine.map(s => ({ ...s, logo: s.logo || choices.find(c => c.key === s.key)?.logo }));
    save();
    renderChoices();
  } catch (e) { if (!e.code) console.error(e); /* the built-in list is still there */ }
}
function renderChoices() {
  const q = plain($('find-service').value), mine = mineKeys();
  const hits = choices.filter(s => !q || wordStart(plain(s.label), q)).slice(0, 80);
  fill($('service-list'), hits.length
    ? hits.map(s => html`<li><label>${logo(s, 32)}<span>${s.label}</span><input type="checkbox" value="${s.key}" ${mine.has(s.key) && new Safe('checked')}></label></li>`)
    : html`<li class="soft">No service by that name in ${inSentence(settings.home)}.</li>`);
}
$('open-services').addEventListener('click', openServices);
$('find-service').addEventListener('input', renderChoices);
$('find-service').addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
$('service-list').addEventListener('change', e => {
  const { key: k, label, logo: l } = choices.find(s => s.key === e.target.value);
  toggleMine({ key: k, label, logo: l });
});
$('services').addEventListener('click', e => { if (e.target === $('services')) $('services').close(); });
$('services').addEventListener('close', () => {
  if (state.page === 'title') { renderAnswer(); renderListings(); }
});

// ---- TMDB key.
function keyError(text) { $('key-error').hidden = !text; $('key-error').textContent = text || ''; }
$('key-form').addEventListener('submit', async e => {
  e.preventDefault();
  const k = $('key').value.trim();
  if (!k) return;
  keyError('');
  try {
    await checkKey(k);
  } catch (error) { return keyError(error.code === 'key' ? 'TMDB didn’t accept that key. Copy it again and make sure you get all of it.' : error.message); }
  key = k; writeKey(k); setKey(k);
  $('key').value = '';
  if (location.hash === '#key') location.hash = ''; else route();
  $('q').focus();
});
$('forget').addEventListener('click', () => { key = ''; writeKey(''); setKey(''); show('setup'); $('key').focus(); });

// ---- Start. The map loads alongside; the page works without it.
route();
createMap($('map'), {
  tip: $('tip'),
  describe(cc) {
    const name = document.createElement('b'), what = document.createElement('span');
    name.textContent = cname(cc);
    const on = state.page === 'title' ? byCountry(visible().filter(o => o.cc === cc), { home: settings.home, mine: mineKeys() })[0]?.services.map(s => s.label) : null;
    what.textContent = state.page !== 'title' ? '' : on ? on.slice(0, 5).join(', ') + (on.length > 5 ? ` and ${on.length - 5} more` : '') : 'Not listed here';
    return { name: cname(cc), tip: [name, what] };
  },
  onPick(cc) {
    if (state.page !== 'title' || cc === '-') return;
    state.text = $('filter').value = cname(cc);
    renderListings();
    $('listings').scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
}).then(m => {
  map = m;
  if (state.page === 'title') { renderAnswer(); renderListings(); } else map.course(settings.home, null);
}).catch(e => { console.error(e); document.querySelector('.chart').hidden = true; });
