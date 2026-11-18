// Species on the page (the census's clades): a legend (each species' name, a sample body, how many
// live, a sparkline), a stream graph of their counts over time (where species appear, swell and die
// out, with each name on hover), a small family tree of which split from which (each line from its
// birth to now, or to its end), and a note when a species appears or dies out.
import { shapeOf, cladeOf, cladesOf, cladeHue, nameOf, speciesName } from './shapes.js';

const TAU = Math.PI * 2;
const hsl = (h, s, l, a = 1) => `hsla(${Math.round(h * 360)}, ${s}%, ${l}%, ${a})`;

// a sample body, side on: its length and width, legs, ears, horns, tail, fins, spikes, stalks and pattern
export function drawIcon(k, sh, hue, w, h) {
  k.clearRect(0, 0, w, h);
  const r = h * 0.24, cx = w * 0.52, legH = sh.leg * r * 0.9, cy = h * 0.62 - legH;
  const bl = r * (0.75 + 0.55 * sh.length), bh = r * (0.65 + 0.25 * sh.width);
  const body = hsl(hue, 60, 56), dark = hsl(hue, 50, 38), bone = '#efe6cf';
  k.lineCap = 'round';
  const n = sh.legs === 2 ? [0.1] : sh.legs === 6 ? [-0.6, 0, 0.6] : [-0.55, 0.55];
  k.strokeStyle = dark; k.lineWidth = Math.max(1.5, r * 0.18);
  for (const f of n) { k.beginPath(); k.moveTo(cx + f * bl, cy + bh * 0.6); k.lineTo(cx + f * bl, h * 0.88); k.stroke(); }
  const tl = r * (sh.tail === 1 ? 1.6 : sh.tail === 0 ? 0.45 : 0.8) * (0.6 + 0.8 * sh.tailSize);
  k.lineWidth = Math.max(1.5, r * 0.2); if (sh.tail >= 0) { k.beginPath(); k.moveTo(cx - bl * 0.9, cy - bh * 0.1); k.lineTo(cx - bl * 0.9 - tl, cy - bh * 0.1 - (sh.tail === 1 ? tl * 0.4 : tl * 0.2)); k.stroke(); }
  const tx = cx - bl * 0.9 - tl, ty = cy - bh * 0.1 - (sh.tail === 1 ? tl * 0.4 : tl * 0.2);
  if (sh.tail === 2) { k.fillStyle = sh.hue2 !== null ? hsl(sh.hue2, 65, 60) : hsl(hue, 60, 70); k.beginPath(); k.arc(tx, ty, r * 0.35, 0, TAU); k.fill(); }
  if (sh.tail === 3) { k.fillStyle = bone; for (let j = -1; j <= 1; j++) { k.beginPath(); k.moveTo(tx - 2, ty); k.lineTo(tx - r * 0.3, ty + j * r * 0.3 - r * 0.1); k.lineTo(tx + 2, ty); k.fill(); } }
  if (sh.crest > 0.05) { k.fillStyle = sh.hue2 !== null ? hsl(sh.hue2, 65, 45) : dark; k.beginPath(); k.moveTo(cx - bl * 0.5, cy - bh * 0.8); k.lineTo(cx - bl * 0.1, cy - bh - r * 0.8 * sh.crest); k.lineTo(cx + bl * 0.3, cy - bh * 0.85); k.fill(); }
  if (sh.spikes > 0.05) { k.fillStyle = bone; const m = 2 + Math.round(sh.spikes * 5); for (let j = 0; j < m; j++) { const f = 0.35 - 1.05 * j / Math.max(1, m - 1); k.beginPath(); k.moveTo(cx + f * bl - 2, cy - bh * 0.9); k.lineTo(cx + f * bl, cy - bh * 0.9 - r * 0.4 * (0.5 + sh.spikes)); k.lineTo(cx + f * bl + 2, cy - bh * 0.9); k.fill(); } }
  k.fillStyle = body; k.beginPath(); k.ellipse(cx, cy, bl, bh, 0, 0, TAU); k.fill();
  if (sh.hue2 !== null && sh.pattern > 0) {
    k.save(); k.beginPath(); k.ellipse(cx, cy, bl, bh, 0, 0, TAU); k.clip(); k.fillStyle = k.strokeStyle = hsl(sh.hue2, 65, 45);
    if (sh.pattern === 1) for (const [a, b] of [[-0.4, -0.3], [0.1, -0.5], [0.4, 0.1], [-0.1, 0.3]]) { k.beginPath(); k.arc(cx + a * bl, cy + b * bh, r * 0.18, 0, TAU); k.fill(); }
    else { k.lineWidth = r * 0.2; for (const f of [-0.5, 0, 0.5]) { k.beginPath(); k.moveTo(cx + f * bl, cy - bh); k.lineTo(cx + f * bl, cy + bh); k.stroke(); } }
    k.restore();
  }
  const hx = cx + bl * 0.75, hy = cy - bh * 0.55;
  if (sh.ear > 0) { k.fillStyle = dark; k.beginPath(); const s2 = 0.6 + 0.8 * sh.earSize;
    if (sh.ear === 1) k.arc(hx - r * 0.2, hy - r * 0.2, r * 0.22 * s2, 0, TAU);
    else if (sh.ear === 2) k.ellipse(hx - r * 0.35, hy - r * 0.45 * s2, r * 0.1, r * 0.4 * s2, -0.4, 0, TAU);
    else { k.moveTo(hx - r * 0.35, hy); k.lineTo(hx - r * 0.25, hy - r * 0.5 * s2); k.lineTo(hx - r * 0.1, hy); }
    k.fill(); }
  if (sh.horn > 0.05) { k.strokeStyle = bone; k.lineWidth = Math.max(1.5, r * 0.15 * (0.6 + 0.6 * sh.horn)); const hl = r * (0.4 + 0.9 * sh.horn); k.beginPath(); k.moveTo(hx, hy); k.bezierCurveTo(hx + r * 0.1, hy - hl, hx - hl * (0.4 + sh.curl), hy - hl * (1 - 0.5 * sh.curl), hx - hl * 0.4 * sh.curl, hy - hl * 0.5); k.stroke(); }
  k.fillStyle = dark; k.beginPath(); k.arc(cx + bl * 0.95, cy - bh * 0.05, r * 0.28, 0, TAU); k.fill();  // its snout
  let ey = hy + r * 0.05; const ex = cx + bl * 0.6;
  if (sh.stalks > 0.05) { k.strokeStyle = dark; k.lineWidth = Math.max(1, r * 0.08); k.beginPath(); k.moveTo(ex, ey); k.lineTo(ex, ey - sh.stalks * r * 1.2); k.stroke(); ey -= sh.stalks * r * 1.2; }
  k.fillStyle = '#fff'; k.beginPath(); k.arc(ex, ey, r * 0.2, 0, TAU); k.fill(); k.fillStyle = '#111'; k.beginPath(); k.arc(ex + r * 0.07, ey, r * 0.09, 0, TAU); k.fill();
}

