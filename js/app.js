// The page: addresses (#tv/123), requests and drawing. What to say and show is worked out in verdict.js and listings.js.
import { HUBS, byName, cname, distance, exactCountry, inSentence, plain, wordStart } from './places.js';
import { MAJORS, identify } from './services.js';
import { KINDS, byCountry, byService, filterOffers, howTo, readOffers } from './listings.js';
import { verdict } from './verdict.js';
import { cleanSettings, openStore } from './settings.js';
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
const icon = name => html`<svg class="i" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const plural = (n, one, many = one + 's') => n.toLocaleString('en') + ' ' + (n === 1 ? one : many);
const list = new Intl.ListFormat('en', { type: 'conjunction' });

// ---- Settings, kept in this browser only.
const store = openStore();
const settings = cleanSettings(store.json('wts'), { mine: store.json('mine'), onlyMine: store.json('onlyMine'), major: store.json('major') });
const save = () => store.set('wts', JSON.stringify(settings));
const mineKeys = () => new Set(settings.mine.map(s => s.key));
let key = store.get('tmdbKey') || '';
let refused = false; // TMDB just turned the saved key down
setKey(key);
if (!store.works) {
  for (const at of ['#setup', '#services .scroll']) document.querySelector(at).insertAdjacentHTML('beforeend', '<p class="soft">This browser is blocking storage, so your key and settings won’t be remembered after you close this tab.</p>');
}

// ---- What is on screen.
// title is whose name is showing; offers, links and season always come from the same finished lookup, or are empty.
const state = { page: 'start', title: null, season: 0, offers: [], links: {}, kind: 'all', text: '', place: null, every: false, type: '', index: new Map() };
let turn = 0; // goes up on every new page, search or key press, so a slow answer can't replace a newer one
let map = null;

function show(page) {
  state.page = document.body.dataset.page = page;
  if (page !== 'search') $('hello').hidden = page === 'title' || page === 'loading'; // while typing, leave it: the box shouldn't jump
  $('search').hidden = !key || refused;
  $('setup').hidden = page !== 'setup';
  $('forget').hidden = !key;
  $('matches').hidden = $('narrow').hidden = page !== 'search';
  if (page !== 'search') $('more').hidden = true;
  $('answer').hidden = page !== 'title' && page !== 'loading';
  $('answer').setAttribute('aria-busy', page === 'loading');
  $('listings').hidden = $('legend').hidden = page !== 'title';
  $('key-close').hidden = !key || refused;
  $('clear').hidden = !$('q').value;
  $('recent').hidden = page !== 'start' || !settings.recent.length;
  if (page !== 'title') { map?.highlight(null); map?.paint(new Map()); map?.course(settings.home, null); }
  if (page !== 'title') document.title = 'Where to Stream';
}
// One line of news under the search box, with a "Try again" button when that could help.
let retry;
function status(text, again) {
  retry = again;
  $('notice').hidden = !text;
  $('status').textContent = text || '';
  $('retry').hidden = !again;
}
$('retry').addEventListener('click', () => retry?.());
let slow;
function busy(on) {
  clearTimeout(slow);
  $('search').setAttribute('aria-busy', on);
  if (on) slow = setTimeout(() => status('Still looking. A VPN can slow this down.'), 4000);
}
function fail(error, again) {
  if (!error.code) console.error(error);
  if (error.code === 'key') { refused = true; show('setup'); keyError(error.message); return; }
  status(error.code ? error.message : 'Something went wrong on this page. Reload it and try again.', error.code && error.code !== 'missing' && again);
}

// ---- Addresses: "#" start, "#q=mob" search ("#q=mob&in=movie" for movies only), "#tv/123" or "#tv/123/2" title and season, "#key" setup.
const decode = s => { try { return decodeURIComponent(s); } catch { return s; } }; // a stray % in the address: use it as it is
function route() {
  const hash = location.hash.slice(1), title = hash.match(/^(tv|movie)\/(\d+)(?:\/(\d+))?$/), query = hash.match(/^q=([^&]*)(?:&in=(movie|tv))?$/);
  turn++;
  checking++;
  clearTimeout(timer);
  refused = false;
  busy(false);
  status('');
  keyError('');
  if ($('services').open) $('services').close();
  if (!key || hash === 'key') return show('setup');
  if (title) return openTitle(title[1], title[2], Number(title[3] || 0));
  if (query ? query[1] : hash.startsWith('q=')) {
    $('q').value = query ? decode(query[1]) : decode(hash.slice(2));
    state.type = query?.[2] || '';
    return search();
  }
  $('q').value = '';
  show('start');
  renderRecent();
  scrollTo(0, view.y || 0);
}

// Each step in the browser's history keeps its own scroll position, filters and loaded pages, so Back returns to them.
history.scrollRestoration = 'manual';
const views = new Map();
let view = {}, clickedAt = null;
function enter() {
  let id = history.state?.view;
  if (!views.has(id)) { id = Math.random(); history.replaceState({ view: id }, ''); views.set(id, {}); }
  view = views.get(id);
}
function leave() {
  Object.assign(view, { y: clickedAt ?? scrollY });
  if (state.page === 'title') Object.assign(view, { kind: state.kind, text: state.text, place: state.place, every: state.every });
  clickedAt = null;
}
// A link to "#" scrolls up before we hear about it, so note the position on the way.
addEventListener('click', e => { if (e.target.closest?.('a[href^="#"]')) { clickedAt = scrollY; setTimeout(() => { clickedAt = null; }, 100); } }, true);

let cameFrom = false; // is there an earlier page of ours to go back to?
addEventListener('hashchange', () => { cameFrom = true; leave(); enter(); route(); });
$('key-close').addEventListener('click', () => { if (cameFrom) history.back(); else location.hash = ''; });

// ---- Search as you type.
$('matches').insertAdjacentHTML('beforebegin', '<fieldset class="seg" id="narrow" hidden><legend class="unseen">Show</legend>' +
  [['', 'All'], ['movie', 'Movies'], ['tv', 'TV shows']].map(([v, label]) => `<label><input type="radio" name="type" value="${v}"><span>${label}</span></label>`).join('') + '</fieldset>');
$('matches').insertAdjacentHTML('afterend', '<button type="button" class="quiet" id="more" hidden></button>');

let timer;
$('q').addEventListener('input', () => {
  const q = $('q').value.trim();
  $('clear').hidden = !$('q').value;
  if (!q && state.page !== 'search') return;
  clearTimeout(timer);
  turn++; // whatever is still loading is for something they no longer want
  if (state.page !== 'search') { leave(); startSearch(); } // answer the first key press at once, before there are results
  timer = setTimeout(goSearch, q ? 180 : 0);
});
$('clear').addEventListener('click', () => { clearTimeout(timer); $('q').value = ''; goSearch(); $('clear').hidden = true; $('q').focus(); });
$('search').addEventListener('submit', async e => {
  e.preventDefault();
  clearTimeout(timer);
  const found = await goSearch();
  if (!found) return;
  if (found.titles.length === 1 && found.pages === 1) location.hash = `${found.titles[0].type}/${found.titles[0].id}`;
  else $('matches').querySelector('a')?.focus();
});
$('narrow').addEventListener('change', e => { clearTimeout(timer); state.type = e.target.value; startSearch(); goSearch(); });
function goSearch() {
  const q = $('q').value.trim();
  if (!q) { if (state.page === 'search') { if (location.hash) location.hash = ''; else route(); } return; }
  // The first letters add a step to the back button; the rest of the typing doesn't.
  if (!location.hash.startsWith('#q=')) { if (state.page !== 'search') leave(); state.type = ''; history.pushState(null, ''); enter(); }
  if (view.q !== q || view.type !== state.type) view.pages = view.y = 0;
  history.replaceState(history.state, '', '#q=' + encodeURIComponent(q) + (state.type && '&in=' + state.type));
  cameFrom = true;
  turn++;
  return search();
}
// Loads as many pages of results as were showing before; that's one, unless they came back to a longer list.
async function search() {
  const mine = turn, q = $('q').value.trim(), { type } = state;
  if (state.page !== 'search') startSearch();
  document.querySelector(`#narrow [value="${type}"]`).checked = true;
  $('more').hidden = true;
  busy(true);
  try {
    const got = await Promise.all(Array.from({ length: view.pages || 1 }, (_, i) => searchTitles(q, { type, page: i + 1 })));
    if (mine !== turn) return;
    busy(false);
    const found = { titles: [], page: got.length, pages: got[0].pages };
    fill($('matches'), '');
    for (const { titles } of got) addMatches(found, titles);
    Object.assign(view, { q, type, pages: found.page });
    if (found.titles.length === 1 && found.pages === 1) prepare(found.titles[0].type, found.titles[0].id); // almost certainly the next click
    status(found.titles.length ? '' : found.pages > 1 ? 'The first results are all people, not titles.' : `No ${{ movie: 'movie', tv: 'TV show' }[type] || 'movie or show'} called “${q}”. Check the spelling, or try fewer words.`);
    offerMore(found, q, type);
    if (view.y) scrollTo(0, view.y);
    return found;
  } catch (e) { if (mine === turn) { busy(false); fill($('matches'), ''); fail(e, search); } }
}
function startSearch() {
  show('search');
  status('');
  fill($('matches'), [1, 2, 3, 4].map(() => html`<li class="ghost" aria-hidden="true"><span class="thumb"></span><span><b></b><small></small></span></li>`));
}
// Adds a page of results under the ones already there. TMDB sometimes repeats a title on the next page.
function addMatches(found, titles) {
  const fresh = titles.filter(m => !found.titles.some(f => f.type === m.type && f.id === m.id));
  found.titles.push(...fresh);
  for (const m of fresh) known.set(m.type + m.id, m);
  $('matches').insertAdjacentHTML('beforeend', put(fresh.map(m => html`<li><a href="#${m.type}/${m.id}">
    <span class="thumb">${picture(m.poster, 'w92', 46, 69)}</span>
    <span><b>${m.name}</b><small>${[m.type === 'tv' ? 'TV show' : 'Movie', m.year].filter(Boolean).join(', ')}</small></span></a></li>`)));
  return fresh;
}
function offerMore(found, q, type) {
  const more = $('more');
  more.hidden = found.page >= found.pages;
  more.textContent = 'Load more';
  more.onclick = async () => {
    const mine = turn;
    more.onclick = null;
    more.textContent = 'Loading…';
    try {
      const { titles } = await searchTitles(q, { type, page: found.page + 1 });
      if (mine !== turn) return;
      view.pages = ++found.page;
      const [first] = addMatches(found, titles);
      status('');
      offerMore(found, q, type);
      if (first) $('matches').querySelector(`a[href="#${first.type}/${first.id}"]`).focus({ preventScroll: true });
    } catch (e) {
      if (mine !== turn) return;
      if (e.code === 'key') return fail(e);
      offerMore(found, q, type);
      more.textContent = 'Couldn’t load more. Try again';
    }
  };
}
// Names and posters already on screen, so a title page can start drawing before its listings arrive.
const known = new Map(settings.recent.map(m => [m.type + m.id, m]));
// Get a title ready before it's chosen: at once when pressed, or when the pointer rests on it.
// One guess at a time, and none for people saving data.
let guessing = false, resting, restingOn = null;
function prepare(type, id) {
  if (guessing || navigator.connection?.saveData) return;
  guessing = true;
  getTitle(type, id).catch(() => {}).finally(() => { guessing = false; });
}
const titleAt = node => node.closest('a')?.hash.match(/^#(tv|movie)\/(\d+)$/);
$('matches').addEventListener('pointerdown', e => { const m = titleAt(e.target); if (m) getTitle(m[1], m[2]).catch(() => {}); });
$('matches').addEventListener('pointerover', e => {
  const a = e.target.closest('a');
  if (a === restingOn) return;
  restingOn = a;
  clearTimeout(resting);
  const m = a && titleAt(a);
  if (m) resting = setTimeout(() => prepare(m[1], m[2]), 150);
});
$('matches').addEventListener('pointerleave', () => { restingOn = null; clearTimeout(resting); });
function renderRecent() {
  fill($('recent-list'), settings.recent.map(m => html`<li><a href="#${m.type}/${m.id}" title="${m.name}">${picture(m.poster, 'w185', 92, 138) || html`<span>${m.name}</span>`}<span class="unseen">${m.name}</span></a></li>`));
}

// ---- One title.
let finished = ''; // the title whose listings were last shown in full
async function openTitle(type, id, season) {
  // Still on the same title, for another season or another try? Then its name, filters and position stay put.
  const mine = turn, same = (state.page === 'title' || state.page === 'loading') && state.title?.type === type && String(state.title.id) === id;
  if (type === 'movie' && season) { season = 0; readdress(`#movie/${id}`); }
  // Nothing from the lookup before stays on screen under this one's name.
  Object.assign(state, { offers: [], links: {}, season, index: new Map() });
  for (const part of ['say', 'say-on', 'say-more', 'say-actions', 'say-skipped']) $(part).textContent = '';
  if (!same) {
    state.title = null;
    finished = '';
    fill($('matches'), '');
    const early = known.get(type + id);
    renderTitle(early ? { genres: [], seasons: [], ...early } : null);
  }
  show('loading');
  if (same) renderTitle(state.title); else scrollTo(0, 0);
  busy(true);
  try {
    const title = await getTitle(type, id);
    if (mine !== turn) return;
    let news = '';
    if (season && !title.seasons.some(s => s.number === season)) {
      news = `${title.name} has no season ${season}, so this is the whole show.`;
      season = 0;
      readdress(`#tv/${id}`);
    }
    Object.assign(state, { title, season });
    renderTitle(title);
    const results = season ? await getSeason(id, season) : title.results;
    if (mine !== turn) return;
    busy(false);
    const first = finished !== type + id;
    if (first) {
      finished = type + id;
      drawn.clear();
      $('q').value = '';
      const { name, year, poster } = title;
      settings.recent = [{ type, id: title.id, name, year, poster }, ...settings.recent.filter(r => r.type !== type || r.id !== title.id)].slice(0, 8);
      save();
    }
    Object.assign(state, { offers: readOffers(results), links: results });
    if (view.kind) Object.assign(state, { kind: view.kind, text: view.text, place: view.place, every: view.every });
    else {
      if (first) Object.assign(state, { text: '', place: null, every: false });
      // A title opens on everything: every service, however it's offered.
      if (first || !state.offers.some(inKind)) state.kind = 'all';
    }
    $('filter').value = state.text;
    status(news);
    show('title');
    renderTitle(title);
    renderAnswer();
    renderListings();
    if (first) $('name').focus({ preventScroll: true });
    if (view.y) scrollTo(0, view.y);
  } catch (e) {
    if (mine !== turn) return;
    busy(false);
    $('answer').setAttribute('aria-busy', false);
    if (state.title) document.title = state.title.name + ' – Where to Stream'; // the show itself loaded; only this season didn't
    else $('answer').hidden = true;
    if (state.title && season && e.code === 'missing') status('TMDB has no listings page for this season. Pick another one above.');
    else fail(e, route);
  }
}
// Correct the address without adding a step to the back button.
const readdress = hash => history.replaceState(history.state, '', hash);
function renderTitle(t) {
  t ||= { name: '', genres: [], seasons: [] };
  if (t.name) document.title = t.name + ' – Where to Stream';
  $('name').textContent = t.name;
  $('about').textContent = [t.type && (t.type === 'tv' ? 'TV show' : 'Movie'), t.year, ...t.genres.slice(0, 2)].filter(Boolean).join(', ');
  fill($('poster'), picture(t.poster, 'w342', 112, 168));
  $('season-label').hidden = t.seasons.length < 2;
  fill($('season'), [html`<option value="0">Any season</option>`, t.seasons.map(s => html`<option value="${s.number}">${s.name}</option>`)]);
  $('season').value = state.season;
}
$('season').addEventListener('change', e => {
  const s = Number(e.target.value);
  location.hash = `tv/${state.title.id}` + (s ? '/' + s : '');
});

const linkFor = cc => { const l = state.links[cc]?.link; return /^https:\/\//.test(l || '') ? l : 'https://www.themoviedb.org/'; };

const answer = () => verdict(state.offers, { home: settings.home, mine: mineKeys(), skip: new Set(settings.skip), season: state.season, scope: settings.scope });
function renderAnswer() {
  const { best, say, more, hidden } = answer();
  $('say').textContent = say;
  fill($('say-on'), best && best.offers.slice(0, 3).map(o => html`<li>${logo(o, 44)}<span><span class="unseen">On </span>${o.label}</span></li>`));
  $('say-more').textContent = more.join(' ');
  fill($('say-actions'), [
    best && html`<a class="button strong" href="${linkFor(best.cc)}" target="_blank" rel="noopener">See the ${cname(best.cc)} listing ${icon('out')}</a>`,
    hidden && html`<button type="button" class="quiet" data-do="reveal">Show it in the list</button>`,
    best?.type.endsWith('away') && html`<button type="button" class="quiet" data-skip="${best.cc}">Not on my VPN</button>`,
    !settings.mine.length && html`<button type="button" class="quiet" data-do="services">Choose my services</button>`,
  ]);
  fill($('say-skipped'), settings.skip.length > 0 && html`Skipping ${list.format(settings.skip.map(cname))}. <button type="button" class="link" data-do="unskip">Undo</button>`);
  map?.course(settings.home, best?.cc);
}

// ---- The full list and the map colours, which always show the same thing.
const TABS = { all: 'All', ...KINDS };
const inKind = o => state.kind === 'all' || o.kind === state.kind;
// Offers from the chosen services, and how many countries each tab has. Typing in the filter doesn't change these.
let scoped = {};
function inScope() {
  const { offers } = state, { scope, mine } = settings;
  if (scoped.offers !== offers || scoped.scope !== scope || scoped.mine !== mine) {
    const shown = filterOffers(offers, { scope, mine: mineKeys() });
    const counts = Object.fromEntries(Object.keys(TABS).map(k => [k, new Set(shown.filter(o => k === 'all' || o.kind === k).map(o => o.cc)).size]));
    scoped = { offers, scope, mine, shown, counts };
  }
  return scoped;
}
function renderKinds() {
  const { counts } = inScope();
  if (!$('kinds').querySelector('input')) {
    $('kinds').insertAdjacentHTML('beforeend', put(Object.entries(TABS).map(([k, label]) => html`<label><input type="radio" name="kind" value="${k}"><span>${label} <b></b></span></label>`)));
  }
  for (const input of $('kinds').querySelectorAll('input')) {
    input.checked = input.value === state.kind;
    input.nextElementSibling.querySelector('b').textContent = counts[input.value];
  }
}
const logo = (o, size) => html`<span class="logo">${picture(o.logo, 'w92', size, size)}</span>`;

// Rows are kept and only redrawn when their content changes, so typing stays quick and an opened row stays open.
const drawn = new Map(); // name → element
function element(name, tag) {
  if (!drawn.has(name)) drawn.set(name, document.createElement(tag));
  return drawn.get(name);
}
function setContent(node, content) {
  const now = put(content);
  if (node.content === now) return;
  const open = [...node.querySelectorAll('details')].map(d => d.open);
  node.innerHTML = node.content = now;
  node.querySelectorAll('details').forEach((d, i) => { d.open = Boolean(open[i]); });
}
function arrange(parent, nodes) {
  const wanted = new Set(nodes);
  for (const n of [...parent.children]) if (!wanted.has(n)) n.remove();
  nodes.forEach((n, i) => { if (parent.children[i] !== n) parent.insertBefore(n, parent.children[i] || null); });
}
function rows(name, className, items) {
  const ul = element('ul ' + name, 'ul');
  ul.className = className;
  arrange(ul, items.map(({ id, codes, content }) => {
    const li = element('li ' + id, 'li');
    li.dataset.cc = codes;
    setContent(li, content);
    return li;
  }));
  return ul;
}
function heading(name, className, text) {
  const h = element('h3 ' + name, 'h3');
  h.className = className;
  h.textContent = text;
  return h;
}

const LONG_TAIL = 8; // services that are only abroad, before the "Show more" button
function renderListings() {
  const mine = mineKeys(), { home } = settings;
  const offers = filterOffers(inScope().shown.filter(inKind), { text: state.text, place: state.place });
  const countries = byCountry(offers, { home, mine });
  state.index = new Map(countries.map(r => [r.cc, r]));
  $('listings-h').textContent = 'Where to watch ' + state.title.name;
  renderKinds();
  document.querySelector(`#scope [value=${settings.scope}]`).checked = true;
  document.querySelector(`#view [value=${settings.view}]`).checked = true;
  $('summary').textContent = offers.length ? `${state.kind === 'all' ? '' : KINDS[state.kind] + ': '}${plural(countries.length, 'country', 'countries')}, ${plural(new Set(offers.map(o => o.key)).size, 'service')}` : '';
  paintMap(countries, mine);

  if (!offers.length) renderEmpty();
  else if (settings.view === 'country') {
    const row = r => ({ id: r.cc, codes: r.cc, content: html`
      <a href="${linkFor(r.cc)}" target="_blank" rel="noopener">${cname(r.cc)}</a>
      <small>${r.cc === home ? 'Home' : settings.skip.includes(r.cc) ? 'Not on VPN' : distance(home, r.cc)}</small>
      <ul>${r.services.map(s => html`<li class="${mine.has(s.key) ? 'is-mine' : ''}">${logo(s, 28)}<span>${s.label}${state.kind === 'all' && html` <small>${howTo(s.kinds)}</small>`}</span></li>`)}</ul>` });
    const yours = countries.filter(r => r.mine), rest = countries.filter(r => !r.mine);
    arrange($('list'), [
      ...(yours.length ? [heading('mine', 'k-mine', 'On your services, nearest first'), rows('mine', 'countries', yours.map(row))] : []),
      ...(rest.length ? [heading('rest', mine.size ? 'k-other' : 'k-mine', (mine.size ? 'On other services' : 'Every country') + ', nearest first'), rows('rest', 'countries', rest.map(row))] : []),
    ]);
  } else {
    const link = cc => html`<a class="${cc === home ? 'home' : ''}" href="${linkFor(cc)}" target="_blank" rel="noopener" data-cc="${cc}">${cname(cc)}</a> `;
    const places = (g, named) => {
      const cut = g.countries.length > 16 ? 14 : g.countries.length; // no button just to show one or two more
      return html`<p>${named && html`<b>${g.how}</b> `}${g.countries.slice(0, cut).map(link)}</p>
        ${g.countries.length > cut && html`<details><summary><span class="more">Show ${g.countries.length - cut} more</span><span class="less">Show fewer</span></summary><p>${g.countries.slice(cut).map(link)}</p></details>`}`;
    };
    const row = s => ({ id: s.key, codes: s.countries.join(' '), content: html`
      ${logo(s, 44)}<div><h4>${s.label}</h4><small>${state.kind === 'all' && s.groups.length === 1 && s.groups[0].how + ', '}${plural(s.countries.length, 'country', 'countries')}</small></div>
      <button type="button" class="quiet" data-star="${s.key}" aria-pressed="${s.mine}">${s.mine && icon('check')}${s.mine ? 'My service' : 'Add to mine'}</button>
      <div class="places">${s.groups.map(g => places(g, s.groups.length > 1))}</div>` });
    const services = byService(offers, { mine, home }), narrowed = state.text || state.place;
    // A filter can hide the very countries these headings are about, so a filtered list goes without them.
    if (narrowed) arrange($('list'), [rows('services', 'services', services.map(row))]);
    else {
      const here = inSentence(home), part = name => services.filter(s => s.section === name), away = part('away');
      const cut = !state.every && away.length > LONG_TAIL + 2;
      const titles = { mine: 'On your services', home: part('mine').length ? `On other services in ${here}` : `In ${here}`, away: 'Only in other countries' };
      const block = (name, items) => (items.length ? [heading(name, name === 'mine' || !mine.size ? 'k-mine' : 'k-other', titles[name]), rows(name + '-services', 'services', items.map(row))] : []);
      const more = element('p every', 'p');
      setContent(more, html`<button type="button" class="quiet" data-do="every">Show ${away.length - LONG_TAIL} more services</button>`);
      arrange($('list'), [...block('mine', part('mine')), ...block('home', part('home')), ...block('away', cut ? away.slice(0, LONG_TAIL) : away), ...(cut ? [more] : [])]);
    }
  }
  if (pointedAt && !pointedAt.isConnected) pointAt(null);
}
function renderEmpty() {
  const listed = state.offers.filter(inKind), under = state.kind === 'all' ? '' : ` under ${KINDS[state.kind].toLowerCase()}`;
  const cc = state.place || exactCountry(state.text), there = cc ? ` in ${inSentence(cc)}` : '';
  const [text, action, label] = !listed.length ? [`No country lists it${under}.`]
    // Something is there, but not on the services being shown.
    : filterOffers(listed, { text: state.text, place: state.place }).length ? [settings.scope === 'mine' ? `None of your services list it${under}${there}.` : `No major service lists it${under}${there}.`, 'all', 'Show all services']
      : [cc ? `Not listed${under}${there}.` : `Nothing${under} matches “${state.text}”.`, 'clear', 'Clear filter'];
  const p = element('p empty', 'p');
  p.className = 'empty';
  setContent(p, html`${text} ${action && html`<button type="button" class="quiet" data-do="${action}">${label}</button>`}`);
  arrange($('list'), [p]);
}
function paintMap(countries, mine) {
  if (!map) return;
  map.paint(new Map(countries.map(r => [r.cc, r.mine || !mine.size ? 'mine' : 'other'])));
  $('legend-mine').textContent = mine.size ? 'On your services' : 'Has it';
  $('legend-other').hidden = !mine.size;
  $('map').setAttribute('aria-label', `World map. ${plural(countries.length, 'country', 'countries')} highlighted. The same countries are in the list.`);
}

// On a phone the filters start folded away, so the list itself comes first.
const showTools = on => $('tune').setAttribute('aria-expanded', on);
$('tune').addEventListener('click', () => showTools($('tune').getAttribute('aria-expanded') !== 'true'));
$('kinds').addEventListener('change', e => { state.kind = e.target.value; renderListings(); });
$('view').addEventListener('change', e => { settings.view = e.target.value; save(); renderListings(); });
$('scope').addEventListener('change', e => {
  setScope(e.target.value);
  if (settings.scope === 'mine' && !settings.mine.length) openServices();
});
let settling;
$('filter').addEventListener('input', e => {
  const text = state.text = e.target.value.trim(), q = plain(text);
  state.place = null;
  clearTimeout(settling);
  // "ne" is Niger, but also the start of "Netflix": wait a moment before emptying the list for it. "NE" is plainly the country.
  const unsure = q.length === 2 && text !== text.toUpperCase() && exactCountry(q) && state.offers.some(o => wordStart(o.find, q));
  if (unsure) settling = setTimeout(() => { if (state.page === 'title') renderListings(); }, 400);
  else renderListings();
});
function setScope(scope) { settings.scope = scope; save(); renderAnswer(); renderListings(); }
// Narrow the list to one country and bring it into view.
function showCountry(cc) {
  state.place = cc;
  state.text = $('filter').value = cname(cc);
  showTools(true); // on a phone, the filter that's now on would otherwise be out of sight
  renderListings();
  $('listings').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.do === 'services') openServices();
  if (b.dataset.do === 'clear') { state.text = $('filter').value = ''; state.place = null; renderListings(); $('filter').focus(); }
  if (b.dataset.do === 'all') setScope('all');
  if (b.dataset.do === 'every') {
    const shown = $('list').querySelectorAll('.services > li').length;
    state.every = true;
    renderListings();
    $('list').querySelectorAll('.services > li')[shown].querySelector('a').focus(); // this button is gone now
  }
  if (b.dataset.do === 'reveal') {
    const { best } = answer();
    state.kind = 'all';
    setScope('all');
    showCountry(best.cc);
    $('kinds').querySelector(':checked').focus({ preventScroll: true }); // this button is gone now
  }
  if (b.dataset.do === 'reload-services') loadChoices();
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
// Pointing at a row lights up its countries on the map.
let pointedAt = null;
function pointAt(row) {
  if (row === pointedAt) return;
  pointedAt = row;
  map?.highlight(row && new Set(row.dataset.cc.split(' ')));
}
for (const type of ['pointerover', 'focusin']) $('list').addEventListener(type, e => pointAt(e.target.closest('[data-cc]')));
for (const type of ['pointerleave', 'focusout']) $('list').addEventListener(type, () => pointAt(null));

// ---- Your setup: home country, services, and countries the VPN doesn't have.
fill($('home'), Object.keys(HUBS).sort(byName).map(cc => html`<option value="${cc}">${cname(cc)}</option>`));
$('home').value = settings.home;
$('home').addEventListener('change', e => { settings.home = e.target.value; save(); renderYou(); startChoices(); });

// The button in the header: home country and the services themselves.
function renderYou() {
  const n = settings.mine.length, some = settings.mine.filter(s => s.logo).slice(0, 3);
  fill($('open-services'), html`${icon('home')}<span class="unseen">Your setup: </span><span class="where">${cname(settings.home)}</span>
    <span class="stack">${some.map(s => logo(s, 26))}${n > 0 && html`<b>${n}<span class="unseen"> ${n === 1 ? 'service' : 'services'}</span></b>`}${!n && html`<b class="add">Add services</b>`}</span>`);
  $('open-services').dataset.count = n;
}
renderYou();

function toggleMine(service) {
  const had = settings.mine.some(s => s.key === service.key);
  settings.mine = had ? settings.mine.filter(s => s.key !== service.key) : [...settings.mine, service];
  save();
  renderYou();
}

let choices = [], pinned = [], loading = 0;
function openServices() {
  $('find-service').value = '';
  $('home').value = settings.home;
  renderSkipped();
  startChoices();
  if (!$('services').open) $('services').showModal();
  $('services').querySelector('.scroll').scrollTop = 0;
}
// Yours stay at the top, and don't jump about while you tick. Nothing carries over from the country before.
function startChoices() {
  pinned = settings.mine;
  choices = mergeServices(pinned, MAJORS);
  renderChoices();
  loadChoices();
}
function mergeServices(...lists) {
  const all = new Map();
  for (const { key: k, label, logo: l, find = plain(label) } of lists.flat()) {
    const s = all.get(k);
    if (s) all.set(k, { ...s, logo: s.logo || l, find: s.find + ' ' + find });
    else all.set(k, { key: k, label, logo: l, find });
  }
  return [...all.values()];
}
// TMDB lists services for TV and for movies separately. Each is shown when it arrives, so one failing doesn't cost the other.
async function loadChoices() {
  const mine = ++loading, { home } = settings, local = [];
  const note = $('services-note');
  note.hidden = true;
  if (!key) return;
  let failed = false;
  await Promise.all(['tv', 'movie'].map(async type => {
    try {
      const services = await getServices(home, type);
      if (mine !== loading) return;
      local.push(...services.filter(p => typeof p.provider_name === 'string').map(p => ({ ...identify(p), logo: p.logo_path, rank: p.rank })));
      local.sort((a, b) => a.rank - b.rank);
      choices = mergeServices(pinned, local, MAJORS, state.offers);
      // Services saved by the old version had no logo; pick it up now.
      if (settings.mine.some(s => !s.logo)) {
        settings.mine = settings.mine.map(s => ({ ...s, logo: s.logo || choices.find(c => c.key === s.key)?.logo }));
        save();
        renderYou();
      }
      renderChoices();
    } catch (e) { failed = true; if (!e.code) console.error(e); /* the built-in list is still there */ }
  }));
  if (mine !== loading || !failed) return;
  fill(note, html`Some services in ${inSentence(home)} couldn’t be loaded. <button type="button" class="link" data-do="reload-services">Try again</button>`);
  note.hidden = false;
}
$('service-list').insertAdjacentHTML('beforebegin', '<p class="soft" id="services-note" role="status" hidden></p>');
function renderChoices() {
  const q = plain($('find-service').value), mine = mineKeys();
  const hits = choices.filter(s => !q || wordStart(s.find, q)).slice(0, 80);
  fill($('service-list'), hits.length
    ? hits.map(s => html`<li><label><input type="checkbox" value="${s.key}" ${mine.has(s.key) && new Safe('checked')}>${logo(s, 40)}<span>${s.label}</span>${icon('check')}</label></li>`)
    : html`<li class="none soft">No service by that name in ${inSentence(settings.home)}.</li>`);
}
function renderSkipped() {
  $('skipped').hidden = !settings.skip.length;
  fill($('skipped-list'), settings.skip.map(cc => html`<li><button type="button" class="quiet" data-allow="${cc}" aria-label="Stop skipping ${cname(cc)}">${cname(cc)}${icon('x')}</button></li>`));
}
$('skipped-list').addEventListener('click', e => {
  const cc = e.target.closest('[data-allow]')?.dataset.allow;
  if (cc) { settings.skip = settings.skip.filter(s => s !== cc); save(); renderSkipped(); $('services-h').focus(); }
});
$('open-services').addEventListener('click', openServices);
$('find-service').addEventListener('input', renderChoices);
$('service-list').addEventListener('change', e => {
  const { key: k, label, logo: l } = choices.find(s => s.key === e.target.value);
  toggleMine({ key: k, label, logo: l });
});
// Closes with the X, Done, Escape, a tap outside, or the phone's back button.
$('services').addEventListener('click', e => { if (e.target === $('services') || e.target.closest('[data-close]')) $('services').close(); });
$('services').addEventListener('close', () => {
  if (state.page === 'title') { renderAnswer(); renderListings(); } else map?.course(settings.home, null);
});

// ---- TMDB key.
function keyError(text) { $('key-error').hidden = !text; $('key-error').textContent = text || ''; }
let checking = 0; // goes up when a check is replaced or called off, so only the latest may save a key
function useKey(k) { key = k; refused = false; store.set('tmdbKey', k); setKey(k); $('key').value = ''; keyError(''); }
$('key-form').addEventListener('submit', async e => {
  e.preventDefault();
  const k = $('key').value.trim(), mine = ++checking;
  if (!k) return;
  keyError('');
  try {
    await checkKey(k);
    if (mine !== checking) return;
  } catch (error) {
    if (mine === checking) keyError(error.code === 'key' ? 'TMDB didn’t accept that key. Copy it again and make sure you get all of it.' : error.message);
    return;
  }
  useKey(k);
  if (location.hash === '#key') location.hash = ''; else route();
  $('q').focus();
});
$('forget').addEventListener('click', () => { checking++; turn++; clearTimeout(timer); useKey(''); show('setup'); $('key').focus(); });

// ---- Start. The map loads alongside; the page works without it.
enter();
route();
createMap($('map'), $('sea'), {
  tip: $('tip'),
  describe(cc) {
    const name = document.createElement('b'), what = document.createElement('span');
    name.textContent = cname(cc);
    const on = state.index.get(cc)?.services.map(s => s.label);
    what.textContent = state.page !== 'title' ? '' : on ? on.slice(0, 5).join(', ') + (on.length > 5 ? ` and ${on.length - 5} more` : '') : 'Not listed here';
    return { name: cname(cc), tip: [name, what] };
  },
  onPick(cc) { if (state.page === 'title' && cc !== '-') showCountry(cc); },
}).then(m => {
  map = m;
  if (state.page === 'title') { renderAnswer(); renderListings(); } else map.course(settings.home, null);
}).catch(e => { console.error(e); document.querySelector('.chart').hidden = true; });
