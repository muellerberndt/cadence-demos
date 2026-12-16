// The live parrot's whole brain, drawn as a brain seen from the side (the drawing of the demos' brain
// views, atari-arcade/web/brainview.js). Every light on it is the brain's measured state, sent by the
// live host (parrotlive/page.py, `view`) at each of its moments:
//   neurons     each drawn neuron's settled activation; every few moments the moment's settle replayed
//               from rest, sweep by sweep, so the wave of activity runs from the senses into the cortex
//   tracts      a sample of each tract's strongest synapses, lit by the message each carries (weight x
//               the presynaptic neuron's activation); the apical returns (top-down) in their own colour
//   plasticity  a synapse whose weight moved since the last moment flashes gold
//   settle      each region's largest movement at each sweep of the replay: the senses settle within a
//               few sweeps, the deep apical cortex last
//   records     (a brain of records, parrotlive/symbols.py) its newest records of bound moments, each the colour
//               of the thing seen, a gold ring where a pistachio paid it, a cross where none came; the records
//               its last answer came from lit
//   recall      the recall memory's synaptic slots, one a record (the colour of the thing seen with it,
//               a ring as deep as the record), the share of the last read each gave (a gold glow and a
//               beam into the recall neurons), a new record flashing in
// The outline, its folds and the places of the regions are drawing, not data. Regions are named for the
// role their population plays in the composition, not as claims of anatomy.

import { brainColor } from './cadence-palette.js';

const W = 960, H = 540;
const SIGNAL = brainColor('signal'), INHIBIT = brainColor('inhibit'), GOLD = brainColor('memory'), GREEN = brainColor('recall'),
  BONE = brainColor('white'), DIM = brainColor('dim'), REST = brainColor('rest'), VIOLET = brainColor('trace');
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const quad = (p0, p1, p2, t) => [(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0],
  (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]];

function glowSprite(c) {
  const g = document.createElement('canvas'); g.width = g.height = 48;
  const x = g.getContext('2d'), r = x.createRadialGradient(24, 24, 1, 24, 24, 23);
  r.addColorStop(0, 'rgba(255,255,255,0.95)'); r.addColorStop(0.14, rgba(c, 0.9)); r.addColorStop(0.42, rgba(c, 0.3)); r.addColorStop(1, rgba(c, 0));
  x.fillStyle = r; x.fillRect(0, 0, 48, 48);
  return g;
}

