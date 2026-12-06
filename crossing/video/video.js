// The video of Behind the Van: the drive "crosses", zoomed in, beside the car's whole brain.
//
// The street, the eyes and the car are the demo page's own (../web/crossing.js), drawn at the
// moment film.frame sets. The brain is drawn from data/crosses-brain.json, written by
// tools/trace.py: the same drive with the map's trace on, every settle sweep by sweep, checked
// against the published drive. Nothing in the brain is invented. A neuron's light is its activity
// in the settle; a synapse's light is the activity of its presynaptic neuron (every synapse of the
// map passes activity one for one); the imagined maps are the drive's own forecasts. Between two
// settles a region shows what the last one left: the map carries it.
//
// tools/film.py renders the video: for every frame k it calls film.frame(k) and takes a picture.
import { brainColor } from '../web/cadence-palette.js';

const FPS = 30;
const C = {
  signal: brainColor('signal'), memory: brainColor('memory'), imagine: brainColor('trace'),
  white: brainColor('white'), dim: brainColor('dim'), child: [255, 154, 77], danger: [255, 90, 100],
  doubt: [242, 140, 199], clock: [150, 176, 214], what: [110, 180, 255], wire: [120, 138, 205],
};
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (f) => { const x = clamp(f, 0, 1); return x * x * (3 - 2 * x); };
const span = (f, a, b) => clamp((f - a) / (b - a), 0, 1);
const lerp = (a, b, f) => a + (b - a) * f;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frames = (n) => new Promise((r) => { const step = (k) => (k ? requestAnimationFrame(() => step(k - 1)) : r()); step(n); });
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

// -- the data: the drive as the page plays it, and the brain's settles

const crossing = window.crossing;
while (!crossing.data.crosses) await sleep(20);
crossing.playing = false;
const run = crossing.data.crosses;
const ms = run.moments;
const brain = await (await fetch('../video/data/crosses-brain.json')).json();
const [NX, NY] = brain.cells, WIDTH = brain.width, COUNT = NX * NY;
const CELL = (run.plane[1] - run.plane[0]) / NX;

function region(s) { // a region's activity by sweep, as maps from neuron to activity
  return s.rows.map((row) => new Map(s.on.map((n, k) => [n, row[k]])));
}
const settles = brain.moments.map((s) => {
  const sight = new Uint8Array(COUNT), packed = bytes(s.sight);
  for (let c = 0; c < COUNT; c++) sight[c] = (packed[c >> 3] >> (7 - (c & 7))) & 1;
  return { map: region(s.map), where: region(s.where), doubt: region(s.doubt), held: region(s.held),
    clock: bytes(s.clock), what: s.what, write: s.write, sight, motion: s.motion };
});
let TOP = 1e-9, WHAT = 1e-9;
for (const s of settles) {
  for (const v of s.map[1].values()) TOP = Math.max(TOP, v);
  WHAT = Math.max(WHAT, ...s.what[2]);
}

// -- the film's timeline: video seconds to the drive's moments

const LAST = 70; // the drive's last moment on film
const INTRO = 1.0, HOLD = 1.0, CARD = 4.0; // seconds
function rate(t) { // moments a second: half speed, a third while the child is hidden, then 0.6
  return 5 - 2 * ease(span(t, 17, 21)) + 3 * ease(span(t, 45, 50));
}
const plan = [];
for (let v = 0; v < INTRO; v += 1 / FPS) plan.push({ t: 0, card: 0 });
for (let t = 0; t < LAST;) { plan.push({ t, card: 0 }); t += rate(t) / FPS; }
for (let v = 0; v < HOLD; v += 1 / FPS) plan.push({ t: LAST, card: 0 });
for (let v = 0; v < CARD; v += 1 / FPS) plan.push({ t: LAST, card: ease(v / 0.6) });

// -- the street's camera

