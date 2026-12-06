// The car's whole brain on a canvas, a brain seen from the side: the two eyes above it, the map's
// eight regions and their synapses, the four imagined maps, and the car's speed and brake below.
// The live page and the video draw the brain with it.
//
//   const brain = makeBrain(canvas, meta, { text: 1 });  // canvas 920 x 950; text: label size
//   brain.draw(t, moments, states);
//
// `moments` are the drive's records (decodeMoment of street.js), `states` the brain after each of
// them (brain_of of tools/drive.py, passed once through decodeBrain). A neuron's light is its
// activity as the moment's settle left it; a synapse's light is the activity of its presynaptic
// neuron (every synapse of the map passes activity one for one); the imagined maps are the drive's
// own forecasts. Between two moments a region goes from what the last settle left (the map carries
// it) to what this one leaves, in the order the settle runs: the eyes' report arrives, the sheet
// settles, its synapses fire onto where and what, the map runs forward.
import { brainColor } from './cadence-palette.js';

export const W = 920, H = 950;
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
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** The brain after a moment (drive.brain_of), ready to draw: each region's activity as a map from
 *  neuron to activity, the clock and the cells both eyes see as bytes. */
export function decodeBrain(s, count) {
  const sparse = (r) => new Map(r.on.map((n, k) => [n, r.v[k]]));
  const sight = new Uint8Array(count), packed = bytes(s.sight);
  for (let c = 0; c < count; c++) sight[c] = (packed[c >> 3] >> (7 - (c & 7))) & 1;
  return { map: sparse(s.map), where: sparse(s.where), doubt: sparse(s.doubt), clock: bytes(s.clock),
    what: s.what, write: s.write, sight, motion: s.motion };
}

