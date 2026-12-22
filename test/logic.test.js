import test from 'node:test';
import assert from 'node:assert/strict';
import { MAJORS, identify, migrateMine } from '../js/services.js';
import { cname, distance, exactCountry, inSentence, matchCountries, km, guessHome, HUBS } from '../js/places.js';
import { readOffers, filterOffers, byCountry, byService, bestOption, howTo } from '../js/listings.js';
import { verdict } from '../js/verdict.js';

const p = (provider_id, provider_name) => ({ provider_id, provider_name, logo_path: '/' + provider_id + '.jpg' });
const NETFLIX = p(8, 'Netflix'), NETFLIX_ADS = p(1796, 'Netflix Standard with Ads');
const PRIME_US = p(9, 'Amazon Prime Video'), PRIME = p(119, 'Amazon Prime Video');
const IPLAYER = p(38, 'BBC iPlayer'), STAN = p(21, 'Stan'), NEON = p(273, 'Neon TV');
const APPLE_SUB = p(350, 'Apple TV'), APPLE_STORE = p(2, 'Apple TV Store');
const where = (cc, extra) => ({ [cc]: { link: 'https://www.themoviedb.org/tv/1/watch?locale=' + cc, ...extra } });

test('one service under several TMDB ids and tiers becomes one service', () => {
  assert.equal(identify(PRIME_US).key, identify(PRIME).key);
  assert.equal(identify(NETFLIX).key, identify(NETFLIX_ADS).key);
  assert.equal(identify(p(531, 'Paramount Plus')).key, identify(p(2303, 'Paramount Plus Premium')).key);
  assert.equal(identify(p(384, 'HBO Max')).key, identify(p(1899, 'Max')).key);
  assert.equal(identify(p(386, 'Peacock Premium')).key, identify(p(387, 'Peacock Premium Plus')).key);
});

test('a store is not confused with a subscription from the same company', () => {
  assert.notEqual(identify(APPLE_SUB).key, identify(APPLE_STORE).key);
  assert.equal(identify(p(2, 'Apple TV')).key, identify(APPLE_STORE).key);
  assert.equal(identify(p(350, 'Apple TV Plus')).key, identify(APPLE_SUB).key);
  assert.notEqual(identify(p(10, 'Amazon Video')).key, identify(PRIME).key);
});

test('an add-on channel stays separate from the service itself', () => {
  const direct = identify(p(531, 'Paramount Plus')), addon = identify(p(582, 'Paramount+ Amazon Channel'));
  assert.notEqual(direct.key, addon.key);
  assert.match(addon.label, /Paramount\+ via Prime Video/);
  assert.equal(identify(p(1, 'Paramount Plus Apple TV Channel ')).label, 'Paramount+ via Apple TV');
});

test('look-alike names are not swallowed', () => {
  assert.notEqual(identify(p(1, 'Maxdome')).key, 'hbo-max');
  assert.notEqual(identify(p(2077, 'Pakistan TV')).key, 'stan');
  assert.notEqual(identify(p(483, 'MAX Stream')).key, 'hbo-max'); // an Indonesian service
  assert.notEqual(identify(p(2284, 'HBO Max on U-Next')).key, 'hbo-max');
  assert.equal(identify(p(122, 'Hotstar')).key, identify(p(2336, 'JioHotstar')).key);
  assert.notEqual(identify(p(1, 'Disney Plus Hotstar')).key, identify(p(337, 'Disney Plus')).key);
});

test('major covers the free broadcasters, not tiny local services', () => {
  assert.ok(identify(IPLAYER).major);
  for (const name of ['SBS On Demand', '10', '5', 'RTL+', 'TF1+', 'Movistar Plus+', 'Rakuten Viki', 'Rai Play']) assert.ok(identify(p(4000, name)).major, name);
  assert.ok(!identify(p(999, 'Tiny Local Cinema Online')).major);
});

test('services starred on the old site carry over', () => {
  const keys = migrateMine(['netflix', 'amazon prime video', 'apple tv plus', 'stan', 'some local thing', 'netflix']).map(s => s.key);
  assert.deepEqual(keys, ['netflix', 'prime-video', 'apple-tv', 'stan', 'some local thing']);
  assert.deepEqual(migrateMine('junk'), []);
});

test('country search understands what people type', () => {
  assert.deepEqual([...matchCountries('uk')], ['GB']);
  assert.deepEqual([...matchCountries('usa')], ['US']);
  assert.deepEqual([...matchCountries('us')], ['US']);
  assert.deepEqual([...matchCountries('uae')], ['AE']);
  assert.ok(matchCountries('korea').has('KR'));
  assert.ok(matchCountries('turkey').has('TR'));
  assert.ok(matchCountries('new z').has('NZ'));
  assert.ok(!matchCountries('stan').has('PK'));
  assert.equal(matchCountries('').size, 0);
});