const svg = document.getElementById('street');
const ASPECT = 890 / 700;
const KEYS = [[0, 8.5, 1.0, 48], [6, 8.5, 1.0, 48], [24, 18.5, 1.0, 28.5], [47, 18.5, 1.0, 28.5], [62, 23.5, 1.5, 21]];
function camera(t, front) {
  let k = 0;
  while (k < KEYS.length - 2 && t > KEYS[k + 1][0]) k++;
  const [t0, ...a] = KEYS[k], [t1, ...b] = KEYS[k + 1];
  const f = ease(span(t, t0, t1));
  const [cx, cy, w] = a.map((v, q) => lerp(v, b[q], f));
  const h = w / ASPECT;
  const x0 = Math.min(cx - w / 2, front - run.car.length - 1.2); // the whole car in view
  svg.setAttribute('viewBox', `${(x0 + 40).toFixed(3)} ${(30 - cy - h / 2).toFixed(3)} ${w.toFixed(3)} ${h.toFixed(3)}`);
}

// -- the brain's layout: a brain seen from the side, front to the left

const canvas = document.getElementById('brain');
const ctx = canvas.getContext('2d');
const W = canvas.width, H = canvas.height;
const B = { x: 14, y: 112, w: 892, h: 640 };
const EY = { x0: 204, y: [26, 48], w: 512, h: 12 }; // the two eyes, 256 cells each, above the brain
const CAR = { x: 40, y: 846 }; // the car's speed and brake, below it
const P = (u, v) => [B.x + u * B.w, B.y + v * B.h];

function sheet(u, v, pc, sub) {
  const [cx, cy] = P(u, v), w = NX * pc, h = NY * pc;
  return { x0: cx - w / 2, y0: cy - h / 2, w, h, pc, sub };
}
const R = {
  map: sheet(0.5, 0.25, 5, 2), held: sheet(0.42, 0.8, 1.6, 2),
  where: sheet(0.7, 0.47, 2.4, 1), doubt: sheet(0.7, 0.615, 2.4, 1), clock: sheet(0.8, 0.905, 1.15, 1),
};
const cellXY = (S, c) => [S.x0 + (Math.floor(c / NY) + 0.5) * S.pc, S.y0 + (NY - 1 - (c % NY) + 0.5) * S.pc];
function unitXY(S, n) { // a neuron of the map or held: cell n / WIDTH, unit n % WIDTH, two by two in its cell
  const c = Math.floor(n / WIDTH), k = n % WIDTH, q = S.pc / 2;
  return [S.x0 + Math.floor(c / NY) * S.pc + ((k % 2) + 0.5) * q, S.y0 + (NY - 1 - (c % NY)) * S.pc + (Math.floor(k / 2) + 0.5) * q];
}
const world = (S, x, y) => [S.x0 + ((x - run.plane[0]) / CELL) * S.pc, S.y0 + ((run.plane[3] - y) / CELL) * S.pc];
function row(u, v) { const [x, y] = P(u, v); return [0, 1, 2, 3].map((k) => [x + (k - 1.5) * 15, y]); }
const ROWS = { what: row(0.6, 0.735), lost: row(0.78, 0.735), reference: row(0.6, 0.83) };

// the imagined maps: four copies of the map run forward, each shown around the van, from x 12 m
// to 36 m and y -3.5 m to 7.5 m
const IM = { pc: 3.6, first: 56, cells: 48, low: 5, rows: 22, u: 0.31, v: 0.545 };
IM.x = run.plane[0] + IM.first * CELL;
const crops = [0, 1, 2, 3].map((k) => {
  const w = IM.cells * IM.pc, h = IM.rows * IM.pc, [cx, cy] = P(IM.u, IM.v);
  const x0 = cx - w - 6 + (k % 2) * (w + 12), y0 = cy - h - 12 + Math.floor(k / 2) * (h + 26);
  return { x0, y0, w, h };
});
const cropXY = (q, x, y) => [q.x0 + ((x - run.plane[0]) / CELL - IM.first) * IM.pc,
  q.y0 + ((run.plane[3] - y) / CELL - (NY - IM.low - IM.rows)) * IM.pc];

