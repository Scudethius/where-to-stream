// Countries: names, what people type for them, where they are, and which one is home.

// One main internet city per country [lat, lng]. Used for distances and for map dots.
export const HUBS = {
  AD: [42.51, 1.52], AE: [25.2, 55.27], AF: [34.53, 69.17], AG: [17.12, -61.85], AL: [41.33, 19.82], AM: [40.18, 44.51],
  AO: [-8.84, 13.23], AR: [-34.6, -58.38], AT: [48.21, 16.37], AU: [-33.87, 151.21], AZ: [40.41, 49.87], BA: [43.86, 18.41],
  BB: [13.1, -59.62], BD: [23.81, 90.41], BE: [50.85, 4.35], BF: [12.37, -1.52], BG: [42.7, 23.32], BH: [26.23, 50.59],
  BI: [-3.36, 29.36], BJ: [6.37, 2.42], BM: [32.29, -64.78], BN: [4.9, 114.94], BO: [-17.78, -63.18], BR: [-23.55, -46.63],
  BS: [25.05, -77.36], BT: [27.47, 89.64], BW: [-24.63, 25.92], BY: [53.9, 27.56], BZ: [17.5, -88.2], CA: [43.65, -79.38],
  CD: [-4.44, 15.27], CF: [4.39, 18.56], CG: [-4.26, 15.24], CH: [47.38, 8.54], CI: [5.36, -4.01], CL: [-33.45, -70.67],
  CM: [4.05, 9.77], CN: [31.23, 121.47], CO: [4.71, -74.07], CR: [9.93, -84.08], CU: [23.11, -82.37], CV: [14.93, -23.51],
  CY: [35.17, 33.36], CZ: [50.08, 14.44], DE: [50.11, 8.68], DJ: [11.57, 43.15], DK: [55.68, 12.57], DO: [18.49, -69.93],
  DZ: [36.75, 3.06], EC: [-2.17, -79.92], EE: [59.44, 24.75], EG: [30.04, 31.24], ER: [15.32, 38.93], ES: [40.42, -3.7],
  ET: [9.03, 38.74], FI: [60.17, 24.94], FJ: [-18.12, 178.45], FR: [48.86, 2.35], GA: [0.42, 9.47], GB: [51.51, -0.13],
  GE: [41.72, 44.79], GF: [4.92, -52.31], GG: [49.46, -2.54], GH: [5.6, -0.19], GI: [36.14, -5.35], GL: [64.18, -51.72],
  GM: [13.45, -16.58], GN: [9.64, -13.58], GP: [16.24, -61.53], GQ: [3.75, 8.78], GR: [37.98, 23.73], GT: [14.63, -90.51],
  GW: [11.86, -15.6], GY: [6.8, -58.16], HK: [22.32, 114.17], HN: [14.07, -87.19], HR: [45.81, 15.98], HT: [18.54, -72.34],
  HU: [47.5, 19.04], ID: [-6.21, 106.85], IE: [53.35, -6.26], IL: [32.09, 34.78], IN: [19.08, 72.88], IQ: [33.31, 44.36],
  IR: [35.69, 51.39], IS: [64.15, -21.94], IT: [45.46, 9.19], JM: [17.97, -76.79], JO: [31.95, 35.93], JP: [35.68, 139.69],
  KE: [-1.29, 36.82], KG: [42.87, 74.59], KH: [11.56, 104.92], KR: [37.57, 126.98], KW: [29.38, 47.99], KZ: [43.24, 76.89],
  LA: [17.98, 102.63], LB: [33.89, 35.5], LC: [14.01, -60.99], LI: [47.14, 9.52], LK: [6.93, 79.86], LR: [6.3, -10.8],
  LS: [-29.31, 27.48], LT: [54.69, 25.28], LU: [49.61, 6.13], LV: [56.95, 24.11], LY: [32.89, 13.19], MA: [33.57, -7.59],
  MC: [43.74, 7.42], MD: [47.01, 28.86], ME: [42.43, 19.26], MG: [-18.88, 47.51], MK: [42.0, 21.43], ML: [12.64, -8.0],
  MM: [16.87, 96.2], MN: [47.89, 106.91], MO: [22.2, 113.54], MQ: [14.62, -61.06], MR: [18.07, -15.96], MT: [35.9, 14.51],
  MU: [-20.16, 57.5], MV: [4.18, 73.51], MW: [-13.96, 33.77], MX: [19.43, -99.13], MY: [3.14, 101.69], MZ: [-25.97, 32.57],
  NA: [-22.56, 17.08], NC: [-22.28, 166.46], NE: [13.51, 2.11], NG: [6.52, 3.38], NI: [12.11, -86.24], NL: [52.37, 4.9],
  NO: [59.91, 10.75], NP: [27.72, 85.32], NZ: [-36.85, 174.76], OM: [23.59, 58.41], PA: [8.98, -79.52], PE: [-12.05, -77.04],
  PF: [-17.54, -149.57], PG: [-9.44, 147.18], PH: [14.6, 120.98], PK: [24.86, 67.0], PL: [52.23, 21.01], PR: [18.47, -66.11],
  PS: [31.9, 35.2], PT: [38.72, -9.14], PY: [-25.26, -57.58], QA: [25.29, 51.53], RE: [-20.88, 55.45], RO: [44.43, 26.1],
  RS: [44.79, 20.45], RU: [55.76, 37.62], RW: [-1.94, 30.06], SA: [24.71, 46.68], SC: [-4.62, 55.45], SD: [15.5, 32.56],
  SE: [59.33, 18.07], SG: [1.35, 103.82], SI: [46.06, 14.51], SK: [48.15, 17.11], SL: [8.47, -13.23], SM: [43.94, 12.45],
  SN: [14.72, -17.47], SO: [2.05, 45.32], SR: [5.85, -55.2], SS: [4.86, 31.57], SV: [13.69, -89.22], SY: [33.51, 36.28],
  SZ: [-26.31, 31.14], TC: [21.77, -72.27], TD: [12.13, 15.06], TG: [6.17, 1.23], TH: [13.76, 100.5], TJ: [38.56, 68.79],
  TL: [-8.56, 125.56], TM: [37.96, 58.33], TN: [36.81, 10.18], TR: [41.01, 28.98], TT: [10.65, -61.5], TW: [25.03, 121.57],
  TZ: [-6.79, 39.21], UA: [50.45, 30.52], UG: [0.35, 32.58], US: [32.78, -96.8], UY: [-34.9, -56.16], UZ: [41.3, 69.24],
  VA: [41.9, 12.45], VC: [13.16, -61.22], VE: [10.48, -66.9], VN: [10.82, 106.63], VU: [-17.73, 168.32], XK: [42.66, 21.17],
  YE: [15.37, 44.19], YT: [-12.78, 45.23], ZA: [-26.2, 28.05], ZM: [-15.39, 28.32], ZW: [-17.83, 31.05],
};

