// Turns TMDB's many provider entries into the services people actually know and pay for.
// TMDB lists one service under several ids and names: "Amazon Prime Video" twice, "Netflix"
// next to "Netflix Standard with Ads", and so on.
import { plain } from './places.js';

// [key, label, pattern tested against the plain() name]. First match wins. All of these count as major.
const KNOWN = [
  ['netflix', 'Netflix', /^netflix( kids)?$/],
  ['prime-free', 'Prime Video, free with ads', /^(amazon prime video|prime video,) free$/],
  ['prime-video', 'Prime Video', /^(amazon )?prime video$/],
  ['amazon-store', 'Amazon Video', /^amazon video$/],
  ['hotstar', 'Hotstar', /hotstar$/],
  ['disney-plus', 'Disney+', /^disney plus/],
  ['hbo-max', 'HBO Max', /^(hbo max|hbo|max)$/],
  ['apple-store', 'Apple TV Store', /^(apple tv store|apple itunes|itunes)$/],
  ['apple-tv', 'Apple TV', /^apple tv( plus)?$/],
  ['paramount-plus', 'Paramount+', /^paramount plus/],
  ['hulu', 'Hulu', /^hulu$/],
  ['peacock', 'Peacock', /^peacock/],
  ['skyshowtime', 'SkyShowtime', /^skyshowtime/],
  ['crunchyroll', 'Crunchyroll', /^crunchyroll/],
  ['youtube-premium', 'YouTube Premium', /^youtube premium/],
  ['youtube-tv', 'YouTube TV', /^youtube tv/],
  ['youtube', 'YouTube', /^youtube( free)?$/],
  ['google-play', 'Google Play', /^google play/],
  ['stan', 'Stan', /^stan$/],
  ['binge', 'Binge', /^binge$/],
  ['foxtel', 'Foxtel', /^foxtel/],
  ['now', 'NOW', /^now( tv)?( cinema)?$/],
  ['sky-go', 'Sky Go', /^sky go$/],
  ['wow', 'WOW', /^wow$/],
  ['canal-plus', 'Canal+', /^canal plus$/],
  ['mubi', 'MUBI', /^mubi$/],
  ['discovery-plus', 'discovery+', /^discovery plus/],
  ['viaplay', 'Viaplay', /^viaplay$/],
  ['crave', 'Crave', /^crave/],
  ['neon', 'Neon', /^neon tv$/],
  ['u-next', 'U-NEXT', /^u-next$/],
  ['shudder', 'Shudder', /^shudder$/],
  ['britbox', 'BritBox', /^britbox$/],
  ['bbc-iplayer', 'BBC iPlayer', /^bbc iplayer/],
  ['itvx', 'ITVX', /^itvx/],
  ['channel-4', 'Channel 4', /^(channel 4|all 4)$/],
  ['sbs', 'SBS On Demand', /^sbs on demand$/],
  ['abc-iview', 'ABC iview', /^abc iview$/],
  ['9now', '9Now', /^9 ?now$/],
  ['7plus', '7plus', /^7 ?plus$/],
  ['tenplay', '10 Play', /^(tenplay|10 ?play|10)$/],
  ['tvnz', 'TVNZ+', /^tvnz/],
  ['channel-5', 'Channel 5', /^(my5|5|channel 5)$/],
  ['stv', 'STV Player', /^stv player$/],
  ['rte', 'RTÉ Player', /^rte player$/],
  ['cbc-gem', 'CBC Gem', /^cbc gem$/],
  ['ard', 'ARD Mediathek', /^ard mediathek$/],
  ['zdf', 'ZDF', /^zdf$/],
  ['joyn', 'Joyn', /^joyn$/],
  ['rtl-plus', 'RTL+', /^rtl plus$/],
  ['arte', 'ARTE', /^arte$/],
  ['tf1', 'TF1+', /^tf1 plus$/],
  ['raiplay', 'RaiPlay', /^rai ?play$/],
  ['svt', 'SVT Play', /^svt play$/],
  ['nrk', 'NRK TV', /^nrk tv$/],
  ['npo', 'NPO Start', /^npo start$/],
  ['movistar-plus', 'Movistar Plus+', /^movistar plus plus$/],
  ['globoplay', 'Globoplay', /^globoplay$/],
  ['vix', 'ViX', /^vix$/],
  ['shahid', 'Shahid', /^shahid( vip)?$/],
  ['zee5', 'ZEE5', /^zee5$/],
  ['viki', 'Rakuten Viki', /^(rakuten )?viki$/],
  ['hayu', 'hayu', /^hayu$/],
  ['kanopy', 'Kanopy', /^kanopy$/],
  ['sky-store', 'Sky Store', /^sky store$/],
  ['fandango', 'Fandango at Home', /^fandango at home$/],
  ['tubi', 'Tubi', /^tubi/],
  ['pluto', 'Pluto TV', /^pluto tv/],
  ['roku', 'The Roku Channel', /^(the )?roku channel$/],
  ['plex', 'Plex', /^plex( channel)?$/],
  ['rakuten-tv', 'Rakuten TV', /^rakuten tv$/],
];
// TMDB calls both of Apple's services "Apple TV" at different times. Only the id tells them apart.
const BY_ID = { 2: 'apple-store', 350: 'apple-tv' };
const KNOWN_BY_KEY = new Map(KNOWN.map(([key, label]) => [key, { key, label, major: true }]));
export const MAJORS = [...KNOWN_BY_KEY.values()];

