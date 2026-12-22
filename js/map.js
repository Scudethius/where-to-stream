// The chart: draws the world once, then only repaints classes and the course line.
import { HUBS } from './places.js';
import { W, BOTTOM as H, project } from './projection.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (name, attrs = {}, parent) => {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent?.append(e);
  return e;
};
// Every shape is drawn twice, one world apart, so the visible window can start at any longitude.
const twice = list => list.map(([x, y, steps]) => `M${x} ${y}l${steps}M${x + W} ${y}l${steps}`).join('');
// The map's left edge falls in the open Pacific or the open Atlantic, never through a continent people look for.
const SEAMS = [(-169 + 180) * 10, (-28 + 180) * 10];

export async function createMap(svg, sea, { describe, onPick, tip }) {
  const world = await (await fetch(new URL('../world.json', import.meta.url))).json();
  const parts = new Map();

  // Shallow water around every coast, on its own layer so it is never redrawn when countries change colour.
  const coast = Object.values(world.shapes).map(twice).join('').replace(/(M[^M]+)/g, '$1z');
  for (const cls of ['shoal far', 'shoal near']) el('path', { class: cls, d: coast }, sea);
  const grid = el('path', { class: 'grid' }, sea);
  const lines = [];
  for (let x = 0; x <= 2 * W; x += 300) lines.push(`M${x} ${-H}V${2 * H}`);
  for (const lat of [-30, 0, 30, 60]) lines.push(`M0 ${project(lat, 0)[1]}H${2 * W}`);
  grid.setAttribute('d', lines.join(''));

  const land = el('g', { class: 'land' }, svg);
  const part = (cc, node) => { node.dataset.cc = cc; parts.set(cc, [...(parts.get(cc) || []), node]); };
  for (const [cc, rings] of Object.entries(world.shapes)) part(cc, el('path', { d: twice(rings).replace(/(M[^M]+)/g, '$1z') }, land));
  el('path', { class: 'borders', d: twice(world.lines) }, svg);
  const dots = el('g', { class: 'dots' }, svg);
  for (const cc of world.small) {
    const [x, y] = project(...HUBS[cc]);
    for (const cx of [x, x + W]) part(cc, el('circle', { cx, cy: y }, dots));
  }
  const line = el('path', { class: 'course', pathLength: 1 }, svg);
  const marks = el('g', { class: 'marks' }, svg);

  let home = 'US', to = null, seam = 0;
  const at = cc => { const [x, y] = project(...HUBS[cc]); return [seam + ((x - seam) % W + W) % W, y]; };

  function layout() {
    const { width, height } = svg.getBoundingClientRect();
    if (!width || !height) return;
    const off = s => { seam = s; const [x] = at(home); return to && Math.abs(at(to)[0] - x) > W / 2 ? 9e9 : Math.abs(x - s - W / 2); };
    seam = SEAMS.reduce((a, b) => (off(b) < off(a) ? b : a));

    const [hx, hy] = at(home), [tx, ty] = to ? at(to) : [hx, hy], aspect = width / height;
    // Wide screens show the whole world. Phones crop to the part between home and the destination.
    const w = width > 560 || !to ? W : Math.min(W, Math.max(1500, Math.abs(tx - hx) * 1.45, Math.abs(ty - hy) * 1.6 * aspect));
    const h = w / aspect;
    const x = Math.min(seam + W - w, Math.max(seam, (hx + tx) / 2 - w / 2));
    const y = h >= H ? (H - h) / 2 : Math.min(H - h, Math.max(0, (hy + ty) / 2 - h / 2));
    const u = w / width; // map units per screen pixel, so text and dots keep their size
    for (const s of [svg, sea]) { s.setAttribute('viewBox', [x, y, w, h].map(n => n.toFixed(1)).join(' ')); s.style.setProperty('--u', u); }

    marks.replaceChildren();
    const label = (cc, px, py, text, cls, dy) => {
      const g = el('g', { class: cls }, marks);
      el('circle', { cx: px, cy: py }, g);
      const side = (px - x) / w;
      const t = el('text', { x: px, y: py + dy * u, 'text-anchor': side > 0.8 ? 'end' : side < 0.2 ? 'start' : 'middle' }, g);
      t.textContent = text;
    };
    const below = ty <= hy;
    label(home, hx, hy, 'Home', 'at-home', to ? (below ? 26 : -14) : 26);
    if (to) label(to, tx, ty, describe(to).name, 'at-end', below ? -14 : 26);
    line.setAttribute('d', to ? `M${hx} ${hy}L${tx} ${ty}` : '');
  }
  new ResizeObserver(layout).observe(svg);

  let shown = null;
  function hover(cc, event) {
    if (cc !== shown) {
      if (shown) parts.get(shown)?.forEach(n => n.classList.remove('over'));
      if (cc) parts.get(cc)?.forEach(n => n.classList.add('over'));
      shown = cc;
      if (cc) tip.replaceChildren(...describe(cc).tip);
      tip.hidden = !cc;
    }
    if (cc) {
      const box = tip.parentElement.getBoundingClientRect();
      const left = Math.min(Math.max(8, event.clientX - box.left + 14), box.width - tip.offsetWidth - 8);
      tip.style.transform = `translate(${left}px, ${Math.max(8, event.clientY - box.top - tip.offsetHeight - 12)}px)`;
    }
  }
  svg.addEventListener('pointermove', e => hover(e.target.dataset?.cc || null, e));
  svg.addEventListener('pointerleave', () => hover(null));
  svg.addEventListener('click', e => { const cc = e.target.dataset?.cc; if (cc) onPick(cc); });

  // Only the countries whose state changed are touched.
  let painted = new Map(), lit = new Set();
  const mark = (cc, cls, on) => parts.get(cc)?.forEach(n => n.classList.toggle(cls, on));

  return {
    // state: country code → 'mine' | 'other'
    paint(state) {
      for (const cc of new Set([...painted.keys(), ...state.keys()])) {
        const was = painted.get(cc), now = state.get(cc);
        if (was === now) continue;
        if (was) mark(cc, was, false);
        if (now) mark(cc, now, true);
      }
      painted = state;
    },
    course(from, dest) {
      if (from === home && dest === to && line.hasAttribute('d')) return;
      home = from; to = dest && dest !== from && HUBS[dest] ? dest : null;
      layout();
      line.getAnimations?.().forEach(a => a.cancel());
      if (to && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 900, easing: 'cubic-bezier(.3,0,.2,1)' });
      }
    },
    // Fade everything except these countries while a row in the list is pointed at.
    highlight(codes) {
      svg.classList.toggle('focused', !!codes);
      const next = codes || new Set();
      for (const cc of lit) if (!next.has(cc)) mark(cc, 'hit', false);
      for (const cc of next) if (!lit.has(cc)) mark(cc, 'hit', true);
      lit = next;
    },
  };
}