// Where each population sits (the view's 960 x 540 units; the beak is to the left). A sheet lays its
// neurons in rows along a curve; a grid is a sense, one cell a neuron.
const PLACE = {
  sensory: { grid: [806, 132, 98, 152], cols: 16, label: 'SENSES', sub: 'what it sees and hears, coded' },
  'sensory/eyes': { grid: [806, 132, 98, 56], cols: 14, label: 'EYES', sub: 'what it sees' },
  'sensory/ear': { grid: [806, 236, 98, 48], cols: 16, label: 'EAR', sub: 'what it hears' },
  module_0: { curve: [[612, 178], [694, 96], [776, 126]], rows: 4, step: [0, 13], label: 'CORTEX 1', sub: 'sensory codes' },
  code: { curve: [[612, 178], [694, 96], [776, 126]], rows: 4, step: [0, 13], label: 'LEARNED CODE', sub: 'what things mean to it' },
  module_1: { curve: [[452, 126], [530, 48], [606, 70]], rows: 4, step: [0, 13], label: 'CORTEX 2 · APICAL', sub: 'deep, slow: binds' },
  association: { curve: [[438, 262], [548, 196], [664, 246]], rows: 4, step: [0, 13], label: 'ASSOCIATION', sub: 'where it all meets' },
  prefrontal: { curve: [[178, 292], [150, 154], [300, 96]], rows: 4, step: [13, 6], label: 'PREFRONTAL', sub: 'what it holds' },
  'history/0': { curve: [[200, 332], [300, 340], [410, 332]], rows: 1, step: [0, 0] },
  'history/1': { curve: [[200, 346], [300, 354], [410, 346]], rows: 1, step: [0, 0] },
  'history/2': { curve: [[200, 360], [300, 368], [410, 360]], rows: 1, step: [0, 0] },
  recall: { curve: [[470, 352], [574, 300], [684, 350]], rows: 3, step: [0, 9], label: 'RECALL MEMORY', sub: 'sounds bound to things' },
  next: { curve: [[712, 384], [792, 424], [866, 378]], rows: 2, step: [0, 9], label: 'FORECAST', sub: 'the next moment' },
  motor: { curve: [[414, 66], [392, 158], [352, 254]], rows: 2, step: [12, 0], label: 'VOICE · HEAD', sub: '' },
};
// A brain of records (parrotlive/symbols.py) draws each sense apart and its cortex modules beside the learned code: the
// senses stacked down the back of the head, cortex 1 above the association (where cortex 2 sits in the older brains)
const RECORDS_PLACE = {
  'sensory/eyes': { grid: [806, 136, 98, 30], cols: 20, label: 'EYES', sub: 'colour, shape, material, size' },
  'sensory/asked': { grid: [806, 190, 98, 24], cols: 25, label: 'QUESTION', sub: 'the button pressed' },
  'sensory/ear': { grid: [806, 240, 98, 24], cols: 25, label: 'EAR', sub: 'what it hears' },
  'sensory/voice': { grid: [806, 290, 98, 24], cols: 25, label: 'OWN VOICE', sub: 'what it says' },
  code: { ...PLACE.code, sub: 'what things mean' },
  module_0: { ...PLACE.module_1, label: 'CORTEX 1', sub: 'a deeper code' },
  association: { ...PLACE.association, label: 'ASSOCIATION · CORTEX 2', sub: 'where it all meets' },
  recall: { ...PLACE.recall, sub: 'what it recalls' },
  motor: { ...PLACE.motor, label: 'TURN', sub: 'speak or stay quiet' },
};
// A brain that also learned when to speak: its clock and its sense of a question under the other senses, set closer, and
// the region that reads them beside the turn
const timed = (name, y, h) => ({ ...RECORDS_PLACE[name], grid: [806, y, 98, h] });
const TIMED_PLACE = {
  'sensory/eyes': timed('sensory/eyes', 136, 26), 'sensory/asked': timed('sensory/asked', 182, 20),
  'sensory/ear': timed('sensory/ear', 222, 20), 'sensory/voice': timed('sensory/voice', 262, 20),
  'sensory/now': { grid: [806, 302, 98, 9], cols: 26, label: 'CLOCK', sub: 'how long since a voice' },
  'sensory/asks': { grid: [806, 331, 98, 9], cols: 7, label: 'A QUESTION?', sub: 'how near to one it knows' },
  timing: { curve: [[356, 96], [336, 176], [292, 250]], rows: 3, step: [-13, 0], label: 'TIMING', sub: 'when to speak' },
  motor: { ...RECORDS_PLACE.motor, sub: 'quiet, answer, repeat, name' },
};
const TIMED_LABEL_AT = { 'sensory/eyes': [806, 130], 'sensory/asked': [806, 176], 'sensory/ear': [806, 216], 'sensory/voice': [806, 256],
  'sensory/now': [806, 296], 'sensory/asks': [806, 325], next: [742, 372], timing: [196, 270] };
// where each region's label stands (the view's units); a sense's label above its grid
const LABEL_AT = { sensory: [806, 122], 'sensory/eyes': [806, 122], 'sensory/ear': [806, 304], module_0: [700, 202], code: [606, 104],
  module_1: [470, 34], association: [470, 186], prefrontal: [172, 94], recall: [452, 452], next: [742, 364], motor: [250, 50] };
const RECORDS_LABEL_AT = { 'sensory/eyes': [806, 130], 'sensory/asked': [806, 184], 'sensory/ear': [806, 234], 'sensory/voice': [806, 284],
  module_0: [470, 34], recall: [524, 318] };