export function mountSpecies(state, page) {
  const panel = document.getElementById('species-panel'); const list = panel.querySelector('.species-list');
  const chart = document.getElementById('chart-streams'); const tree = document.getElementById('chart-tree'); const tip = document.getElementById('streams-tip');
  const sampled = [];  // counts over time, sampled each census (or five world seconds): {seconds, counts: {id: n}}
  const known = new Map();  // every species seen: {id, name, hue, from, born, died}
  let first = true; let lastSample = -1e9; let lastSnap = null;
  function update() {
    const snap = state.snapshot; if (!snap || snap === lastSnap) return; lastSnap = snap;
    const clades = cladesOf(snap); if (!clades.length) { panel.hidden = true; return; }
    panel.hidden = false;
    const now = snap.seconds || 0; const every = (snap.census && snap.census.every) || 5;
    if (now - lastSample >= every || now < lastSample) { lastSample = now; sampled.push({ seconds: now, counts: Object.fromEntries(clades.map((c) => [c.id, c.count])) }); if (sampled.length > 600) sampled.shift(); }
    const living = new Set(clades.map((c) => c.id));
    const sample = new Map(), place = new Map();  // a member of each species, and where its members are
    for (const a of snap.animals) {
      const id = cladeOf(a); if (id === null) continue; if (!sample.has(id)) sample.set(id, a);
      const p = place.get(id) || { x: 0, y: 0, n: 0, cast: [] }; p.x += a.x; p.y += a.y; p.n += 1; if (p.cast.length < 6) p.cast.push(a.uid); place.set(id, p);
    }
    const where = (c) => { const p = place.get(c.id); const cast = p ? p.cast : []; return c.x !== undefined ? { x: c.x, y: c.y, cast } : p ? { x: p.x / p.n, y: p.y / p.n, cast } : { cast }; };
    for (const c of clades) {  // a note when one appears, or dies out (and a line of the Story: page.species)
      const k = known.get(c.id); const at = where(c);
      if (!k) {
        const name = speciesName(c.name, c.id); const parent = c.from >= 0 ? known.get(c.from) : null;
        known.set(c.id, { id: c.id, name, hue: cladeHue(c.id), from: c.from ?? -1, born: c.born !== undefined ? c.born * ((state.rules && state.rules.dt) || 0.2) : now, died: null, x: at.x, y: at.y, peak: c.count || 0 });
        if (!first) { page.toast(`A new species: ${name}${parent ? `, split from ${parent.name}` : ''}.`); if (page.species) page.species('new', { id: c.id, name, fromName: parent ? parent.name : null, x: at.x, y: at.y, cast: at.cast, uid: at.cast[0] }); }
      } else { k.died = null; k.name = c.name ? speciesName(c.name, c.id) : k.name; k.peak = Math.max(k.peak || 0, c.count || 0); if (at.x !== undefined) { k.x = at.x; k.y = at.y; } }
    }
    for (const k of known.values()) if (k.died === null && !living.has(k.id)) {  // a note when one dies out; a clade the census saw only for moments, with a member or two, ends quietly in the tree
      k.died = now; if (now - k.born < 30 && (k.peak || 0) < 3) continue;
      page.toast(`${k.name} died out.`); if (page.species) page.species('gone', { id: k.id, name: k.name, x: k.x, y: k.y });
    }
    first = false;
    drawStreams(); drawTree(now);
    // the legend, most numerous first: a sample body, its name, how many, a sparkline
    list.textContent = '';
    for (const c of clades.slice().sort((p, q) => q.count - p.count).slice(0, 10)) {
      const row = document.createElement('div'); row.className = 'species-row';
      const icon = document.createElement('canvas'); icon.width = 96; icon.height = 60; icon.className = 'species-icon';
      const a = sample.get(c.id); if (a) drawIcon(icon.getContext('2d'), shapeOf(a), a.hue, 96, 60);
      const spark = document.createElement('canvas'); spark.width = 140; spark.height = 32; spark.className = 'species-spark';
      const k = spark.getContext('2d'); const vals = sampled.map((d) => d.counts[c.id] || 0); const top = Math.max(1, ...vals);
      k.strokeStyle = hsl(cladeHue(c.id), 75, 60); k.lineWidth = 2; k.beginPath(); vals.forEach((v, i) => { const x = vals.length > 1 ? (i / (vals.length - 1)) * 136 + 2 : 70; const y = 30 - (v / top) * 26; if (i) k.lineTo(x, y); else k.moveTo(x, y); }); k.stroke();
      row.innerHTML = `<i style="background:${hsl(cladeHue(c.id), 75, 60)}"></i><b title="species ${c.id}">${speciesName(c.name, c.id)}</b><span>${c.count}</span>`;
      row.insertBefore(icon, row.children[1]); row.appendChild(spark); list.appendChild(row);
    }
  }
  let bands = [];
  function drawStreams() {  // a stream graph: each species' count over time, stacked about the middle
    const k = chart.getContext('2d'); const W = chart.width, H = chart.height; k.fillStyle = '#0d1119'; k.fillRect(0, 0, W, H); bands = [];
    const data = sampled; if (data.length < 2) return;
    const ids = [...new Set(data.flatMap((d) => Object.keys(d.counts).map(Number)))].sort((p, q) => ((known.get(p) || {}).born ?? 0) - ((known.get(q) || {}).born ?? 0));
    const total = data.map((d) => ids.reduce((sum, id) => sum + (d.counts[id] || 0), 0)); const top = Math.max(1, ...total);
    const X = (i) => 4 + (W - 8) * i / (data.length - 1), S = (v) => (v / top) * (H - 10);
    const lower = data.map((d, i) => H / 2 - S(total[i]) / 2);
    for (const id of ids) {
      const upper = lower.map((y, i) => y + S(data[i].counts[id] || 0));
      k.fillStyle = hsl((known.get(id) || {}).hue ?? 0.5, 70, 55, 0.88); k.beginPath();
      lower.forEach((y, i) => (i ? k.lineTo(X(i), y) : k.moveTo(X(i), y)));
      for (let i = upper.length - 1; i >= 0; i--) k.lineTo(X(i), upper[i]);
      k.closePath(); k.fill();
      bands.push({ id, lower: lower.slice(), upper: upper.slice() });
      for (let i = 0; i < lower.length; i++) lower[i] = upper[i];
    }
    chart.dataset.count = String(ids.length);
  }
  let nodes = [];
  function drawTree(now) {  // which species split from which: a line each from its birth to now or its end, from its parent's line
    const k = tree.getContext('2d'); const W = tree.width, H = tree.height; k.fillStyle = '#0d1119'; k.fillRect(0, 0, W, H); nodes = [];
    const all = [...known.values()]; if (!all.length) return;
    const t0 = Math.min(...all.map((c) => c.born)), span = Math.max(1, now - t0); const X = (t) => 8 + (W - 70) * (t - t0) / span;
    const kids = new Map(); for (const c of all) { const p = known.has(c.from) ? c.from : -1; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(c); }
    const order = []; const walk = (p) => { for (const c of (kids.get(p) || []).sort((a, b) => a.born - b.born)) { order.push(c); walk(c.id); } }; walk(-1);
    const lane = (H - 10) / Math.max(1, order.length); const Y = new Map(order.map((c, i) => [c.id, 6 + lane * (i + 0.5)]));
    k.lineWidth = Math.max(1.5, Math.min(5, lane * 0.45)); k.font = '10px system-ui'; k.textBaseline = 'middle';
    for (const c of order) {
      const y = Y.get(c.id), x0 = X(c.born), x1 = X(c.died ?? now); const col = hsl(c.hue ?? 0.5, 70, 58, c.died === null ? 1 : 0.4);
      if (known.has(c.from)) { k.strokeStyle = 'rgba(139,148,167,.6)'; k.lineWidth = 1; k.beginPath(); k.moveTo(x0, Y.get(c.from)); k.lineTo(x0, y); k.stroke(); k.lineWidth = Math.max(1.5, Math.min(5, lane * 0.45)); }
      k.strokeStyle = col; k.beginPath(); k.moveTo(x0, y); k.lineTo(Math.max(x0 + 2, x1), y); k.stroke();
      if (c.died !== null) { k.fillStyle = col; k.fillText('✕', x1 + 2, y); }
      else if (lane >= 9) { k.fillStyle = '#e6e9f0'; k.fillText(c.name, x1 + 4, y); }
      nodes.push({ id: c.id, x0, x1, y, h: lane });
    }
  }
  function hover(e, canvasEl, find) {
    const box = canvasEl.getBoundingClientRect(); const x = (e.clientX - box.left) * canvasEl.width / box.width, y = (e.clientY - box.top) * canvasEl.height / box.height;
    const label = find(x, y); tip.hidden = !label;
    if (label) { const wrap = panel.getBoundingClientRect(); tip.textContent = label; tip.style.left = `${e.clientX - wrap.left + 10}px`; tip.style.top = `${e.clientY - wrap.top - 24}px`; }
  }
  chart.addEventListener('mousemove', (e) => hover(e, chart, (x, y) => {  // the name of the species under the pointer
    if (sampled.length < 2) return null; const i = Math.round((x - 4) / (chart.width - 8) * (sampled.length - 1));
    const b = bands.find((v) => v.lower[i] !== undefined && y >= v.lower[i] && y <= v.upper[i]); if (!b) return null;
    const c = known.get(b.id); return `${c ? c.name : nameOf(b.id)} · ${sampled[i].counts[b.id] || 0} alive`;
  }));
  tree.addEventListener('mousemove', (e) => hover(e, tree, (x, y) => {
    const n = nodes.find((v) => Math.abs(v.y - y) <= Math.max(4, v.h / 2) && x >= v.x0 - 3 && x <= v.x1 + 40); if (!n) return null;
    const c = known.get(n.id); const parent = known.get(c.from);
    return `${c.name}${parent ? `, split from ${parent.name}` : ''} · ${c.died === null ? 'alive' : `died out at ${Math.round(c.died / 60)} world min`}`;
  }));
  for (const el of [chart, tree]) el.addEventListener('mouseleave', () => { tip.hidden = true; });
  setInterval(update, 1000);
  return { update, reset() { sampled.length = 0; known.clear(); first = true; lastSample = -1e9; lastSnap = null; } };
}