// a synapse's path: a curve through the bundle its tract takes
const centre = (S) => [S.x0 + S.w / 2, S.y0 + S.h / 2];
function curve(a, b, mid) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return [a, [lerp(mid[0], m[0], 0.35), lerp(mid[1], m[1], 0.35)], b];
}
const along = ([a, c, b], s) => [(1 - s) ** 2 * a[0] + 2 * (1 - s) * s * c[0] + s * s * b[0], (1 - s) ** 2 * a[1] + 2 * (1 - s) * s * c[1] + s * s * b[1]];
const MID = {
  heldMap: ((a, b) => [(a[0] + b[0]) / 2 - 30, (a[1] + b[1]) / 2])(centre(R.held), centre(R.map)),
  mapWhere: ((a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])(centre(R.map), centre(R.where)),
  mapWhat: ((a, b) => [(a[0] + b[0]) / 2 + 40, (a[1] + b[1]) / 2 + 20])(centre(R.map), ROWS.what[0]),
};
const toWhere = (n) => curve(unitXY(R.map, n), cellXY(R.where, Math.floor(n / WIDTH)), MID.mapWhere);
const toWhat = (n) => curve(unitXY(R.map, n), ROWS.what[n % WIDTH], MID.mapWhat);
const fromHeld = (n) => curve(unitXY(R.held, n), unitXY(R.map, n), MID.heldMap);

// -- the still part: the outline, every synapse's faint wiring, every neuron at rest, the names