// the settle plot's lines: a region (or several) and its colour
const LINES = [
  { names: ['sensory', 'sensory/eyes', 'sensory/asked', 'sensory/ear', 'sensory/voice'], label: 'senses', c: DIM },
  { names: ['module_0'], label: 'cortex 1', c: SIGNAL },
  { names: ['code'], label: 'learned code', c: SIGNAL },
  { names: ['module_1'], label: 'cortex 2', c: VIOLET },
  { names: ['association'], label: 'association', c: GOLD },
  { names: ['motor'], label: 'voice', c: BONE },
  { names: ['timing'], label: 'timing', c: GREEN },
];
const TOP_DOWN = new Set(['motor>module_0', 'motor>module_1', 'motor>association', 'association>module_1', 'module_1>module_0']);

export class CortexView {
  constructor(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * this.dpr; canvas.height = H * this.dpr;
    this.sprites = { pos: glowSprite(SIGNAL), neg: glowSprite(INHIBIT), gold: glowSprite(GOLD), green: glowSprite(GREEN), violet: glowSprite(VIOLET) };
    this.graph = null; this.act = null; this.shown = null; this.weights = null; this.flash = null;
    this.replay = null; this.replayAt = 0; this.lastReplay = null;
    this.view = {}; this.momentAt = 0; this.wash = 0; this.said = null; this.saidAt = 0; this.heardAt = 0; this.hearing = false;
    this.on = true; this.slots = []; this.slotCount = 0; this.newAt = 0;
  }

  /** The recall memory as the host reports it (`memory()`): its slots, oldest first. */
  memory(m) {
    if (!m) return;
    if ((m.count || 0) > this.slotCount) this.newAt = performance.now();
    this.slotCount = m.count || 0; this.slots = m.slots || [];
  }

  /** The graph the host describes (`describe().view`) and the motor's units (`voice`, `head`). */
  setup(graph, { voice = [], head = [], school = null } = {}) {
    this.graph = graph; this.voice = voice; this.head = head;
    this.records = school === 'symbols'; // its memory panel shows the records of bound moments, not recall slots
    this.pops = Object.fromEntries(graph.populations.map((p) => [p.name, p]));
    const recordsBrain = this.records && !this.pops.module_1;
    const hasTiming = !!this.pops.timing;
    this.place = recordsBrain ? { ...PLACE, ...RECORDS_PLACE, ...(hasTiming ? TIMED_PLACE : {}) } : PLACE;
    this.labelAt = recordsBrain ? { ...LABEL_AT, ...RECORDS_LABEL_AT, ...(hasTiming ? TIMED_LABEL_AT : {}) } : LABEL_AT;
    if (recordsBrain && !this.pops.module_0) this.place.association = { ...PLACE.association, label: 'ASSOCIATION', sub: 'the cortex: where it all meets' };
    this.lines = recordsBrain // (in the order the senses' drive reaches them: the code, then cortex 1)
      ? [0, 2, 1, 3, 4, 5, ...(this.pops.timing ? [6] : [])].map((i) => LINES[i]).map((L) => (L.names[0] === 'motor' ? { ...L, label: 'turn' } : L)) : LINES.slice(0, 6);
    const pos = new Array(graph.populations.reduce((n, p) => n + p.count, 0));
    for (const p of graph.populations) {
      const pl = this.place[p.name]; if (!pl) continue;
      if (pl.grid) {
        const [x, y, w, h] = pl.grid, cols = pl.cols, rows = Math.ceil(p.count / cols);
        for (let i = 0; i < p.count; i++) pos[p.start + i] = [x + ((i % cols) + 0.5) * w / cols, y + (Math.floor(i / cols) + 0.5) * h / rows];
        p.cell = [w / cols, h / rows];
      } else {
        const per = Math.ceil(p.count / pl.rows);
        for (let i = 0; i < p.count; i++) {
          const r = Math.floor(i / per), t = ((i % per) + 0.5) / per, sh = pl.curve.map(([a, b]) => [a + r * pl.step[0], b + r * pl.step[1]]);
          pos[p.start + i] = quad(...sh, t);
        }
      }
    }
    this.pos = pos;
    const centre = [520, 220];
    this.edgeGeom = graph.edges.map(([s, t]) => {
      const S = pos[s] || centre, P = pos[t] || centre, mid = [(S[0] + P[0]) / 2, (S[1] + P[1]) / 2];
      return { S, P, C: [lerp(mid[0], centre[0], 0.3), lerp(mid[1], centre[1], 0.3)] };
    });
    this.edgeKind = new Uint8Array(graph.edges.length); // 0 forward, 1 top-down (apical)
    for (const tr of graph.tracts) if (TOP_DOWN.has(`${tr.from}>${tr.to}`)) this.edgeKind.fill(1, tr.start, tr.start + tr.count);
    this.flash = new Float32Array(graph.edges.length);
  }