test('names, sentences and distances', () => {
  assert.equal(cname('HK'), 'Hong Kong');
  assert.equal(inSentence('US'), 'the United States');
  assert.equal(inSentence('NZ'), 'New Zealand');
  assert.ok(Math.abs(km('AU', 'NZ') - 2150) < 120);
  assert.equal(km('AU', 'AU'), 0);
  assert.equal(km('AU', 'ZZ'), Infinity);
  for (const [cc, [lat, lng]] of Object.entries(HUBS)) {
    assert.match(cc, /^[A-Z]{2}$/);
    assert.ok(Math.abs(lat) <= 78 && Math.abs(lng) <= 180, cc);
  }
});

test('home comes from the time zone first, then the language', () => {
  assert.equal(guessHome('Australia/Sydney', ['en-US']), 'AU');
  assert.equal(guessHome('Etc/Unknown', ['zh-Hant-TW']), 'TW');
  assert.equal(guessHome('Etc/Unknown', ['en']), 'US');
});

const results = {
  ...where('AU', { flatrate: [STAN], buy: [APPLE_STORE], rent: [APPLE_STORE] }),
  ...where('NZ', { flatrate: [NEON, NETFLIX, NETFLIX_ADS] }),
  ...where('GB', { free: [IPLAYER], flatrate: [NETFLIX] }),
  ...where('US', { flatrate: [PRIME_US], ads: [p(2100, 'Amazon Prime Video with Ads'), p(73, 'Tubi TV')] }),
};

test('offers are de-duplicated and sorted into the right kind', () => {
  const offers = readOffers(results);
  assert.equal(offers.filter(o => o.cc === 'NZ' && o.key === 'netflix').length, 1);
  assert.deepEqual(offers.filter(o => o.cc === 'US' && o.kind === 'sub').map(o => o.key), ['prime-video']);
  assert.deepEqual(offers.filter(o => o.cc === 'US' && o.kind === 'free').map(o => o.key), ['tubi']);
  assert.deepEqual(readOffers(undefined), []);
});

test('scope and text filters', () => {
  const offers = readOffers(results), mine = new Set(['netflix']);
  assert.deepEqual([...new Set(filterOffers(offers, { scope: 'mine', mine }).map(o => o.key))], ['netflix']);
  assert.ok(filterOffers(offers, { scope: 'all', mine }).length >= filterOffers(offers, { scope: 'major', mine }).length);
  const uk = filterOffers(offers, { scope: 'all', mine, text: 'uk' });
  assert.deepEqual([...new Set(uk.map(o => o.cc))], ['GB']);
  assert.deepEqual([...new Set(filterOffers(offers, { scope: 'all', mine, text: 'netf' }).map(o => o.cc))].sort(), ['GB', 'NZ']);
});

test('a service you pay for is never hidden by "major"', () => {
  const offers = readOffers(where('NZ', { flatrate: [p(5555, 'Tiny Local Cinema Online')] }));
  const { key } = offers[0];
  assert.equal(filterOffers(offers, { scope: 'major', mine: new Set() }).length, 0);
  assert.equal(filterOffers(offers, { scope: 'major', mine: new Set([key]) }).length, 1);
});

test('an add-on channel is only "major" where the service itself is missing', () => {
  const offers = readOffers({
    ...where('GB', { flatrate: [p(531, 'Paramount Plus'), p(582, 'Paramount+ Amazon Channel')] }),
    ...where('BE', { flatrate: [p(582, 'Paramount+ Amazon Channel')] }),
  });
  assert.deepEqual(filterOffers(offers, { scope: 'major', mine: new Set() }).map(o => o.cc + ' ' + o.label), ['GB Paramount+', 'BE Paramount+ via Prime Video']);
  assert.equal(filterOffers(offers, { scope: 'all', mine: new Set() }).length, 3);
});

test('countries: yours first, then nearest', () => {
  const rows = byCountry(readOffers(results).filter(o => o.kind === 'sub'), { home: 'AU', mine: new Set(['netflix']) });
  assert.deepEqual(rows.map(r => r.cc), ['NZ', 'GB', 'AU', 'US']);
  assert.equal(rows[0].services[0].key, 'netflix');
  assert.deepEqual(rows.map(r => r.mine), [true, true, false, false]);
});

test('services: widest reach first', () => {
  const rows = byService(readOffers(results).filter(o => o.kind === 'sub'), { mine: new Set(['stan']) });
  assert.equal(rows[0].key, 'stan');
  assert.equal(rows[1].key, 'netflix');
  assert.equal(rows[1].countries.length, 2);
});