const still = document.createElement('canvas');
still.width = W; still.height = H;
(function drawStill() {
  const c = still.getContext('2d');
  const pathOf = (pts) => {
    c.beginPath();
    c.moveTo(...P(...pts[0]));
    for (let k = 1; k < pts.length; k++) {
      const [u0, v0] = pts[k - 1], [u1, v1] = pts[k];
      c.quadraticCurveTo(...P(u0, v0), ...P((u0 + u1) / 2, (v0 + v1) / 2));
    }
  };
  const cortex = [[0.06, 0.52], [0.02, 0.36], [0.08, 0.16], [0.24, 0.04], [0.46, 0.0], [0.68, 0.03], [0.86, 0.14], [0.97, 0.34],
    [0.98, 0.56], [0.93, 0.72], [0.80, 0.80], [0.62, 0.82], [0.50, 0.92], [0.36, 0.86], [0.22, 0.80], [0.10, 0.70], [0.06, 0.52]];
  const [mx, my] = P(0.5, 0.45);
  const air = c.createRadialGradient(mx, my, B.w * 0.05, mx, my, B.w * 0.75);
  air.addColorStop(0, 'rgba(72,96,190,0.18)'); air.addColorStop(0.55, 'rgba(46,62,140,0.07)'); air.addColorStop(1, 'rgba(20,28,70,0)');
  c.fillStyle = air; c.fillRect(0, 0, W, H);
  pathOf(cortex); c.closePath();
  const body = c.createRadialGradient(...P(0.46, 0.34), B.w * 0.04, ...P(0.5, 0.45), B.w * 0.62);
  body.addColorStop(0, 'rgba(84,100,176,0.24)'); body.addColorStop(0.6, 'rgba(40,52,104,0.15)'); body.addColorStop(1, 'rgba(14,18,40,0.10)');
  c.fillStyle = body; c.fill();
  c.save(); c.shadowColor = 'rgba(110,140,255,0.6)'; c.shadowBlur = 16; c.lineWidth = 1.6; c.strokeStyle = 'rgba(170,186,236,0.55)'; c.stroke(); c.restore();
  c.save(); pathOf(cortex); c.closePath(); c.clip();
  c.lineWidth = 1; c.strokeStyle = 'rgba(150,168,225,0.07)';
  for (const fold of [[[0.10, 0.30], [0.20, 0.22], [0.27, 0.36], [0.20, 0.52]], [[0.26, 0.10], [0.33, 0.22], [0.30, 0.40]],
    [[0.60, 0.44], [0.72, 0.40], [0.80, 0.50]], [[0.84, 0.20], [0.92, 0.36], [0.90, 0.56]], [[0.30, 0.74], [0.42, 0.78], [0.56, 0.74], [0.66, 0.70]]]) { pathOf(fold); c.stroke(); }
  c.restore();
  pathOf([[0.70, 0.84], [0.82, 0.80], [0.92, 0.84], [0.90, 0.95], [0.76, 0.98], [0.66, 0.92], [0.70, 0.84]]);
  c.closePath(); c.fillStyle = 'rgba(40,52,104,0.12)'; c.fill(); c.lineWidth = 1.2; c.strokeStyle = 'rgba(160,176,228,0.28)'; c.stroke();
  pathOf([[0.55, 0.90], [0.585, 1.0], [0.62, 1.06]]); c.strokeStyle = 'rgba(160,176,228,0.22)'; c.stroke();

  // every synapse of the map, its wiring's own faint light: 13,440 a tract
  c.lineWidth = 0.5;
  for (const [make, hue] of [[fromHeld, C.wire], [toWhere, C.signal], [toWhat, C.what]]) {
    c.strokeStyle = css(hue, 0.009);
    for (let n0 = 0; n0 < COUNT * WIDTH; n0 += 240) {
      c.beginPath();
      for (let n = n0; n < Math.min(COUNT * WIDTH, n0 + 240); n++) {
        const [a, m, b] = make(n);
        c.moveTo(...a); c.quadraticCurveTo(...m, ...b);
      }
      c.stroke();
    }
  }
  // every neuron at rest
  const dot = (x, y, r, a) => { c.fillStyle = css(C.white, a); c.fillRect(x - r / 2, y - r / 2, r, r); };
  for (const S of [R.map, R.held]) for (let n = 0; n < COUNT * WIDTH; n++) { const [x, y] = unitXY(S, n); dot(x, y, S.pc > 3 ? 1.2 : 0.7, S.pc > 3 ? 0.11 : 0.13); }
  for (const S of [R.where, R.doubt, R.clock]) for (let k = 0; k < COUNT; k++) { const [x, y] = cellXY(S, k); dot(x, y, 0.9, 0.13); }
  for (const pts of Object.values(ROWS)) for (const [x, y] of pts) { c.beginPath(); c.arc(x, y, 3.2, 0, 7); c.fillStyle = 'rgba(220,243,244,0.16)'; c.fill(); }
  // the street's kerbs, lane and parked vehicles on the map, for orientation
  const S = R.map;
  c.strokeStyle = 'rgba(132,158,165,0.22)'; c.lineWidth = 1;
  for (const y of [0, run.lane[1]]) { const [x0, yy] = world(S, run.plane[0], y); c.beginPath(); c.moveTo(x0, yy); c.lineTo(x0 + S.w, yy); c.stroke(); }
  for (const [, x0, x1, y0, y1] of run.vehicles) { const [a, b] = world(S, x0, y1), [d, e] = world(S, x1, y0); c.strokeRect(a, b, d - a, e - b); }

  // the names, only of what the story needs: the map and what it imagines
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  c.font = '600 16px ui-monospace, Menlo, monospace';
  c.fillStyle = css(C.signal, 0.95); c.fillText('map of the street', R.map.x0, R.map.y0 - 10);
  c.fillStyle = css(C.imagine, 0.95); c.fillText('imagines the next 2 s', crops[0].x0, crops[0].y0 - 30);
  c.font = '13px ui-monospace, Menlo, monospace';
  crops.forEach((q, k) => {
    c.fillStyle = css(C.imagine, 0.8);
    c.fillText(`+${[0.5, 1, 1.5, 2][k]} s`, q.x0, q.y0 - 6);
    c.strokeStyle = 'rgba(171,145,207,0.25)'; c.strokeRect(q.x0 - 0.5, q.y0 - 0.5, q.w + 1, q.h + 1);
    c.strokeStyle = 'rgba(132,158,165,0.25)';
    for (const y of [0, run.lane[1]]) { const [x0, yy] = cropXY(q, IM.x, y); c.beginPath(); c.moveTo(x0, yy); c.lineTo(x0 + q.w, yy); c.stroke(); }
    for (const [, x0, x1, y0, y1] of run.vehicles) { const [a, b] = cropXY(q, x0, y1), [d, e] = cropXY(q, x1, y0); c.strokeRect(a, b, d - a, e - b); }
  });
  c.font = '600 16px ui-monospace, Menlo, monospace';
  c.fillStyle = css(C.child, 0.95); c.textAlign = 'right'; c.fillText('eyes', EY.x0 - 14, EY.y[1] + 2);
})();

// -- one frame of the brain

function glowDot(x, y, r, hue, a, halo = 0) {
  if (halo) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, halo);
    g.addColorStop(0, css(hue, 0.22 * a)); g.addColorStop(1, css(hue, 0));
    ctx.fillStyle = g; ctx.fillRect(x - halo, y - halo, 2 * halo, 2 * halo);
  }
  ctx.fillStyle = css(hue, clamp(a, 0, 1));
  ctx.fillRect(x - r / 2, y - r / 2, r, r);
}