export function makeBrain(canvas, meta, { text = 1 } = {}) {
  const ctx = canvas.getContext('2d');
  const [NX, NY] = meta.cells, WIDTH = meta.units, COUNT = NX * NY;
  const CELL = (meta.plane[1] - meta.plane[0]) / NX;
  const font = (px, bold = false) => `${bold ? '600 ' : ''}${Math.round(px * text)}px ui-monospace, Menlo, monospace`;
  // activity of the sheet and of what that draws at full light: the largest of the drive crosses,
  // raised if a drive goes higher
  let TOP = 0.01, WHAT = 0.02;

  // -- the layout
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
  const world = (S, x, y) => [S.x0 + ((x - meta.plane[0]) / CELL) * S.pc, S.y0 + ((meta.plane[3] - y) / CELL) * S.pc];
  function row(u, v) { const [x, y] = P(u, v); return [0, 1, 2, 3].map((k) => [x + (k - 1.5) * 15, y]); }
  const ROWS = { what: row(0.6, 0.735), lost: row(0.78, 0.735), reference: row(0.6, 0.83) };

  // the imagined maps: four copies of the map run forward, each shown around the van, from x 12 m
  // to 36 m and y -3.5 m to 7.5 m
  const IM = { pc: 3.6, first: 56, cells: 48, low: 5, rows: 22, u: 0.31, v: 0.545 };
  IM.x = meta.plane[0] + IM.first * CELL;
  const crops = [0, 1, 2, 3].map((k) => {
    const w = IM.cells * IM.pc, h = IM.rows * IM.pc, [cx, cy] = P(IM.u, IM.v);
    const x0 = cx - w - 6 + (k % 2) * (w + 12), y0 = cy - h - 12 + Math.floor(k / 2) * (h + 26);
    return { x0, y0, w, h };
  });
  const cropXY = (q, x, y) => [q.x0 + ((x - meta.plane[0]) / CELL - IM.first) * IM.pc,
    q.y0 + ((meta.plane[3] - y) / CELL - (NY - IM.low - IM.rows)) * IM.pc];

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
    for (const y of [0, meta.lane[1]]) { const [x0, yy] = world(S, meta.plane[0], y); c.beginPath(); c.moveTo(x0, yy); c.lineTo(x0 + S.w, yy); c.stroke(); }
    for (const [, x0, x1, y0, y1] of meta.vehicles) { const [a, b] = world(S, x0, y1), [d, e] = world(S, x1, y0); c.strokeRect(a, b, d - a, e - b); }

    // the names, only of what the story needs: the map and what it imagines
    c.textBaseline = 'alphabetic'; c.textAlign = 'left';
    c.font = font(16, true);
    c.fillStyle = css(C.signal, 0.95); c.fillText('map of the street', R.map.x0, R.map.y0 - 10);
    c.fillStyle = css(C.imagine, 0.95); c.fillText('imagines the next 2 s', crops[0].x0, crops[0].y0 - 18 - 12 * text);
    c.font = font(13);
    crops.forEach((q, k) => {
      c.fillStyle = css(C.imagine, 0.8);
      c.fillText(`+${[0.5, 1, 1.5, 2][k]} s`, q.x0, q.y0 - 6);
      c.strokeStyle = 'rgba(171,145,207,0.25)'; c.strokeRect(q.x0 - 0.5, q.y0 - 0.5, q.w + 1, q.h + 1);
      c.strokeStyle = 'rgba(132,158,165,0.25)';
      for (const y of [0, meta.lane[1]]) { const [x0, yy] = cropXY(q, IM.x, y); c.beginPath(); c.moveTo(x0, yy); c.lineTo(x0 + q.w, yy); c.stroke(); }
      for (const [, x0, x1, y0, y1] of meta.vehicles) { const [a, b] = cropXY(q, x0, y1), [d, e] = cropXY(q, x1, y0); c.strokeRect(a, b, d - a, e - b); }
    });
    c.font = font(16, true);
    c.fillStyle = css(C.child, 0.95); c.textAlign = 'right'; c.fillText('eyes', EY.x0 - 14, EY.y[1] + 2 + 3 * (text - 1));
  })();

  // -- one frame of the brain
  // a glow: a soft disc of a hue, drawn once and then placed, scaled and faded
  const sprites = new Map();
  function sprite(hue) {
    const key = hue.join(',');
    if (!sprites.has(key)) {
      const s = document.createElement('canvas'); s.width = s.height = 64;
      const c = s.getContext('2d'), g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, css(hue, 1)); g.addColorStop(1, css(hue, 0));
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
      sprites.set(key, s);
    }
    return sprites.get(key);
  }
  function glowDot(x, y, r, hue, a, halo = 0) {
    if (halo) {
      ctx.globalAlpha = clamp(0.22 * a, 0, 1);
      ctx.drawImage(sprite(hue), x - halo, y - halo, 2 * halo, 2 * halo);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = css(hue, clamp(a, 0, 1));
    ctx.fillRect(x - r / 2, y - r / 2, r, r);
  }

  // what both eyes see on the map and the clock, a layer a moment: drawn once, placed every frame
  function layer(S, paint) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(S.w); c.height = Math.ceil(S.h);
    paint(c.getContext('2d'), (k) => { const [x, y] = cellXY(S, k); return [x - S.x0, y - S.y0]; });
    return c;
  }
  function sightOf(s) {
    return s.sightLayer ||= layer(R.map, (c, at) => {
      c.fillStyle = 'rgba(220,243,244,0.045)';
      for (let k = 0; k < COUNT; k++) if (s.sight[k]) { const [x, y] = at(k); c.fillRect(x - R.map.pc / 2, y - R.map.pc / 2, R.map.pc, R.map.pc); }
    });
  }
  function clockOf(s) {
    return s.clockLayer ||= layer(R.clock, (c, at) => {
      for (let k = 0; k < COUNT; k++) {
        const v = s.clock[k] / 255;
        if (v > 0.02) { const [x, y] = at(k); c.fillStyle = css(C.clock, 0.32 * v); c.fillRect(x - 0.6, y - 0.6, 1.2, 1.2); }
      }
    });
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
  function drawCar(t, ms) {
    const i = Math.min(Math.floor(t), ms.length - 1), j = Math.min(i + 1, ms.length - 1);
    const m = ms[i], speed = lerp(m.speed, ms[j].speed, t - i) * 3.6, braking = m.accel < 0;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.font = font(52, true); ctx.fillStyle = css(C.white);
    const value = String(Math.round(speed)), base = CAR.y + 50 + 30 * (text - 1);
    ctx.fillText(value, CAR.x, base);
    const w = ctx.measureText(value).width;
    ctx.font = font(18); ctx.fillStyle = css(C.dim);
    ctx.fillText('km/h', CAR.x + w + 10, base);
    const bx = CAR.x + 200 + 40 * (text - 1);
    ctx.font = font(16, true);
    ctx.fillStyle = braking ? css(C.danger) : 'rgba(132,158,165,0.5)';
    const by = CAR.y + 22 + 20 * (text - 1);
    ctx.fillText('brake', bx, by);
    ctx.fillStyle = '#16272d'; ctx.fillRect(bx, by + 12, 200, 10 * text);
    if (braking) { ctx.fillStyle = css(C.danger); ctx.fillRect(bx, by + 12, 200 * Math.min(1, -m.accel / 8 * 2), 10 * text); }
    ctx.font = font(16, true); ctx.fillStyle = css(C.dim);
    ctx.fillText('car', CAR.x, CAR.y - 8);
  }

  function draw(t, ms, states) {
    const n = Math.min(ms.length, states.length);
    if (!n) { ctx.clearRect(0, 0, W, H); ctx.drawImage(still, 0, 0); return; }
    t = clamp(t, 0, n - 1);
    const i = Math.floor(t), f = t - i;
    const m = ms[i], s = states[i], before = i ? states[i - 1] : null, mb = i ? ms[i - 1] : null;
    // the settle's sweeps within the moment: what arrives, the sheet, the synapses, the futures
    const fA = span(f, 0, 0.3), fB = ease(span(f, 0.15, 0.5)), fC = span(f, 0.42, 0.85), fD = span(f, 0.6, 1);
    const hue = m.seen ? C.signal : C.memory;
    const hueBefore = mb && !mb.seen ? C.memory : C.signal;
    for (const v of s.map.values()) TOP = Math.max(TOP, v);
    WHAT = Math.max(WHAT, ...s.what);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(still, 0, 0);
    ctx.globalCompositeOperation = 'lighter';

    // each region glows with its own activity: the sheet's summed activity, where's, doubt's, what's
    const S = R.map;
    const sum = (mp) => { let x = 0; for (const v of mp.values()) x += v; return x; };
    const mapLevel = clamp(sum(s.map) / TOP / 4, 0, 1), whereLevel = clamp(sum(s.where) / TOP / 4, 0, 1);
    const doubtLevel = clamp(s.doubt.size / 12, 0, 1), whatLevel = clamp(s.what[0] / WHAT, 0, 1);
    plate(S, hue, 0.55 * mapLevel + 0.35 * Math.sin(Math.PI * fB) * mapLevel);
    plate(R.where, hue, whereLevel * (0.4 + 0.5 * ease(span(fC, 0.5, 1))));
    plate(R.doubt, C.doubt, 0.7 * doubtLevel);
    plate({ x0: ROWS.what[0][0] - 10, y0: ROWS.what[0][1] - 10, w: 65, h: 20 }, C.what, whatLevel * (0.5 + 0.4 * ease(span(fC, 0.5, 1))));
    plate(R.clock, C.clock, 0.25);
    const grid = { x0: crops[0].x0, y0: crops[0].y0, w: crops[1].x0 + crops[1].w - crops[0].x0, h: crops[2].y0 + crops[2].h - crops[0].y0 };
    plate(grid, m.blocked.some(Boolean) ? C.danger : C.imagine, 0.35 + 0.4 * Math.sin(Math.PI * fD));

    // what both eyes see, on the map: the settle holds those cells at zero unless the eyes' report writes them
    ctx.drawImage(sightOf(s), S.x0, S.y0);

    // the eyes, and their report arriving at the cells it writes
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
    const sheetNow = s.map, sheetThen = before ? before.map : new Map();
    for (const nrn of new Set([...sheetNow.keys(), ...sheetThen.keys()])) {
      const a = Math.sqrt((sheetThen.get(nrn) || 0) / TOP), b = Math.sqrt((sheetNow.get(nrn) || 0) / TOP); // brighter with activity, on a square root so faint activity shows
      const [x, y] = unitXY(S, nrn);
      if (a > 0 && fB < 1) glowDot(x, y, 3.6, hueBefore, 0.9 * a * (1 - fB), 15);
      if (b > 0) glowDot(x, y, 3.6, hue, 0.95 * b * fB, 17);
      const moved = Math.abs(b - a) * Math.sin(Math.PI * fB);
      if (moved > 0.02) glowDot(x, y, 1.6, C.white, 0.7 * moved, 6);
    }

    // the synapses fire: every active neuron of the sheet onto its cell's where neuron and its unit's what neuron
    for (const [nrn, v] of sheetNow) {
      const a = Math.sqrt(v / TOP);
      for (const path of [toWhere(nrn), toWhat(nrn)]) {
        ctx.strokeStyle = css(hue, 0.05 + 0.3 * a * (fC > 0 ? 1 - 0.5 * fC : 0.3));
        ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(...path[0]); ctx.quadraticCurveTo(...path[1], ...path[2]); ctx.stroke();
        if (fC > 0 && fC < 1) { const [x, y] = along(path, ease(fC)); glowDot(x, y, 2.4, C.white, 0.9 * a, 7); }
      }
    }
    // where and what settle on the sheet
    const fR = ease(span(fC, 0.55, 1));
    const whereNow = s.where, whereThen = before ? before.where : new Map();
    for (const c of new Set([...whereNow.keys(), ...whereThen.keys()])) {
      const a = Math.sqrt((whereThen.get(c) || 0) / TOP), b = Math.sqrt((whereNow.get(c) || 0) / TOP), [x, y] = cellXY(R.where, c);
      glowDot(x, y, 2.4, hue, lerp(a, b, fR), 8);
    }
    const whatNow = s.what, whatThen = before ? before.what : [0, 0, 0, 0];
    ROWS.what.forEach(([x, y], k) => {
      const v = lerp(whatThen[k], whatNow[k], fR) / WHAT;
      if (v > 0.01) glowDot(x, y, 6, C.what, 0.95 * v, 18);
    });
    // doubt: a one where the map holds a thing that was not seen to be there; the clock: the moments since a sense wrote a cell
    const doubtNow = s.doubt, doubtThen = before ? before.doubt : new Map();
    for (const c of new Set([...doubtNow.keys(), ...doubtThen.keys()])) {
      const v = lerp(doubtThen.get(c) || 0, doubtNow.get(c) || 0, fB), [x, y] = cellXY(R.doubt, c);
      if (v > 0) glowDot(x, y, 2.2, C.doubt, v, 6);
    }
    if (before && fB < 1) { ctx.globalAlpha = 1 - fB; ctx.drawImage(clockOf(before), R.clock.x0, R.clock.y0); }
    ctx.globalAlpha = fB; ctx.drawImage(clockOf(s), R.clock.x0, R.clock.y0); ctx.globalAlpha = 1;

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
      let ax = 0, ay = 0, aw = 0;
      for (const [nrn, v] of sheetNow) { const [x, y] = unitXY(S, nrn); ax += x * v; ay += y * v; aw += v; }
      return aw ? [ax / aw, ay / aw] : centre(S);
    })();
    crops.forEach((q, k) => {
      const fu = m.futures[k], fb = mb ? mb.futures[k] : null;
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
      const bx = CAR.x + 260 + 40 * (text - 1);
      const path = curve([q.x0 + q.w / 2, q.y0 + q.h], [bx, CAR.y + 52], [q.x0 + q.w / 2, CAR.y + 40]);
      ctx.strokeStyle = css(C.danger, 0.4); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(...path[0]); ctx.quadraticCurveTo(...path[1], ...path[2]); ctx.stroke();
      if (fD > 0) { const [x, y] = along(path, ease(fD)); glowDot(x, y, 3, C.danger, 0.95, 10); }
    }
    ctx.globalCompositeOperation = 'source-over';
    drawCar(t, ms);
  }

  /** Where each part lies on the canvas, for the page's explanations: [x, y, w, h]. */
  const box = (S, pad = 6) => [S.x0 - pad, S.y0 - pad, S.w + 2 * pad, S.h + 2 * pad];
  const rowBox = (pts) => [pts[0][0] - 10, pts[0][1] - 10, pts[3][0] - pts[0][0] + 20, 20];
  const parts = {
    eyes: [EY.x0 - 70, EY.y[0] - 6, EY.w + 76, EY.y[1] + EY.h - EY.y[0] + 12],
    map: box(R.map, 8), imagines: [crops[0].x0 - 6, crops[0].y0 - 40, crops[1].x0 + crops[1].w - crops[0].x0 + 12, crops[2].y0 + crops[2].h - crops[0].y0 + 46],
    where: box(R.where), doubt: box(R.doubt), clock: box(R.clock), held: box(R.held),
    what: rowBox(ROWS.what), lost: rowBox(ROWS.lost), reference: rowBox(ROWS.reference),
    car: [CAR.x - 6, CAR.y - 30, 460, 96],
  };
  draw(0, [], []);
  return { draw, parts };
}