  /** One moment of the brain: the reply's `view` and its arrays (view_act, view_w, view_replay). */
  update(view, arrays, { said = null, hearing = false, reward = false } = {}) {
    if (!this.graph || !view || !arrays?.view_act) return;
    this.view = view; this.momentAt = performance.now(); this.hearing = hearing;
    this.act = arrays.view_act;
    const w = arrays.view_w;
    if (w?.length === this.flash.length) {
      if (this.weights) for (let i = 0; i < w.length; i++) { const d = Math.abs(w[i] - this.weights[i]); if (d > (view.change || 1e-4)) this.flash[i] = Math.min(1, 0.4 + d * 300); }
      this.weights = w;
    }
    if (view.replay && arrays.view_replay) {
      const n = this.act.length, R = view.replay;
      this.replay = { ...R, data: arrays.view_replay, n }; this.lastReplay = this.replay; this.replayAt = performance.now();
    }
    if (said) { this.said = said; this.saidAt = performance.now(); }
    if (reward) this.wash = 1;
  }

  /** The activations to draw now: a frame of the replay while it plays, else the settled state. */
  current(now) {
    if (!this.act) return { act: null, sweep: null };
    let src = this.act, sweep = null, live = false;
    const R = this.replay;
    if (R) {
      const k = Math.floor((now - this.replayAt) / 45);
      if (k < R.frames) { src = R.data.subarray(k * R.n, (k + 1) * R.n); sweep = { of: R.sweep_of_frame[k], sweeps: R.sweeps }; live = true; } else this.replay = null;
    }
    if (!this.shown || this.shown.length !== src.length) this.shown = Float32Array.from(src);
    const s = this.shown;
    for (let i = 0; i < src.length; i++) s[i] = live ? src[i] : lerp(s[i], src[i], 0.2);
    return { act: s, sweep };
  }

  frame() {
    if (!this.on || !this.graph) return;
    const now = performance.now(), ctx = this.ctx, t = now / 1000;
    const { act, sweep } = this.current(now);
    this.wash *= 0.97;
    for (let i = 0; i < this.flash.length; i++) this.flash[i] *= 0.92;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.save(); ctx.translate(28, 46); ctx.scale(0.93, 0.93); // (the brain below the row of chips)
    this.silhouette(ctx);
    if (this.wash > 0.02) this.reward(ctx);
    if (act) {
      ctx.globalCompositeOperation = 'lighter';
      this.glow(ctx, act);
      this.tracts(ctx, act, t);
      this.neurons(ctx, act);
      ctx.globalCompositeOperation = 'source-over';
    }
    this.recallSlots(ctx, now);
    this.labels(ctx);
    ctx.restore();
    this.hud(ctx, sweep, now);
  }

  silhouette(ctx) {
    if (!this.outline) {
      const p = new Path2D();
      p.moveTo(150, 330); p.bezierCurveTo(108, 250, 120, 120, 230, 72); p.bezierCurveTo(330, 26, 520, 22, 640, 52);
      p.bezierCurveTo(780, 86, 920, 160, 916, 268); p.bezierCurveTo(910, 320, 870, 352, 820, 362);
      p.bezierCurveTo(740, 372, 690, 352, 640, 372); p.bezierCurveTo(600, 386, 560, 372, 520, 380);
      p.bezierCurveTo(430, 392, 330, 400, 250, 380); p.bezierCurveTo(200, 368, 168, 356, 150, 330);
      this.outline = p;
      const c = new Path2D(); c.moveTo(700, 368); c.bezierCurveTo(720, 446, 880, 452, 890, 360); c.bezierCurveTo(840, 380, 760, 382, 700, 368);
      this.cerebellum = c;
      const b = new Path2D(); b.moveTo(540, 372); b.bezierCurveTo(548, 440, 560, 500, 576, 540); b.lineTo(626, 540); b.bezierCurveTo(616, 480, 616, 420, 630, 372);
      this.stem = b;
    }
    const g = ctx.createRadialGradient(500, 210, 30, 500, 230, 480);
    g.addColorStop(0, rgba(REST, 0.75)); g.addColorStop(1, rgba(REST, 0.5));
    ctx.fillStyle = g; ctx.fill(this.outline);
    ctx.fillStyle = rgba(REST, 0.6); ctx.fill(this.cerebellum); ctx.fill(this.stem);
    ctx.lineWidth = 1.4; ctx.strokeStyle = rgba(DIM, 0.4);
    ctx.stroke(this.outline); ctx.stroke(this.cerebellum); ctx.stroke(this.stem);
  }