function plate(S, hue, level) { // a soft light over a region, as bright as its activity
  if (level <= 0.01) return;
  const cx = S.x0 + S.w / 2, cy = S.y0 + S.h / 2, rx = S.w / 2 + 40, ry = S.h / 2 + 34;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, css(hue, 0.2 * level)); g.addColorStop(0.6, css(hue, 0.08 * level)); g.addColorStop(1, css(hue, 0));
  ctx.fillStyle = g; ctx.fillRect(-rx, -rx, 2 * rx, 2 * rx);
  ctx.restore();
}

function drawBrain(t) {
  const i = Math.min(Math.floor(t), ms.length - 1), f = t - i;
  const m = ms[i], s = settles[i], before = i ? settles[i - 1] : null, mb = i ? ms[i - 1] : null;
  // the settle's sweeps within the moment: what arrives, the sheet, the synapses, the futures
  const fA = span(f, 0, 0.3), fB = ease(span(f, 0.15, 0.5)), fC = span(f, 0.42, 0.85), fD = span(f, 0.6, 1);
  const hue = m.seen ? C.signal : C.memory;
  const hueBefore = mb && !mb.seen ? C.memory : C.signal;
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(still, 0, 0);
  ctx.globalCompositeOperation = 'lighter';

  // each region glows with its own activity: the sheet's summed activity, where's, doubt's, what's
  const S = R.map;
  const sum = (mp) => { let x = 0; for (const v of mp.values()) x += v; return x; };
  const mapLevel = clamp(sum(s.map[1]) / TOP / 4, 0, 1), whereLevel = clamp(sum(s.where[2]) / TOP / 4, 0, 1);
  const doubtLevel = clamp(s.doubt[1].size / 12, 0, 1), whatLevel = clamp(s.what[2][0] / WHAT, 0, 1);
  plate(S, hue, 0.55 * mapLevel + 0.35 * Math.sin(Math.PI * fB) * mapLevel);
  plate(R.where, hue, whereLevel * (0.4 + 0.5 * ease(span(fC, 0.5, 1))));
  plate(R.doubt, C.doubt, 0.7 * doubtLevel);
  plate({ x0: ROWS.what[0][0] - 10, y0: ROWS.what[0][1] - 10, w: 65, h: 20 }, C.what, whatLevel * (0.5 + 0.4 * ease(span(fC, 0.5, 1))));
  plate(R.clock, C.clock, 0.25);
  const grid = { x0: crops[0].x0, y0: crops[0].y0, w: crops[1].x0 + crops[1].w - crops[0].x0, h: crops[2].y0 + crops[2].h - crops[0].y0 };
  plate(grid, m.blocked.some(Boolean) ? C.danger : C.imagine, 0.35 + 0.4 * Math.sin(Math.PI * fD));

  // what both eyes see, on the map: the settle holds those cells at zero unless the eyes' report writes them
  ctx.fillStyle = 'rgba(220,243,244,0.045)';
  for (let c = 0; c < COUNT; c++) if (s.sight[c]) { const [x, y] = cellXY(S, c); ctx.fillRect(x - S.pc / 2, y - S.pc / 2, S.pc, S.pc); }

  // the eyes, and their report arriving at the four cells it writes
  drawEyes(m);
  if (s.write.length) {
    let wx = 0, wy = 0;
    for (const c of s.write) { const [x, y] = cellXY(S, c); wx += x / s.write.length; wy += y / s.write.length; }
    ['left', 'right'].forEach((side, e) => {
      const at = childIn(m.eyes[side]);
      if (at === null) return;
      const x0 = EY.x0 + (at + 0.5) * (EY.w / 256), y0 = EY.y[e] + EY.h;
      ctx.strokeStyle = css(C.child, 0.22 + 0.5 * (1 - fA)); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(wx, wy); ctx.stroke();
      if (fA < 1) { const s2 = ease(fA); glowDot(lerp(x0, wx, s2), lerp(y0, wy, s2), 3, C.child, 0.95, 9); }
    });
    for (const c of s.write) { const [x, y] = cellXY(S, c); glowDot(x, y, 4, C.child, 0.4 + 0.6 * (1 - fA), 14); }
  }

  // the sheet settles: from what the last settle left (the map carries it) to this settle
  const sheetNow = s.map[1], sheetThen = before ? before.map[1] : new Map();
  const neurons = new Set([...sheetNow.keys(), ...sheetThen.keys()]);
  for (const n of neurons) {
    const a = Math.sqrt((sheetThen.get(n) || 0) / TOP), b = Math.sqrt((sheetNow.get(n) || 0) / TOP); // brighter with activity, on a square root so faint activity shows
    const [x, y] = unitXY(S, n);
    if (a > 0 && fB < 1) glowDot(x, y, 3.6, hueBefore, 0.9 * a * (1 - fB), 15);
    if (b > 0) glowDot(x, y, 3.6, hue, 0.95 * b * fB, 17);
    const moved = Math.abs(b - a) * Math.sin(Math.PI * fB);
    if (moved > 0.02) glowDot(x, y, 1.6, C.white, 0.7 * moved, 6);
  }

  // the synapses fire: every active neuron of the sheet onto its cell's where neuron and its unit's what neuron
  for (const [n, v] of sheetNow) {
    const a = Math.sqrt(v / TOP);
    for (const path of [toWhere(n), toWhat(n)]) {
      ctx.strokeStyle = css(hue, 0.05 + 0.3 * a * (fC > 0 ? 1 - 0.5 * fC : 0.3));
      ctx.lineWidth = 0.8;
      ctx.beginPath(); ctx.moveTo(...path[0]); ctx.quadraticCurveTo(...path[1], ...path[2]); ctx.stroke();
      if (fC > 0 && fC < 1) { const [x, y] = along(path, ease(fC)); glowDot(x, y, 2.4, C.white, 0.9 * a, 7); }
    }
  }
  // where and what settle on the sheet
  const fR = ease(span(fC, 0.55, 1));
  const whereNow = s.where[2], whereThen = before ? before.where[2] : new Map();
  for (const c of new Set([...whereNow.keys(), ...whereThen.keys()])) {
    const a = Math.sqrt((whereThen.get(c) || 0) / TOP), b = Math.sqrt((whereNow.get(c) || 0) / TOP), [x, y] = cellXY(R.where, c);
    glowDot(x, y, 2.4, hue, lerp(a, b, fR), 8);
  }
  const whatNow = s.what[2], whatThen = before ? before.what[2] : [0, 0, 0, 0];
  ROWS.what.forEach(([x, y], k) => {
    const v = lerp(whatThen[k], whatNow[k], fR) / WHAT;
    if (v > 0.01) glowDot(x, y, 6, C.what, 0.95 * v, 18);
  });
  // doubt: a one where the map holds a thing that was not seen to be there; the clock: the moments since a sense wrote a cell
  const doubtNow = s.doubt[1], doubtThen = before ? before.doubt[1] : new Map();
  for (const c of new Set([...doubtNow.keys(), ...doubtThen.keys()])) {
    const v = lerp(doubtThen.get(c) || 0, doubtNow.get(c) || 0, fB), [x, y] = cellXY(R.doubt, c);
    if (v > 0) glowDot(x, y, 2.2, C.doubt, v, 6);
  }
  for (let c = 0; c < COUNT; c++) {
    const v = lerp(before ? before.clock[c] : 0, s.clock[c], fB) / 255;
    if (v > 0.02) { const [x, y] = cellXY(R.clock, c); ctx.fillStyle = css(C.clock, 0.32 * v); ctx.fillRect(x - 0.6, y - 0.6, 1.2, 1.2); }
  }

  // with the child out of sight, the learned motion carries it on its line
  if (!m.seen && s.motion && s.motion.hidden > 0 && s.motion['core mass'] > 0) {
    const [x, y] = world(S, ...s.motion.core);
    const [vx, vy] = s.motion.velocity, len = Math.hypot(vx, vy) || 1;
    const dx = (vx / len) * 22, dy = (-vy / len) * 22;
    ctx.strokeStyle = css(C.memory, 0.9); ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy); ctx.stroke();
    const ang = Math.atan2(dy, dx);
    ctx.beginPath(); ctx.moveTo(x + dx, y + dy);
    ctx.lineTo(x + dx - 6 * Math.cos(ang - 0.5), y + dy - 6 * Math.sin(ang - 0.5));
    ctx.lineTo(x + dx - 6 * Math.cos(ang + 0.5), y + dy - 6 * Math.sin(ang + 0.5)); ctx.closePath();
    ctx.fillStyle = css(C.memory, 0.9); ctx.fill();
  }

  // what it imagines: the map copied and run forward, half a second to two seconds
  const blocked = m.blocked;
  const [hx, hy] = (() => { // where the sheet holds the child
    let sx = 0, sy = 0, sw = 0;
    for (const [n, v] of sheetNow) { const [x, y] = unitXY(S, n); sx += x * v; sy += y * v; sw += v; }
    return sw ? [sx / sw, sy / sw] : centre(S);
  })();
  crops.forEach((q, k) => {
    const fu = m.futures[k], fb = i ? ms[i - 1].futures[k] : null;
    const bad = blocked[k], col = bad ? C.danger : C.imagine;
    const target = [q.x0 + q.w / 2, q.y0 + q.h / 2];
    const path = curve([hx, hy], target, [(hx + target[0]) / 2, Math.min(hy, target[1]) - 30]);
    ctx.strokeStyle = css(C.imagine, 0.12 + 0.2 * Math.sin(Math.PI * fD)); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(...path[0]); ctx.quadraticCurveTo(...path[1], ...path[2]); ctx.stroke();
    if (fD > 0 && fD < 1) { const [x, y] = along(path, ease(fD)); glowDot(x, y, 2.6, C.imagine, 0.9, 8); }
    // the car's way in that future, and the imagined child
    const [cx0, cx1, cy0, cy1] = m.corridor;
    const [a, b] = cropXY(q, cx0, cy1), [d, e] = cropXY(q, cx1, cy0);
    ctx.strokeStyle = bad ? css(C.danger, 0.9) : 'rgba(73,221,228,0.35)'; ctx.lineWidth = 1;
    ctx.save(); ctx.beginPath(); ctx.rect(q.x0, q.y0, q.w, q.h); ctx.clip();
    ctx.setLineDash([3, 2]); ctx.strokeRect(a, b, d - a, e - b); ctx.setLineDash([]);
    ctx.restore();
    const fr = ease(span(fD, 0.3, 1));
    const show = (fx, w) => fx && fx.cells.forEach((cell, j) => {
      const ix = Math.floor(cell / NY) - IM.first, iy = (cell % NY) - IM.low;
      if (ix < 0 || ix >= IM.cells || iy < 0 || iy >= IM.rows) return;
      const x = q.x0 + (ix + 0.5) * IM.pc, y = q.y0 + (IM.rows - 1 - iy + 0.5) * IM.pc;
      glowDot(x, y, 3.2, col, w * (0.3 + 0.7 * fx.levelB[j] / 255), 10);
    });
    show(fb, 1 - fr); show(fu, fr);
    if (bad) { ctx.strokeStyle = css(C.danger, 0.85); ctx.lineWidth = 1.5; ctx.strokeRect(q.x0 - 1.5, q.y0 - 1.5, q.w + 3, q.h + 3); }
  });
  // a future with the child in the car's way: the car brakes
  const first = blocked.findIndex(Boolean);
  if (first >= 0) {
    const q = crops[first];
    const path = curve([q.x0 + q.w / 2, q.y0 + q.h], [CAR.x + 260, CAR.y + 52], [q.x0 + q.w / 2, CAR.y + 40]);
    ctx.strokeStyle = css(C.danger, 0.4); ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(...path[0]); ctx.quadraticCurveTo(...path[1], ...path[2]); ctx.stroke();
    if (fD > 0) { const [x, y] = along(path, ease(fD)); glowDot(x, y, 3, C.danger, 0.95, 10); }
  }
  ctx.globalCompositeOperation = 'source-over';
  drawCar(t);
}

