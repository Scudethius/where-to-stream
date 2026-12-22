// Regenerates world.json from Natural Earth's public-domain country shapes.
// Only needed if the map itself should change:
//   npm i --no-save world-atlas topojson-client topojson-simplify i18n-iso-countries && node tools/build-map.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { HUBS } from '../preview/js/places.js';
import { W, project, TOP, BOTTOM } from '../preview/js/projection.js';
const require = createRequire(process.env.MAP_DEPS || import.meta.url);
const topojson = require('topojson-client'), simplify = require('topojson-simplify'), iso = require('i18n-iso-countries');

const KEEP = 0.12, SMALL = 90; // simplification weight; countries smaller than this many square units also get a dot
let topo = simplify.presimplify(require('world-atlas/countries-50m.json'));
topo = simplify.simplify(topo, KEEP);
topo = simplify.filter(topo, simplify.filterAttachedWeight(topo, KEEP));

const area = ring => Math.abs(ring.reduce((s, [x, y], i) => { const [a, b] = ring[(i + 1) % ring.length]; return s + x * b - a * y; }, 0) / 2);
const flat = line => {
  // Follow a coastline straight across the date line instead of jumping back around the world.
  let shift = 0;
  const lngs = line.map(([lng], i) => { if (i && Math.abs(lng - line[i - 1][0]) > 180) shift += lng < 0 ? 360 : -360; return lng + shift; });
  const base = Math.min(...lngs) < -180 ? 360 : 0;
  const pts = line.map(([, lat], i) => project(lat, lngs[i] + base).map(Math.round));
  return pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]);
};
// [startX, startY, "relative steps"], so the page can draw each shape twice, side by side, by moving only the start.
const encode = pts => [pts[0][0], pts[0][1], pts.slice(1).map(([x, y], i) => (x - pts[i][0]) + ' ' + (y - pts[i][1])).join(' ').replace(/ -/g, '-')];

const shapes = {}, areas = {};
const add = (cc, ring) => { (shapes[cc] ||= []).push(encode(ring)); areas[cc] = (areas[cc] || 0) + area(ring); };
const OVERSEAS = ['GF', 'GP', 'MQ', 'RE', 'YT']; // drawn as part of France in the source, listed separately by TMDB
for (const g of topo.objects.countries.geometries) {
  const cc = g.properties.name === 'Kosovo' ? 'XK' : iso.numericToAlpha2(g.id) || '-';
  if (cc === 'AQ') continue;
  const { geometry } = topojson.feature(topo, g);
  const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] : geometry?.coordinates || [];
  for (const [outer] of polygons) {
    const ring = flat(outer);
    if (ring.length < 4 || area(ring) < 4) continue;
    if (ring.every(([, y]) => y < 0 || y > BOTTOM)) continue;
    let owner = cc;
    if (cc === 'FR') {
      const [lng, lat] = outer[0];
      owner = OVERSEAS.find(o => Math.hypot(HUBS[o][0] - lat, HUBS[o][1] - lng) < 6) || 'FR';
    }
    add(owner, ring);
  }
}
const lines = topojson.mesh(topo, topo.objects.countries, (a, b) => a !== b).coordinates.map(flat).filter(l => l.length > 1).map(encode);
const small = Object.keys(HUBS).filter(cc => (areas[cc] || 0) < SMALL);
// Biggest first, so a country inside another (Lesotho) ends up on top.
const sorted = Object.fromEntries(Object.entries(shapes).sort(([a], [b]) => areas[b] - areas[a]));
const json = JSON.stringify({ shapes: sorted, lines, small });
writeFileSync(new URL('../preview/world.json', import.meta.url), json);
console.log(Object.keys(shapes).length, 'countries,', small.length, 'dots,', (json.length / 1024).toFixed(0) + ' KB', { W, TOP, BOTTOM }, 'not in atlas:', Object.keys(HUBS).filter(c => !shapes[c]).join(' '));