test('best option: a skipped country is passed over, overseas territories come last', () => {
  const everywhere = readOffers({ ...where('PF', { flatrate: [NETFLIX] }), ...where('NZ', { flatrate: [NETFLIX] }), ...where('JP', { flatrate: [NETFLIX] }) });
  const best = (home, offers, ...skip) => bestOption(offers, { home, mine: new Set(['netflix']), skip: new Set(skip) })?.cc;
  assert.equal(best('AU', everywhere), 'NZ');
  assert.equal(best('AU', everywhere, 'NZ'), 'JP');
  assert.equal(best('AU', everywhere, 'NZ', 'JP'), 'PF');
  assert.equal(best('AU', everywhere, 'NZ', 'JP', 'PF'), undefined);
  assert.equal(best('NZ', everywhere, 'NZ'), 'NZ', 'home needs no VPN');
});

test('best option does not repeat a service with its add-on channels', () => {
  const offers = readOffers(where('AU', { flatrate: [p(531, 'Paramount Plus'), p(582, 'Paramount+ Amazon Channel')] }));
  assert.deepEqual(bestOption(offers, { home: 'AU', mine: new Set() }).offers.map(o => o.label), ['Paramount+']);
  const [addon] = offers.filter(o => o.key.includes('@'));
  assert.deepEqual(bestOption(offers, { home: 'AU', mine: new Set([addon.key]) }).offers.map(o => o.key), [addon.key]);
});

test('best option', () => {
  const offers = readOffers(results);
  const best = (home, ...mine) => { const b = bestOption(offers, { home, mine: new Set(mine) }); return b && [b.type, b.cc, b.offers.map(o => o.key).join()]; };
  assert.deepEqual(best('AU', 'stan'), ['mine-home', 'AU', 'stan']);
  assert.deepEqual(best('GB', 'prime-video'), ['free-home', 'GB', 'bbc-iplayer']);
  assert.deepEqual(best('AU', 'netflix'), ['mine-away', 'NZ', 'netflix']);
  assert.deepEqual(best('AU', 'mubi'), ['free-away', 'US', 'tubi']);
  assert.deepEqual(best('AU'), ['sub-home', 'AU', 'stan']);
  assert.deepEqual(best('FR'), ['free-away', 'GB', 'bbc-iplayer']);
  assert.equal(bestOption([], { home: 'AU', mine: new Set() }), null);
  const rentOnly = readOffers(where('AU', { rent: [APPLE_STORE] }));
  assert.equal(bestOption(rentOnly, { home: 'AU', mine: new Set() }).type, 'pay-home');
});

test('an exact country code, nickname or name means only that country', () => {
  assert.equal(exactCountry('PL'), 'PL');
  assert.equal(exactCountry('uk'), 'GB');
  assert.equal(exactCountry('Côte d’Ivoire'), 'CI');
  assert.equal(exactCountry('netflix'), null);
  assert.equal(exactCountry(''), null);
  const offers = readOffers({ ...where('PL', { flatrate: [NETFLIX] }), ...where('FR', { flatrate: [p(337, 'Disney Plus')] }) });
  assert.deepEqual(filterOffers(offers, { text: 'PL' }).map(o => o.cc), ['PL'], '“Plus” starts with PL too');
  assert.deepEqual(filterOffers(offers, { text: 'plus' }).map(o => o.cc), ['FR']);
  assert.deepEqual(filterOffers(offers, { text: 'whatever', place: 'FR' }).map(o => o.cc), ['FR'], 'a map click names the country directly');
});

test('every built-in service recognises its own name', () => {
  for (const { label, key } of MAJORS) assert.equal(identify(p(0, label)).key, key, label);
  for (const old of ['My5', '5', 'Channel 5']) assert.equal(identify(p(0, old)).key, 'channel-5', old);
});

test('a service can be found by the name TMDB gives it as well as ours', () => {
  const offers = readOffers(where('GB', { flatrate: [PRIME, NETFLIX, NETFLIX_ADS] }));
  assert.deepEqual(filterOffers(offers, { text: 'Amazon' }).map(o => o.label), ['Prime Video']);
  assert.deepEqual(filterOffers(offers, { text: 'Prime' }).map(o => o.label), ['Prime Video']);
  assert.deepEqual(filterOffers(offers, { text: 'netflix standard' }).map(o => o.label), ['Netflix'], 'names of merged tiers count');
});

test('damaged entries are skipped, not fatal', () => {
  const offers = readOffers({ AU: null, NZ: 'x', US: { flatrate: [null, {}, { provider_id: 1, provider_name: 7 }, NETFLIX], rent: 'no' } });
  assert.deepEqual(offers.map(o => o.cc + o.key), ['USnetflix']);
});

test('distances read naturally', () => {
  assert.equal(distance('AU', 'AU'), '');
  assert.match(distance('AU', 'NZ'), /^2,\d00 km$/);
  assert.match(distance('US', 'CA'), / mi$/);
  assert.equal(distance('AU', 'ZZ'), '');
});