// the eyes: each a row of 256 cells, what each sees along its line, nearer brighter
const KIND = [null, C.child, [112, 128, 138], [150, 86, 98]];
function childIn(eye) {
  let sum = 0, count = 0;
  eye.whatB.forEach((k, j) => { if (k === 1) { sum += j; count += 1; } });
  return count ? sum / count : null;
}
function drawEyes(m) {
  ctx.save(); ctx.globalCompositeOperation = 'source-over';
  ['left', 'right'].forEach((side, e) => {
    const eye = m.eyes[side], w = EY.w / eye.whatB.length;
    for (let j = 0; j < eye.whatB.length; j++) {
      const k = eye.whatB[j];
      if (!k) { ctx.fillStyle = '#152830'; } else { const b = 0.35 + 0.65 * (eye.nearB[j] / 255); ctx.fillStyle = css(KIND[k].map((v) => Math.round(v * b))); }
      ctx.fillRect(EY.x0 + j * w, EY.y[e], Math.ceil(w), EY.h);
    }
  });
  ctx.restore();
}

// the car: its speed, and the brake when an imagined future has the child in its way
function drawCar(t) {
  const i = Math.min(Math.floor(t), ms.length - 1), j = Math.min(i + 1, ms.length - 1);
  const m = ms[i], speed = lerp(m.speed, ms[j].speed, t - i) * 3.6, braking = m.accel < 0;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.font = '600 52px ui-monospace, Menlo, monospace'; ctx.fillStyle = css(C.white);
  const text = String(Math.round(speed));
  ctx.fillText(text, CAR.x, CAR.y + 50);
  const w = ctx.measureText(text).width;
  ctx.font = '18px ui-monospace, Menlo, monospace'; ctx.fillStyle = css(C.dim);
  ctx.fillText('km/h', CAR.x + w + 10, CAR.y + 50);
  ctx.font = '600 16px ui-monospace, Menlo, monospace';
  ctx.fillStyle = braking ? css(C.danger) : 'rgba(132,158,165,0.5)';
  ctx.fillText('brake', CAR.x + 200, CAR.y + 22);
  ctx.fillStyle = '#16272d'; ctx.fillRect(CAR.x + 200, CAR.y + 34, 200, 10);
  if (braking) { ctx.fillStyle = css(C.danger); ctx.fillRect(CAR.x + 200, CAR.y + 34, 200 * Math.min(1, -m.accel / 8 * 2), 10); }
  ctx.font = '600 16px ui-monospace, Menlo, monospace'; ctx.fillStyle = css(C.dim);
  ctx.fillText('car', CAR.x, CAR.y - 8);
}