const RENAME = { HK: 'Hong Kong', MO: 'Macao', PS: 'Palestine', MM: 'Myanmar', CD: 'DR Congo', CG: 'Congo', BA: 'Bosnia and Herzegovina', AG: 'Antigua and Barbuda', TT: 'Trinidad and Tobago', TC: 'Turks and Caicos', VC: 'St Vincent', LC: 'St Lucia' };
const ALIASES = {
  GB: ['uk', 'britain', 'great britain', 'england', 'scotland', 'wales'], US: ['usa', 'america', 'states'], AE: ['uae', 'dubai', 'emirates'],
  KR: ['korea'], TR: ['turkey'], CZ: ['czech republic'], NL: ['holland'], CI: ['ivory coast'], NZ: ['aotearoa'], MM: ['burma'], MK: ['macedonia'],
  SZ: ['swaziland'], CV: ['cape verde'], BA: ['bosnia'], VA: ['vatican'], SA: ['ksa'],
};
const THE = new Set(['US', 'GB', 'AE', 'NL', 'PH', 'BS', 'DO', 'MV', 'CF', 'GM', 'SC', 'CI', 'CD']);

let regionNames;
try { regionNames = new Intl.DisplayNames(['en'], { type: 'region' }); } catch { /* very old browser: fall back to codes */ }
const nameCache = new Map();

export function cname(cc) {
  if (!nameCache.has(cc)) {
    let name = RENAME[cc];
    try { name ||= regionNames?.of(cc); } catch { /* not a valid code */ }
    nameCache.set(cc, name || cc);
  }
  return nameCache.get(cc);
}
export const inSentence = cc => (THE.has(cc) ? 'the ' : '') + cname(cc);

const collator = new Intl.Collator('en');
export const byName = (a, b) => collator.compare(cname(a), cname(b));

// Lower case, no accents, single spaces, so "cote" finds "Côte" and "disney+" finds "Disney Plus".
export const plain = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\+/g, ' plus ').replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
// Matches at the start of a word, so "stan" finds Stan but not Pakistan.
export const wordStart = (text, query) => (' ' + text).includes(' ' + query);

const typed = new Map(Object.keys(HUBS).map(cc => [cc, [plain(cname(cc)), ...(ALIASES[cc] || [])]]));

// The one country a full name, nickname or code stands for ("uk", "Poland", "PL"), if it is one.
export function exactCountry(text) {
  const q = plain(text), code = q.toUpperCase();
  for (const [cc, names] of typed) if (names.includes(q)) return cc;
  return Object.hasOwn(HUBS, code) ? code : null;
}

// Countries meant by some typed text. A code or short name ("uk", "us") means only that country.
export function matchCountries(text) {
  const q = plain(text), out = new Set(), exact = exactCountry(q);
  if (!q) return out;
  if (exact) return out.add(exact);
  for (const [cc, names] of typed) if (names.some(n => wordStart(n, q))) out.add(cc);
  return out;
}

const rad = d => d * Math.PI / 180;
export function km(a, b) {
  if (a === b) return 0;
  if (!HUBS[a] || !HUBS[b]) return Infinity;
  const [la1, lo1] = HUBS[a].map(rad), [la2, lo2] = HUBS[b].map(rad);
  const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

// "2,200 km", rounded because it runs between main cities; miles where people think in miles.
const MILES = new Set(['US', 'GB', 'LR']);
export function distance(home, cc) {
  const far = km(home, cc), inMiles = MILES.has(home);
  if (!far || far === Infinity) return '';
  const n = inMiles ? far / 1.609 : far, round = n < 1000 ? 10 : 100;
  return Math.max(round, Math.round(n / round) * round).toLocaleString('en') + (inMiles ? ' mi' : ' km');
}

// The time zone is the best clue: a VPN doesn't change it, and an "en-US" browser is common everywhere.
export function guessHome(zone = Intl.DateTimeFormat().resolvedOptions().timeZone, languages = globalThis.navigator?.languages || []) {
  for (const cc of Object.keys(HUBS)) {
    try {
      const l = new Intl.Locale('und-' + cc), zones = l.getTimeZones?.() || l.timeZones || [];
      if (zones.includes(zone)) return cc;
    } catch { break; }
  }
  for (const l of languages) {
    try { const { region } = new Intl.Locale(l); if (HUBS[region]) return region; } catch { /* skip it */ }
  }
  return 'US';
}