const RENT = { rent: [APPLE_STORE] }, BUY = { buy: [APPLE_STORE] };
const say = (results, options) => { const v = verdict(readOffers(results), { home: 'US', mine: new Set(), scope: 'all', ...options }); return { ...v, more: v.more.join(' ') }; };

test('the headline says rent, buy, or both, whichever is true', () => {
  assert.equal(say(where('US', RENT)).say, 'Rent it at home');
  assert.equal(say(where('US', BUY)).say, 'Buy it at home');
  assert.equal(say(where('US', { ...RENT, ...BUY })).say, 'Rent or buy it at home');
  assert.equal(say(where('GB', RENT)).say, 'Rent it in the United Kingdom');
});

test('skipping a country never becomes a claim that nobody has it', () => {
  const results = { ...where('US', BUY), ...where('GB', { flatrate: [NETFLIX] }) };
  const skipped = say(results, { skip: new Set(['GB']) });
  assert.equal(skipped.say, 'Buy it at home');
  assert.match(skipped.more, /only have it in countries you’ve skipped/);
  assert.match(say(where('US', BUY)).more, /No streaming service has it in any country/);
  assert.match(say(results, { skip: new Set(['GB']), mine: new Set(['netflix']) }).more, /Your services only have it in countries you’ve skipped/);
  assert.equal(say(where('GB', RENT), { skip: new Set(['GB']) }).say, 'Only in countries you’ve skipped');
});

test('a saved store that rents it is not described as not having it', () => {
  const { more } = say(where('US', RENT), { mine: new Set(['apple-store']) });
  assert.doesNotMatch(more, /None of your services/);
});

test('other countries are counted, and skipped ones are left out openly', () => {
  const results = Object.assign({}, ...['US', 'CA', 'GB', 'AU'].map(cc => where(cc, { flatrate: [NETFLIX] })));
  const mine = new Set(['netflix']);
  assert.match(say(results, { mine }).more, /also have it in 3 other countries\./);
  assert.match(say(results, { mine, skip: new Set(['AU']) }).more, /also have it in 2 other countries you haven’t skipped\./);
});

test('the answer says when the list below leaves it out', () => {
  const tiny = where('US', { flatrate: [p(5555, 'Tiny Local Cinema Online')] });
  assert.equal(say(tiny, { scope: 'all' }).hidden, false);
  assert.equal(say(tiny, { scope: 'major' }).hidden, true);
  assert.match(say(tiny, { scope: 'major' }).more, /major services/);
  assert.equal(say(tiny, { scope: 'mine' }).hidden, true);
  assert.equal(say(where('US', { flatrate: [NETFLIX] }), { scope: 'major' }).hidden, false);
});

test('nothing listed is a plain statement about the countries checked', () => {
  assert.equal(say({}).say, 'No listings found');
  assert.equal(say({}).best, null);
  assert.equal(say({}, { season: 2 }).say, 'No listings found for this season');
});

test('each service lists every country that has it and how, home first', () => {
  const results = {
    ...where('US', { flatrate: [NETFLIX], rent: [APPLE_STORE], buy: [APPLE_STORE] }), ...where('AU', { flatrate: [NETFLIX], buy: [APPLE_STORE] }),
    ...where('GB', { ads: [p(300, 'Pluto TV')], buy: [APPLE_STORE] }), ...where('FR', { flatrate: [STAN] }), ...where('DE', { flatrate: [STAN] }),
  };
  const rows = byService(readOffers(results), { mine: new Set(['stan']), home: 'AU' });
  assert.deepEqual(rows.map(r => [r.key, r.section]), [['stan', 'mine'], ['netflix', 'home'], ['apple-store', 'home'], ['pluto', 'away']]);
  const free = byService(readOffers(where('AU', { flatrate: [NETFLIX], ads: [p(82, '10')] })), { mine: new Set(), home: 'AU' });
  assert.deepEqual(free.map(r => r.label), ['10 Play', 'Netflix'], 'free at home comes first');
  assert.deepEqual(rows[1].countries, ['AU', 'US']);
  assert.deepEqual(rows[2].groups, [{ how: 'Buy', countries: ['AU', 'GB'] }, { how: 'Rent or buy', countries: ['US'] }]);
  assert.deepEqual(rows[3].groups, [{ how: 'Free', countries: ['GB'] }]);
});

test('a service that both rents and sells appears once in a country', () => {
  const [row] = byCountry(readOffers(where('US', { rent: [APPLE_STORE], buy: [APPLE_STORE] })), { home: 'US', mine: new Set() });
  assert.deepEqual(row.services.map(s => [s.key, howTo(s.kinds)]), [['apple-store', 'Rent or buy']]);
  assert.equal(howTo(new Set(['buy', 'sub', 'rent'])), 'Subscription, rent or buy');
});