// -- the words

const say = document.getElementById('say');
const sub = document.getElementById('brain-sub');
const record = await (await fetch('../evidence/record.json')).json();
const spent = Math.round(record.scenes.crosses['ms a moment, median']);
sub.textContent = `${brain.neurons.toLocaleString('en')} neurons · ${brain.synapses.toLocaleString('en')} synapses · ${spent} ms a moment on a laptop CPU`;
const set = (node, html) => { if (node.innerHTML !== html) node.innerHTML = html; };

function words(i) {
  const m = ms[i];
  const first = m.blocked.findIndex(Boolean);
  if (i < 21) return 'A child walks towards the road. The car\'s eyes see it.';
  if (!m.seen && first < 0) return 'A van hides the child. The brain keeps it on its <span class="held">map</span>, walking on.';
  if (!m.seen) return `The brain <span class="imagine">imagines</span> the hidden child in the car's way in ${m.futures[first].h} s. <span class="red">The car brakes.</span>`;
  if (m.speed > 0.05 && i < 55) return 'The child steps out where the brain expected it.';
  if (m.child[1] < run.lane[1]) return '<span class="calm">The car stops in time.</span> The child crosses.';
  return 'The child is across. The car drives on.';
}
// -- the film

const end = document.getElementById('end');
async function frame(k) {
  const { t, card } = plan[Math.min(k, plan.length - 1)];
  const i = Math.min(Math.floor(t), ms.length - 1), j = Math.min(i + 1, ms.length - 1);
  crossing.playing = false;
  crossing.t = t;
  camera(t, lerp(ms[i].front, ms[j].front, t - i));
  drawBrain(t);
  set(say, words(i));
  end.style.opacity = String(card);
  await frames(2);
}
window.film = { fps: FPS, frames: plan.length, frame, ready: true };
await frame(0);