  reward(ctx) { // a pistachio: the reward the brain takes at its next moment, a gold wash from the middle
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const r = 120 + (1 - this.wash) * 460, g = ctx.createRadialGradient(540, 300, 4, 540, 300, r);
    g.addColorStop(0, rgba(GOLD, 0.24 * this.wash)); g.addColorStop(0.6, rgba(GOLD, 0.07 * this.wash)); g.addColorStop(1, rgba(GOLD, 0));
    ctx.fillStyle = g; ctx.clip(this.outline); ctx.fillRect(0, 0, W, H); ctx.restore();
  }

  mean(act, name) { const p = this.pops[name]; if (!p) return 0; let a = 0; for (let i = 0; i < p.count; i++) a += Math.abs(act[p.start + i]); return a / p.count; }

  glow(ctx, act) { // each region glows with its mean activation
    const blob = (x, y, rx, ry, c, m) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, rx); g.addColorStop(0, rgba(c, 0.3 * clamp(m * 1.4))); g.addColorStop(1, rgba(c, 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rx, 0, 7); ctx.fill(); ctx.restore();
    };
    if (this.place.module_0 === PLACE.module_0) blob(694, 140, 110, 60, SIGNAL, this.mean(act, 'module_0'));
    else { blob(530, 88, 110, 56, SIGNAL, this.mean(act, 'module_0')); blob(694, 140, 110, 60, SIGNAL, this.mean(act, 'code')); }
    blob(530, 88, 110, 56, VIOLET, this.mean(act, 'module_1'));
    blob(550, 240, 130, 56, GOLD, this.mean(act, 'association'));
    blob(220, 200, 110, 110, SIGNAL, this.mean(act, 'prefrontal'));
    blob(578, 330, 110, 36, GREEN, 4 * this.mean(act, 'recall'));
  }

  tracts(ctx, act, t) {
    const E = this.graph.edges, G = this.edgeGeom, w = this.weights;
    if (!w) return;
    let top = 1e-9;
    for (let i = 0; i < E.length; i++) top = Math.max(top, Math.abs(w[i] * act[E[i][0]]));
    const buckets = new Map();
    for (let i = 0; i < E.length; i++) {
      const m = w[i] * act[E[i][0]], a = clamp(Math.abs(m) / top * 1.6);
      if (a < 0.04) continue;
      const col = this.edgeKind[i] ? 'td' : (m >= 0 ? 'ex' : 'ih'), level = Math.min(5, Math.floor(a * 6)), key = col + level;
      let b = buckets.get(key); if (!b) { b = { col, a: (level + 0.6) / 6, list: [] }; buckets.set(key, b); }
      b.list.push(i);
    }
    const COL = { ex: SIGNAL, ih: INHIBIT, td: VIOLET };
    for (const b of buckets.values()) {
      ctx.strokeStyle = rgba(COL[b.col], 0.5 * b.a); ctx.lineWidth = 0.5 + b.a;
      ctx.beginPath(); for (const i of b.list) { const g = G[i]; ctx.moveTo(...g.S); ctx.quadraticCurveTo(...g.C, ...g.P); } ctx.stroke();
    }
    // plasticity: synapses whose weight moved since the last moment flash gold
    for (let i = 0; i < E.length; i++) {
      const f = this.flash[i]; if (f < 0.05) continue;
      const g = G[i]; ctx.strokeStyle = rgba(GOLD, 0.85 * f); ctx.lineWidth = 1 + 2.2 * f;
      ctx.beginPath(); ctx.moveTo(...g.S); ctx.quadraticCurveTo(...g.C, ...g.P); ctx.stroke();
    }
    // impulses along the synapses that carry the largest messages
    ctx.setLineDash([3, 11]); ctx.lineDashOffset = -t * 70; ctx.strokeStyle = 'rgba(255,240,200,0.5)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0, n = 0; i < E.length && n < 24; i++) if (Math.abs(w[i] * act[E[i][0]]) > 0.5 * top) { const g = G[i]; ctx.moveTo(...g.S); ctx.quadraticCurveTo(...g.C, ...g.P); n++; }
    ctx.stroke(); ctx.setLineDash([]);
  }

  neurons(ctx, act) {
    const S = this.sprites, pos = this.pos;
    for (const p of this.graph.populations) {
      const pl = this.place[p.name]; if (!pl) continue;
      let top = 1e-6; for (let i = 0; i < p.count; i++) top = Math.max(top, Math.abs(act[p.start + i]));
      const scale = Math.max(top, 0.25);
      if (pl.grid) { // a sense: one cell a neuron, as bright as its input
        const [cw, ch] = p.cell;
        for (let i = 0; i < p.count; i++) {
          const v = act[p.start + i], m = clamp(Math.abs(v) / scale), q = pos[p.start + i];
          ctx.fillStyle = rgba(v >= 0 ? SIGNAL : INHIBIT, 0.08 + 0.85 * m); ctx.fillRect(q[0] - cw / 2 + 0.5, q[1] - ch / 2 + 0.5, cw - 1, ch - 1);
        }
        continue;
      }
      const small = p.name.startsWith('history') || p.name === 'recall' || p.name === 'next';
      const base = small ? 2.2 : 3.2, gain = small ? 6 : 9;
      const sprite = p.name === 'recall' ? S.green : p.name === 'module_1' ? S.violet : null;
      for (let i = 0; i < p.count; i++) {
        const v = act[p.start + i], m = clamp(Math.abs(v) / scale), R = base + gain * m, q = pos[p.start + i];
        ctx.globalAlpha = 0.25 + 0.75 * m;
        ctx.drawImage(sprite || (v >= 0 ? S.pos : S.neg), q[0] - R, q[1] - R, 2 * R, 2 * R);
      }
    }
    // the voice unit it chose: a gold ring
    const M = this.pops.motor;
    if (M && this.said && performance.now() - this.saidAt < 2500) {
      const k = this.voice.indexOf(this.said.said);
      if (k >= 0 && k < M.count) { const q = pos[M.start + k]; ctx.globalAlpha = 0.95; ctx.drawImage(S.gold, q[0] - 16, q[1] - 16, 32, 32); }
    }
    ctx.globalAlpha = 1;
  }

  recallSlots(ctx, now) {
    const show = this.slots.slice(-40), n = show.length, curve = [[452, 410], [574, 372], [700, 410]], beam = [574, 328];
    if (!n) return;
    const fresh = clamp(1 - (now - this.newAt) / 900);
    let best = null;
    show.forEach((sl, i) => {
      const [x, y] = quad(...curve, n === 1 ? 0.5 : i / (n - 1)), r = 6.5;
      if (sl.read > 0.02) {
        const a = clamp(sl.read * 3, 0.15, 0.9);
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = rgba(GOLD, a * 0.7); ctx.lineWidth = 1 + 3 * a; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(...beam); ctx.stroke();
        ctx.globalAlpha = a; ctx.drawImage(this.sprites.gold, x - 18, y - 18, 36, 36); ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        if (!best || sl.read > best.sl.read) best = { sl, x, y };
      }
      if (sl.hue !== undefined) {
        const hue = ((sl.hue * 180 / Math.PI) % 360 + 360) % 360;
        ctx.fillStyle = `hsl(${hue.toFixed(0)} ${(clamp(sl.chroma * 1.3) * 100).toFixed(0)}% ${(clamp(sl.light, 0.15, 0.9) * 100).toFixed(0)}%)`;
      } else ctx.fillStyle = rgba(DIM, 0.5);
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = rgba(BONE, clamp(0.3 + 0.5 * (sl.depth - 1), 0.3, 1)); ctx.lineWidth = clamp(0.8 + 2.4 * (sl.depth - 1), 0.8, 4); ctx.stroke();
      if (sl.paid > 0) { ctx.strokeStyle = rgba(GOLD, 1); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(x, y, r + 3.5, 0, 7); ctx.stroke(); } // paid: a pistachio
      else if (sl.refused) { ctx.strokeStyle = rgba(INHIBIT, 0.9); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4); ctx.stroke(); }
      if (i === n - 1 && fresh > 0) { ctx.strokeStyle = rgba(GREEN, fresh); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r + 4 + 10 * (1 - fresh), 0, 7); ctx.stroke(); }
    });
    const heard = (best?.sl.heard || []).filter((w) => w !== '<click>');
    if (heard.length && best.sl.read > 0.08) {
      ctx.font = '700 17px ui-monospace, monospace'; ctx.fillStyle = rgba(GOLD, 1); ctx.textAlign = 'center';
      ctx.fillText(heard[0].startsWith('~') ? '♪ your phrase' : `“${heard[0]}”`, best.x, best.y + 30); ctx.textAlign = 'start';
    }
  }

  labels(ctx) {
    const R = this.lastReplay?.regions || {};
    const text = (str, x, y, font, colour) => { // a dark rim keeps a label legible over the lit neurons
      ctx.font = font; ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(6,10,12,0.85)'; ctx.lineJoin = 'round';
      ctx.strokeText(str, x, y); ctx.fillStyle = colour; ctx.fillText(str, x, y);
      return x + ctx.measureText(str).width;
    };
    const BIG = '700 19px ui-monospace, monospace', SMALL = '16px ui-monospace, monospace', SENSE = '700 16px ui-monospace, monospace';
    // one place for each label (the brain's own units), with the settle of the deep regions beside it
    const AT = this.labelAt, roles = this.place !== PLACE;
    for (const [name, pl] of Object.entries(this.place)) {
      if (!pl.label || !this.pops[name] || !AT[name]) continue;
      const [x, y] = AT[name];
      if (name === 'recall' && this.records && !roles) continue; // (the records' label takes its place)
      if (name.startsWith('sensory/') && roles) { text(pl.label, x, y, SENSE, rgba(BONE, 0.95)); continue; } // (its role: the caption's)
      const label = name === 'recall' && this.slotCount && !this.records ? `${pl.label} · ${this.slotCount} SLOTS` : pl.label;
      const end = text(label, x, y, BIG, rgba(BONE, 0.95));
      const by = R[name]?.settled_by;
      if (roles) { // the brain of records: what each region is for (when each settles: the plot's)
        if (pl.sub) text(pl.sub, x, y + 19, SMALL, rgba(DIM, 1));
      } else if (by && ['module_0', 'module_1', 'association', 'motor'].includes(name)) {
        const sub = `settles by sweep ${by}`, colour = name === 'module_1' ? rgba(VIOLET, 1) : rgba(DIM, 1);
        if (name === 'module_1') text(` · ${sub}`, end, y, SMALL, colour); else text(sub, x, y + 19, SMALL, colour);
      }
    }
    if (this.pops['history/0']) text('WORKING MEMORY', 214, 326, BIG, rgba(BONE, 0.95));
    if (this.records && this.slotCount) { // the records of bound moments: what it saw, heard and said at once; a gold ring paid, a cross refused
      text(`RECORDS OF MOMENTS · ${this.slotCount}`, 452, 452, BIG, rgba(BONE, 0.95)); // (its legend is the caption's)
    }
    // the word it says, by its voice
    if (this.said && performance.now() - this.saidAt < 2500) {
      const s = this.said, str = s.kind === 'word' ? `“${s.said}”` : s.kind === 'sound' ? 'your phrase' : 'a call';
      text(str, 300, 292, '700 24px ui-monospace, monospace', rgba(GOLD, 1));
    }
  }

  hud(ctx, sweep, now) {
    const v = this.view || {}, fresh = clamp(1 - (now - this.momentAt) / 400);
    const chip = (x, y, text, c, on) => {
      ctx.font = '700 17px ui-monospace, monospace';
      const w = ctx.measureText(text).width + 24;
      ctx.fillStyle = rgba(c, on ? 0.2 : 0.06); ctx.strokeStyle = rgba(c, on ? 0.85 : 0.3);
      ctx.beginPath(); ctx.roundRect(x, y, w, 30, 15); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba(c, on ? 1 : 0.5); ctx.fillText(text, x + 12, y + 21);
      return x + w + 10;
    };
    let x = chip(12, 8, `LIVE · MOMENT ${v.moment ?? '–'}`, GREEN, fresh > 0.1);
    x = chip(x, 8, sweep ? `SETTLING · SWEEP ${sweep.of + 1}/${sweep.sweeps}` : `SETTLED IN ${v.sweeps ?? '–'} SWEEPS`, SIGNAL, !!sweep);
    if (this.hearing) x = chip(x, 8, 'HEARING', VIOLET, true);
    if (this.wash > 0.1) chip(x, 8, 'REWARD', GOLD, true);
    // the settle: each region's largest movement at each sweep, falling to the tolerance (dotted)
    const R = this.lastReplay, bx = 10, by = H - 150, bw = 380, bh = 140;
    ctx.fillStyle = 'rgba(8,12,14,0.72)'; ctx.fillRect(bx, by, bw, bh); ctx.strokeStyle = rgba(BONE, 0.14); ctx.strokeRect(bx, by, bw, bh);
    ctx.font = '700 15px ui-monospace, monospace'; ctx.fillStyle = rgba(BONE, 0.85);
    ctx.fillText('SETTLING, SWEEP BY SWEEP', bx + 10, by + 20);
    ctx.font = '15px ui-monospace, monospace';
    if (R?.regions) {
      const tol = R.tolerance || 3e-3, n = R.sweeps, curves = (this.lines || LINES).map((L) => {
        const parts = L.names.map((k) => R.regions[k]?.movement).filter(Boolean);
        if (!parts.length) return null;
        return { ...L, m: parts[0].map((_, i) => Math.max(...parts.map((p) => p[i] ?? 0))) };
      }).filter(Boolean);
      const hi = Math.log10(Math.max(tol * 10, ...curves.flatMap((c) => c.m))), lo = Math.log10(tol / 6);
      const X = (i) => bx + 10 + i / Math.max(1, n - 2) * (bw - 130), Y = (m) => by + bh - 10 - (Math.log10(Math.max(m, 1e-7)) - lo) / (hi - lo || 1) * (bh - 40);
      ctx.strokeStyle = rgba(BONE, 0.35); ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(bx + 10, Y(tol)); ctx.lineTo(bx + bw - 120, Y(tol)); ctx.stroke(); ctx.setLineDash([]);
      const upto = sweep ? sweep.of + 1 : n;
      curves.forEach((c, j) => {
        ctx.strokeStyle = rgba(c.c, 0.95); ctx.lineWidth = 1.4; ctx.beginPath();
        c.m.slice(0, upto).forEach((m, i) => { const px = X(i), py = Y(Math.max(m, tol / 6)); if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); });
        ctx.stroke(); ctx.fillStyle = rgba(c.c, 1); ctx.fillText(c.label, bx + bw - 112, by + 42 + j * 19);
      });
      ctx.lineWidth = 1;
    }
    // learning, live
    const nx = W - 330, ny = H - 70;
    ctx.fillStyle = 'rgba(8,12,14,0.72)'; ctx.fillRect(nx, ny, 320, 60); ctx.strokeStyle = rgba(BONE, 0.14); ctx.strokeRect(nx, ny, 320, 60);
    ctx.font = '700 16px ui-monospace, monospace'; ctx.fillStyle = rgba(GOLD, 1); ctx.fillText(`${(v.changed ?? 0).toLocaleString('en')} SYNAPSES CHANGED`, nx + 10, ny + 24);
    ctx.font = '15px ui-monospace, monospace'; ctx.fillStyle = rgba(DIM, 1); ctx.fillText(`of ${(this.graph.synapses || 0).toLocaleString('en')} · ${(this.graph.neurons || 0).toLocaleString('en')} neurons`, nx + 10, ny + 46);
  }
}