const CHANNEL = /^(.+?) (?:(?:on|at) )?(amazon|apple tv|roku premium) channels?$/;
const VIA = { amazon: 'Prime Video', 'apple tv': 'Apple TV', 'roku premium': 'Roku' };
const AD_TIER = /( basic| standard| starter| essential)? with ads$/;

function identifyName(name, id) {
  if (BY_ID[id]) return KNOWN_BY_KEY.get(BY_ID[id]);
  const full = plain(name).replace('amzon', 'amazon'), addon = full.match(CHANNEL);
  if (addon) {
    const base = identifyName(addon[1]);
    // "Paramount+ through Prime Video" is billed separately from Paramount+ itself, so keep them apart.
    const label = base.major ? base.label : String(name).trim().replace(/\s+(on\s+)?(ama?zon|apple tv\+?|roku premium)\s+channels?$/i, '');
    return { key: base.key + '@' + addon[2].replace(/ /g, '-'), label: label + ' via ' + VIA[addon[2]], major: base.major };
  }
  const base = full.replace(AD_TIER, '');
  const hit = KNOWN.find(([, , re]) => re.test(base));
  if (hit) return KNOWN_BY_KEY.get(hit[0]);
  return { key: base, label: String(name).trim().replace(/\s+with ads$/i, ''), major: false };
}

const cache = new Map();
// A TMDB provider entry → { key, label, major, find }, where find is every name people might type for it.
export function identify(provider) {
  const id = provider.provider_id + '|' + provider.provider_name;
  if (!cache.has(id)) {
    const service = identifyName(provider.provider_name, provider.provider_id);
    cache.set(id, { ...service, find: plain(service.label) + ' ' + plain(provider.provider_name) });
  }
  return cache.get(id);
}

// A saved service under the key it has today; names this file has since learned replace the old spelling.
export function refreshSaved(s) {
  const now = KNOWN_BY_KEY.get(s.key) || (!s.key.includes('@') && KNOWN_BY_KEY.get(identifyName(s.label).key));
  return now ? { ...s, key: now.key, label: now.label } : s;
}

// The old version of this site saved services as lower-case names.
export function migrateMine(names) {
  if (!Array.isArray(names)) return [];
  const out = new Map();
  for (const n of names) if (typeof n === 'string' && n) { const { key, label } = identifyName(n); out.set(key, { key, label }); }
  return [...out.values()];
}
