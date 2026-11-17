// What the animals do, drawn for a moment, for both renderers (render3d.js and the 2D canvas in
// app.js). Continuous actions come from each animal's `action` in the snapshot, every frame (a walk
// patters and waddles, a run stretches and raises dust, a rest closes the eyes and floats z's, a
// display puffs up and spins, a guard crouches with its plates up); one-shot ones from the events
// the page keeps (state.acts: each event with the moment it arrived). It gives each animal a pose
// for this frame, and the passing things to draw: icons (hearts, stars, z's, drops, a ghost),
// little bits (dust, crumbs, shells, confetti), eggs, food that shrinks, items in flight, the dead
// rolling over. It changes nothing in the world; it draws how the world moved. Lengths in metres,
// times in milliseconds. Every effect is a function of the time since its cause: no state to keep,
// and the cost grows with what is on screen only.

const TAU = Math.PI * 2;
const LASTS = { eat: 700, drop: 700, grab: 520, kick: 700, push: 600, fall: 900, attack: 700, hit: 650, hurt: 520, death: 2200, hunted: 650,
  birth: 1700, shove: 650, refused: 1400, fed: 1300, nursed: 1600, felled: 1800, herd: 1600, mark: 1300, read: 1500, unsign: 1000, trapped: 700, pit: 700, gift: 1200, nut: 900, sprout: 800, flung: 800, uprooted: 900, mate: 900, act: 1200 };
const PLATEAU = 0.4;  // the height a plateau is drawn at, metres (render3d.js)
const WEIGHT = [0.05, 0.3, 1.0, 6.0, 0.15];  // a berry, a chunk of meat, a small stone, a medium stone, a nut (wild/world.py)
const ITEM = { berry: 0, chunk: 1, pebble: 2, stone: 3, nut: 4 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = (a) => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const bump = (t) => Math.sin(Math.PI * clamp(t, 0, 1));  // 0, up to 1, back to 0
const ease = (u) => { const v = clamp(u, 0, 1); return v * v * (3 - 2 * v); };
const hash = (i, j = 0) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };

// The icons, one atlas both renderers draw from (8 x 8 cells of 64 pixels): effects, a badge for
// each action (shown over the heads with the key I), then the cartoon gags: an alarm, a question,
// an anger vein, a raincloud, puffs of dust and of love, a paw, a dizzy swirl, the symbols of a brawl.
export const ICON = { heart: 0, sparkle: 1, impact: 2, z: 3, rumble: 4, sweat: 5, venom: 6, ghost: 7, star: 8, confetti: 9, ring: 10, note: 11, shield: 12, pencil: 13, cross: 14, shrug: 15 };
export const GAG = { bang: 32, question: 33, qbang: 34, vein: 35, raincloud: 36, puff: 37, puffPink: 38, dust: 39, paw: 40, swirl: 41, hash: 42, at: 43, pct: 44, curse: 45, skull: 46 };
export const BADGE = { walk: 16, run: 17, rest: 18, eat: 19, bite: 20, mate: 21, call: 22, grab: 23, carry: 24, drop: 25, kick: 26, guard: 27, display: 28, push: 29, mark: 30, young: 31 };
const BADGE_GLYPH = { walk: '🐾', run: '💨', rest: '💤', eat: '😋', bite: '🦷', mate: '💕', call: '💬', grab: '✋', carry: '📦', drop: '⬇️', kick: '🦵', guard: '🛡️', display: '✨', push: '💪', mark: '✏️', young: '🍼' };
let atlas = null;
export function iconAtlas() {
  if (atlas) return atlas;
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const k = c.getContext('2d');
  const cell = (i, draw) => { k.save(); k.translate((i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 32); draw(); k.restore(); };
  const glyph = (text, fill, size = 44, stroke = 'rgba(8,10,16,.75)') => {
    k.font = `bold ${size}px system-ui, sans-serif`; k.textAlign = 'center'; k.textBaseline = 'middle';
    k.lineWidth = 6; k.strokeStyle = stroke; k.strokeText(text, 0, 3); k.fillStyle = fill; k.fillText(text, 0, 3);
  };
  cell(ICON.heart, () => glyph('♥', '#ff6f9f', 50));
  cell(ICON.sparkle, () => glyph('✦', '#ffd76a', 46));
  cell(ICON.impact, () => {  // a cartoon impact: a jagged star, red with a yellow heart
    k.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 13 : 28; const a = (i / 16) * TAU; k.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    k.closePath(); k.fillStyle = '#ff5a3c'; k.fill(); k.lineWidth = 3; k.strokeStyle = '#3a1208'; k.stroke();
    k.beginPath(); for (let i = 0; i < 16; i++) { const r = i % 2 ? 6 : 14; const a = (i / 16) * TAU + 0.2; k.lineTo(Math.cos(a) * r, Math.sin(a) * r); } k.closePath(); k.fillStyle = '#ffe14a'; k.fill();
  });
  cell(ICON.z, () => glyph('z', '#cfe2ff', 46));
  cell(ICON.rumble, () => { k.strokeStyle = '#3a2a10'; k.lineWidth = 9; k.lineCap = 'round'; k.beginPath(); for (let x = -22; x <= 22; x += 2) k.lineTo(x, Math.sin(x / 4) * 7); k.stroke(); k.strokeStyle = '#f2c14e'; k.lineWidth = 5; k.stroke(); });
  const drop = (fill) => () => { k.beginPath(); k.moveTo(0, -24); k.bezierCurveTo(14, -4, 16, 8, 0, 20); k.bezierCurveTo(-16, 8, -14, -4, 0, -24); k.fillStyle = fill; k.fill(); k.lineWidth = 3; k.strokeStyle = 'rgba(8,10,16,.6)'; k.stroke(); k.fillStyle = 'rgba(255,255,255,.7)'; k.beginPath(); k.ellipse(-5, 4, 3, 6, 0.3, 0, TAU); k.fill(); };
  cell(ICON.sweat, drop('#8fd0ff'));
  cell(ICON.venom, drop('#6fdc4a'));
  cell(ICON.ghost, () => {  // a small ghost with a wavy hem
    k.beginPath(); k.arc(0, -6, 18, Math.PI, 0); k.lineTo(18, 22);
    for (let i = 0; i < 4; i++) k.quadraticCurveTo(13.5 - 9 * i, 14 + (i % 2 ? 8 : 0), 9 - 9 * i, 22);
    k.closePath(); k.fillStyle = 'rgba(245,248,255,.95)'; k.fill(); k.lineWidth = 3; k.strokeStyle = 'rgba(8,10,16,.5)'; k.stroke();
    k.fillStyle = '#1b2333'; k.beginPath(); k.ellipse(-6, -6, 3, 4.5, 0, 0, TAU); k.ellipse(6, -6, 3, 4.5, 0, 0, TAU); k.fill();
  });
  cell(ICON.star, () => glyph('★', '#ffe14a', 44));
  cell(ICON.confetti, () => { k.fillStyle = '#ffffff'; k.fillRect(-12, -7, 24, 14); });
  cell(ICON.ring, () => { k.lineWidth = 5; k.strokeStyle = 'rgba(255,255,255,.95)'; k.beginPath(); k.arc(0, 0, 24, 0, TAU); k.stroke(); });
  cell(ICON.note, () => glyph('♪', '#ffffff', 44));
  cell(ICON.shield, () => glyph('🛡️', '#ffffff', 40, 'rgba(0,0,0,0)'));
  cell(ICON.cross, () => { k.lineCap = 'round'; k.lineWidth = 15; k.strokeStyle = 'rgba(8,10,16,.8)'; k.beginPath(); k.moveTo(-17, -17); k.lineTo(17, 17); k.moveTo(17, -17); k.lineTo(-17, 17); k.stroke(); k.lineWidth = 9; k.strokeStyle = '#ff5a4f'; k.stroke(); });
  cell(ICON.shrug, () => glyph('¯\\_(ツ)_/¯', '#ffffff', 15));
  cell(ICON.pencil, () => { k.font = '42px "Apple Color Emoji", "Segoe UI Emoji", system-ui'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('✏️', 0, 2); });
  for (const [name, i] of Object.entries(BADGE)) cell(i, () => {  // a dark round badge with the action's glyph
    k.fillStyle = 'rgba(244,246,250,.9)'; k.beginPath(); k.arc(0, 0, 30, 0, TAU); k.fill(); k.lineWidth = 3; k.strokeStyle = 'rgba(11,14,20,.75)'; k.stroke();  // light, so every glyph reads
    k.font = '38px "Apple Color Emoji", "Segoe UI Emoji", system-ui, sans-serif'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(BADGE_GLYPH[name], 0, 3);
  });
  // the gags
  cell(GAG.bang, () => glyph('!', '#ffe14a', 52));
  cell(GAG.question, () => glyph('?', '#9fd8ff', 50));
  cell(GAG.qbang, () => glyph('?!', '#ff9f43', 44));
  cell(GAG.vein, () => {  // an anger vein: four red brackets about a point
    for (const [w, colour] of [[11, 'rgba(8,10,16,.7)'], [6, '#ff3b30']]) {
      k.lineWidth = w; k.strokeStyle = colour; k.lineCap = 'round';
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const a = Math.atan2(-sy, -sx); k.beginPath(); k.arc(sx * 22, sy * 22, 15, a - 0.75, a + 0.75); k.stroke(); }
    }
  });
  const cloud = (fill, edge) => { k.fillStyle = fill; k.strokeStyle = edge; k.lineWidth = 3; k.beginPath(); for (const [x, y, r] of [[-14, 4, 13], [0, -6, 16], [15, 3, 13], [3, 9, 12]]) { k.moveTo(x + r, y); k.arc(x, y, r, 0, TAU); } k.fill(); k.stroke(); k.beginPath(); for (const [x, y, r] of [[-14, 4, 11.5], [0, -6, 14.5], [15, 3, 11.5], [3, 9, 10.5]]) { k.moveTo(x + r, y); k.arc(x, y, r, 0, TAU); } k.fill(); };
  cell(GAG.raincloud, () => { k.save(); k.translate(0, -8); cloud('#9aa3b2', 'rgba(8,10,16,.55)'); k.restore(); k.strokeStyle = '#6fb6ff'; k.lineWidth = 3; k.lineCap = 'round'; for (const x of [-12, 0, 12]) { k.beginPath(); k.moveTo(x, 12); k.lineTo(x - 3, 24); k.stroke(); } });
  cell(GAG.puff, () => cloud('#f6f2ea', 'rgba(60,50,40,.45)'));
  cell(GAG.puffPink, () => cloud('#ffc2d6', 'rgba(150,40,80,.45)'));
  cell(GAG.dust, () => cloud('#dccaa6', 'rgba(90,70,40,.5)'));
  cell(GAG.paw, () => {  // a paw: a pad and four toes
    k.fillStyle = '#f4e3c8'; k.strokeStyle = 'rgba(8,10,16,.6)'; k.lineWidth = 3;
    k.beginPath(); k.ellipse(0, 8, 14, 11, 0, 0, TAU); k.fill(); k.stroke();
    for (const [x, y] of [[-15, -8], [-5, -15], [6, -15], [16, -8]]) { k.beginPath(); k.ellipse(x, y, 5.5, 7, 0, 0, TAU); k.fill(); k.stroke(); }
  });
  cell(GAG.swirl, () => { k.strokeStyle = '#fff6a8'; k.lineWidth = 5; k.lineCap = 'round'; k.beginPath(); for (let i = 0; i < 60; i++) { const a = i * 0.32, r = 2 + i * 0.42; k.lineTo(Math.cos(a) * r, Math.sin(a) * r); } k.stroke(); });
  const curse = (text) => () => glyph(text, '#b3261e', 46, 'rgba(255,255,255,.95)');
  cell(GAG.hash, curse('#')); cell(GAG.at, curse('@')); cell(GAG.pct, curse('%')); cell(GAG.curse, curse('$'));
  cell(GAG.skull, () => { k.font = '40px "Apple Color Emoji", "Segoe UI Emoji", system-ui'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('💀', 0, 2); });
  atlas = c; return c;
}

// A beast of the herd and the ground's edge: the engine walks the herd in from beyond the ground and
// out again, and nothing is drawn in the void. On the ground a beast fades in over its first
// metre and a half (`fade`, 0 to 1); near the rim, outside or just inside, `rim` is the point on
// the rim where its hoofbeats come from, the angle pointing in, and how strong (0 to 1).
export function herdEdge(x, y, W, H) {
  const inside = x >= 0 && x <= W && y >= 0 && y <= H;
  if (inside) {
    const d = [x, W - x, y, H - y]; const k = d.indexOf(Math.min(...d)); const dIn = d[k];
    const fade = clamp(dIn / 1.5, 0, 1);
    const rim = dIn < 1.5 ? { x: k === 0 ? 0 : k === 1 ? W : x, y: k === 2 ? 0 : k === 3 ? H : y, angle: [0, Math.PI, Math.PI / 2, -Math.PI / 2][k], strength: 1 - fade } : null;
    return { inside, fade, rim };
  }
  const rx = clamp(x, 0, W), ry = clamp(y, 0, H); const dOut = Math.hypot(x - rx, y - ry);
  const angle = x < 0 ? 0 : x > W ? Math.PI : y < 0 ? Math.PI / 2 : -Math.PI / 2;
  return { inside, fade: 0, rim: dOut < 5 ? { x: rx, y: ry, angle, strength: 1 - dOut / 5 } : null };
}

export function lean(holding) {  // the forward lean of a body carrying an item, by its weight
  return holding >= 0 ? 0.05 + 0.13 * Math.min(1, WEIGHT[holding] || 0) : 0;
}

export function createMotion(state) {
  const last = new Map();  // uid -> the animal as last drawn: its body for a death, its item for a drop
  const partner = new Map();  // uid -> the partner it courts
  const restSince = new Map();  // uid -> when its rest began (a long rest sleeps)
  const poses = new Map();
  const ghosts = [], hides = [], plants = [], icons = [], bits = [], eggs = [], texts = [], bars = [], signs = [], readings = [];
  let herdSeen = [];  // the herd's beasts as last drawn, for one that is felled
  const seenSigns = new Map();  // a sign's place -> its word and writer, for one that goes
  let shake = 0;
  const acted = new Set();  // the pairs whose courtship bore young, by pair and moment
  let seenSnap = null;

  function pose(uid) {
    let p = poses.get(uid);
    if (!p) {
      p = { dx: 0, dy: 0, face: null, pitch: 0, roll: 0, scale: 1, sx: 1, sy: 1, flash: 0, flashKind: '', glow: 0, kick: -1,
        lift: -1, liftFrom: null, hop: 0, sink: 0, fly: null, step: -1, stepAmp: 0, mouth: 0, cheeks: 0, eyes: 'open',
        crest: 0, spikes: 0, hidden: false, wag: 0, shield: 0, shieldFlash: 0, badge: -1, blush: 0, ears: 0, windmill: 0, jiggle: 0, awake: false, nursing: false };
      poses.set(uid, p);
    }
    return p;
  }
  const icon = (cell, x, y, z, size, alpha = 1, rot = 0, colour = null) => icons.push({ cell, x, y, z, size, alpha, rot, colour });
  const comic = (text, x, y, z, size, alpha, colour = '#ffe14a') => texts.push({ text, x, y, z, size, alpha, colour, style: 'comic' });  // BONK, BOING, smooch
  // the eyes a pose shows: the strongest feeling wins (wide with alarm, shut with content, narrowed
  // in anger or to read, half shut when smug or sulking, circling when dizzy)
  const EYES = { open: 0, half: 1, narrow: 2, closed: 3, wide: 4, dizzy: 5 };
  const look = (p, kind) => { if (EYES[kind] > (EYES[p.eyes] || 0)) p.eyes = kind; };
  // one jump of height h over its phase u (0 to 1): a crouch, a stretch on the way up and down, a
  // squash on landing
  function bounce(p, u, h) {
    u = ((u % 1) + 1) % 1;
    if (u < 0.15) { const c = bump(u / 0.15); p.sy *= 1 - 0.24 * c; p.sx *= 1 + 0.16 * c; return; }
    if (u < 0.85) { const v = (u - 0.15) / 0.7; p.hop += h * 4 * v * (1 - v); const st = 0.2 * Math.abs(1 - 2 * v) * Math.min(1, v * 6, (1 - v) * 6); p.sy *= 1 + st; p.sx *= 1 - 0.55 * st; return; }
    const c = bump((u - 0.85) / 0.15); p.sy *= 1 - 0.3 * c; p.sx *= 1 + 0.2 * c;
  }
  const BONKS = ['BONK!', 'POW!', 'WHAM!', 'THWACK!', 'BAM!'];
  const CURSES = [GAG.hash, GAG.at, GAG.pct, GAG.curse, GAG.skull, ICON.star];
  const moving = new Map();  // uid -> {mv, stopAt}: a body that stops overshoots and settles
  const bit = (x, y, z, r, colour) => bits.push({ x, y, z, r, colour });
  function burst(x, y, z, t, cells, n, seed, reach = 0.7, size = 0.32) {  // icons flung out and falling
    for (let k = 0; k < n; k++) {
      const a = hash(seed, k) * TAU, v = reach * (0.5 + hash(k, seed));
      const tt = clamp(t, 0, 1); const up = 0.9 * tt - 0.9 * tt * tt * 1.4;
      icon(cells[k % cells.length], x + Math.cos(a) * v * tt, y + Math.sin(a) * v * tt, z + 0.6 * up + 0.1, size * (1 - 0.3 * tt), 1 - tt * tt, a + t * 6,
        cells[k % cells.length] === ICON.confetti ? `hsl(${Math.floor(hash(k, seed + 3) * 360)}, 85%, 62%)` : null);
    }
  }

  // once a frame: `now`, the delay the renderer draws the animals with (`lag`), the animals as drawn
  // this frame, each {a, x, y, h}, and `near(x, y, r)`: whether a body of radius r there is large on
  // the screen. The small gags (faces, emotes, overshoots, a pat on the belly) are drawn only for
  // bodies near the camera and for the open animal: the cost stays with what can be seen.
  function frame(now, lag, shown, near = null) {
    const snap = state.snapshot;
    if (snap && snap !== seenSnap) {
      seenSnap = snap;
      for (const a of snap.animals) last.set(a.uid, { a, at: now });
      if (last.size > 4 * snap.animals.length + 64) for (const [uid, v] of last) if (now - v.at > 20000) last.delete(uid);
    }
    poses.clear(); ghosts.length = 0; hides.length = 0; plants.length = 0; icons.length = 0; bits.length = 0; eggs.length = 0; texts.length = 0; bars.length = 0; signs.length = 0; readings.length = 0; shake = 0;
    for (const g of (snap && snap.signs) || []) seenSigns.set(`${g.x.toFixed(2)},${g.y.toFixed(2)}`, g);
    if (seenSigns.size > 400) seenSigns.clear();
    const recent = new Map();  // uid -> the badge an event gives it for a moment (eat, push, grab, drop, kick)
    const at = new Map(); for (const s of shown) at.set(s.a.uid, s);
    const acts = state.acts || [];
    while (acts.length && now - acts[0].at > 7000) acts.shift();
    const close = (s) => s.a.uid === state.selected || !near || near(s.x, s.y, 0.3 * s.a.size);
    // brawls: two or more bites among the same animals within moments of each other become one
    // cartoon fight (a bite on a raised shield goes BOING instead)
    const brawls = [], inBrawl = new Map();
    {
      const bites = [];
      for (const e of acts) if (e.what === 'attack') { const age = now - lag - e.at; if (age < 0 || age > 6500) continue; const v = at.get(e.victim); if (v && v.a.action === 'guard') continue; bites.push(e); }
      if (bites.length >= 2) {
        const root = new Map(); const find = (u) => { while (root.get(u) !== u) u = root.get(u); return u; };
        for (const e of bites) { for (const u of [e.uid, e.victim]) if (!root.has(u)) root.set(u, u); const ra = find(e.uid), rb = find(e.victim); if (ra !== rb) root.set(ra, rb); }
        const groups = new Map(); for (const e of bites) { const g = find(e.uid); if (!groups.has(g)) groups.set(g, []); groups.get(g).push(e); }
        for (const list of groups.values()) {
          if (list.length < 2) continue;
          list.sort((p, q) => p.at - q.at); let cur = null;
          for (const e of list) {
            if (!cur || e.at - cur.last.at > 1600) { cur = { hits: [], members: new Set(), last: e }; brawls.push(cur); }  // a pause of over a second and a half ends one
            cur.hits.push(e); cur.last = e; cur.members.add(e.uid); cur.members.add(e.victim);
          }
        }
        for (let i = brawls.length - 1; i >= 0; i--) {
          const b = brawls[i]; if (b.hits.length < 2) { brawls.splice(i, 1); continue; }
          b.start = b.hits[1].at; b.end = b.last.at + 900; b.seed = Math.floor(b.start) % 97; for (const u of b.members) inBrawl.set(u, b);
        }
      }
    }
    const alarmed = new Map();  // a listener that heard a call a moment ago: a "!" over it, ears up
    for (const e of acts) if (e.what === 'heard') { const age = now - lag - e.at; if (age < 0 || age > 900) continue; for (const [u, level] of e.by || []) if (level >= 0.35 && u !== e.uid && at.has(u)) alarmed.set(u, age); }  // a call heard clearly
    const born = new Map();  // newborn uid -> its parent, for a few seconds
    for (const e of acts) {
      if (e.what === 'mate') { partner.set(e.uid, e.partner); partner.set(e.partner, e.uid); }
      const span = LASTS[e.what]; if (!span) continue;
      let at0 = e.at;
      if (e.what === 'death') { const b = inBrawl.get(e.uid); if (b && b.end > at0) at0 = b.end; }  // killed in a brawl: it flops as the cloud clears
      const age = now - at0 - lag; const t = age / span;
      if (e.what === 'birth' && age >= 0 && age < 5000) born.set(e.uid, e.parent);
      if (e.what === 'birth' && age >= 0 && age < LASTS.act + 2600) {  // young of a courting pair: the act itself, then both blush
        const mate = partner.get(e.parent);
        if (mate !== undefined) {
          const key = `${Math.min(e.parent, mate)}-${Math.max(e.parent, mate)}`;
          if (!acted.has(key + Math.floor(e.at / 3000))) { acted.add(key + Math.floor(e.at / 3000)); if (acted.size > 200) acted.clear(); }
          if (Math.abs(acts.find((v) => v.what === 'birth' && v.parent === e.parent && Math.abs(v.at - e.at) < 3000).at - e.at) < 1) {
            if (age < LASTS.act) act(e.parent, mate, age / LASTS.act, e); else afterglow(e.parent, mate, (age - LASTS.act) / 2600, now);
          }
        }
      }
      if (e.what === 'flung' && t > 1 && t < 1.25) { const q = at.get(e.uid) && pose(e.uid); if (q) { const c = bump((t - 1) / 0.25); q.sy *= 1 - 0.35 * c; q.sx *= 1 + 0.25 * c; } }  // a squash where it lands
      if (e.what === 'flung' && t > 1 && t < 3.2 && at.get(e.uid)) look(pose(e.uid), 'dizzy');
      if (e.what === 'flung' && t > 1 && t < 3.2) {  // landed: dizzy stars about its head
        const s = at.get(e.uid); if (s) { const r = 0.3 * s.a.size; for (let k = 0; k < 3; k++) { const a = now / 260 + k * TAU / 3; icon(ICON.star, s.x + Math.cos(a) * r * 1.4, s.y + Math.sin(a) * r * 1.4, 2.2 * r + 0.1, 0.2, Math.min(1, 3.2 - t)); } }
      }
      if (e.what === 'hurt' && e.by === 'herd' && age >= 0 && age < 1400) {  // trampled: flat as a pancake, then peeling back up nose first
        const v = at.get(e.uid);
        if (v) {
          const p = pose(e.uid); const u = age / 1400;
          if (u < 0.4) { p.sy *= 0.14; p.sx *= 1.6; look(p, 'dizzy'); }
          else { const w = ease((u - 0.4) / 0.35); p.sy *= 0.14 + 0.86 * w + (u > 0.75 ? 0.22 * bump((u - 0.75) / 0.25) : 0); p.sx *= 1.6 - 0.6 * w; p.pitch -= 1.2 * (1 - w); look(p, 'wide'); }
        }
      }
      if (e.what === 'hurt' && age >= 0 && age < 2000) {  // a floating number of the harm, and its health for two seconds
        const v = at.get(e.uid);
        if (v) {
          const r = 0.3 * v.a.size; const u = age / 1100;
          if (u < 1) texts.push({ text: `−${(e.harm || 0).toFixed(1)}`, x: v.x, y: v.y, z: 2.0 * r + 0.3 + 0.6 * u, size: 0.32, alpha: 1 - u * u, colour: '#ff5a4f' });
          bars.push({ x: v.x, y: v.y, z: 2.0 * r + 0.18, value: v.a.energy, alpha: Math.min(1, (2000 - age) / 400) });
        }
      }
      if (age >= 0 && age < 600 && ['eat', 'push', 'grab', 'drop', 'kick', 'shove', 'mark'].includes(e.what)) recent.set(e.uid, e.what === 'shove' ? 'push' : e.what);
      if (e.what === 'death' && e.cause === 'killed' && age >= 0 && age < 700) {  // a killing blow: a bigger star; the view shakes if it is the open animal's
        icon(ICON.impact, e.x, e.y, 0.6, 0.6 + 0.6 * bump(age / 700), 1 - age / 700, age / 200);
        const by = acts.find((v) => v.what === 'attack' && v.victim === e.uid && e.at - v.at < 1500);
        if (state.selected === e.uid || (by && state.selected === by.uid)) shake = Math.max(shake, 1 - age / 700);
      }
      if (e.what === 'refused' && e.reason !== 'incompatible' && age >= 0 && age < 3400) {  // a refused suitor sulks, deflated, under its own raincloud
        const v = at.get(e.uid);
        if (v) {
          const q = pose(e.uid); const r = 0.3 * v.a.size; const d = Math.min(1, age / 450); const wob = age < 600 ? 0.12 * Math.sin(age / 35) * (1 - age / 600) : 0;
          q.sy *= 1 - 0.2 * d + wob; q.sx *= 1 + 0.08 * d; q.pitch += 0.32 * d; q.scale *= 1 - 0.05 * d; look(q, 'half'); q.awake = true;
          icon(GAG.raincloud, v.x, v.y, 2.2 * r + 0.5 + 0.04 * Math.sin(age / 300), 0.42, Math.min(1, (3400 - age) / 500, age / 200), 0);
          for (let k = 0; k < 3; k++) { const u = ((age / 520) + k / 3) % 1; bit(v.x + (k - 1) * 0.1, v.y, 2.2 * r + 0.32 - u * (r + 0.25), 0.025, '#6fb6ff'); }
          if (age < 700) texts.push({ text: 'pfff', x: v.x, y: v.y, z: 1.6 * r + 0.3 + 0.3 * age / 700, size: 0.22, alpha: 1 - age / 700, colour: '#cfd6e4' });
        }
      }
      if (e.what === 'eat' && age >= 0 && age < 1700) {  // the tail wags while it eats; after the chomp its eyes shut and it pats its belly
        const v = at.get(e.uid);
        if (v) { const q = pose(e.uid); q.wag = Math.sin(now / 55);
          if (age >= 700 && close(v)) { const r = 0.3 * v.a.size; const u = (age - 700) / 1000; look(q, 'closed');
            const pat = Math.abs(Math.sin(u * TAU * 1.5)); q.sx *= 1 + 0.06 * pat; q.sy *= 1 - 0.04 * pat;
            icon(GAG.paw, v.x - Math.sin(v.h) * r * (1.15 + 0.25 * (1 - pat)), v.y + Math.cos(v.h) * r * (1.15 + 0.25 * (1 - pat)), 0.75 * r, 0.16, Math.min(1, (1 - u) * 4), 0.4); } }
      }
      if (e.what === 'nursed' && age >= 0 && age < 4000 && at.get(e.young)) pose(e.young).nursing = true;  // its bite on its parent is a meal: no anger
      if (e.what === 'hurt' && age >= 0 && age < 1500) { const v = at.get(e.uid); if (v) { const q = pose(e.uid); q.ears = -1; if (age < 700) look(q, 'wide'); } }  // ears down, eyes wide
      if (e.what === 'act' || t < 0 || t > 1) continue;
      const s = at.get(e.uid);
      if (e.what === 'eat') {  // a munching chomp: the head dips, the jaw works, the cheeks puff, crumbs fly
        if (s) { const p = pose(e.uid); p.pitch += 0.32 * bump(t); p.mouth = Math.max(p.mouth, Math.abs(Math.sin(t * 4 * Math.PI))); p.cheeks = Math.max(p.cheeks, bump(t)); }
        const was = last.get(e.uid);
        const kind = e.kind === -1 ? 'meat' : e.kind === -2 ? ((was && was.a.holding === 1) ? 'meat' : 'berry') : 'berry';
        const hue = e.kind >= 0 && state.ground ? state.ground.plant_hues[e.kind] : 0.62;
        ghosts.push({ type: 'food', kind, hue, x: e.x, y: e.y, z: e.kind === -2 ? 0.15 : 0.1, size: Math.max(0, 1 - t * 1.6), t });
        const colour = kind === 'meat' ? '#8b3a2f' : `hsl(${Math.round(hue * 360)}, 70%, 60%)`;
        for (let k = 0; k < 7; k++) { const a = hash(e.at, k) * TAU, v = 0.25 + 0.35 * hash(k, e.at); bit(e.x + Math.cos(a) * v * t, e.y + Math.sin(a) * v * t, 0.2 + 0.5 * t - 0.9 * t * t, 0.03, colour); }
      } else if (e.what === 'drop' || e.what === 'grab') {
        const kind = ITEM[e.item] ?? 0; const was = last.get(e.uid);
        const s0 = s || (was && { a: was.a, x: e.x, y: e.y, h: was.a.heading }); if (!s0) continue;
        const r = 0.3 * s0.a.size; const sx = s0.x + Math.cos(s0.h) * 1.4 * r, sy = s0.y + Math.sin(s0.h) * 1.4 * r;
        if (e.what === 'drop') {  // it falls from the snout and bounces twice
          const k1 = 0.55, k2 = 0.8;
          const z = t < k1 ? 0.6 * r * (1 - (t / k1) ** 2) : t < k2 ? 0.22 * bump((t - k1) / (k2 - k1)) : 0.07 * bump((t - k2) / (1 - k2));
          const m = Math.min(1, t / k1);
          ghosts.push({ type: 'item', kind, hue: e.hue ?? hueNear(e.x, e.y), x: sx + (e.x - sx) * m, y: sy + (e.y - sy) * m, z, spin: t * 3, t });
          hides.push([e.x, e.y, kind]);
        } else {  // it flies up into the mouth
          const p = pose(e.uid); p.lift = t; p.liftFrom = [e.x, e.y]; if (s) { p.pitch += 0.3 * bump(t); p.mouth = Math.max(p.mouth, bump(t)); }
        }
      } else if (e.what === 'kick' || e.what === 'push' || e.what === 'fall') {
        const kind = typeof e.kind === 'string' ? ITEM[e.kind] ?? 2 : e.kind ?? ITEM[e.item] ?? 2;
        if (s && e.what === 'kick') pose(e.uid).kick = t;
        if (s && e.what === 'push') {  // the body strains, its feet slip, a drop of sweat
          const p = pose(e.uid); p.sx *= 1 - 0.1 * bump(t); p.sy *= 1 + 0.08 * Math.abs(Math.sin(t * 12)); p.pitch += 0.28;
          p.step = (now / 70) % 1; p.stepAmp = 1; const r = 0.3 * s.a.size;
          icon(ICON.sweat, s.x - Math.sin(s.h) * r * 0.6, s.y + Math.cos(s.h) * r * 0.6, 1.9 * r + 0.2 - 0.3 * t, 0.2, 1 - t);
        }
        const x0 = e.x0 ?? e.x, y0 = e.y0 ?? e.y; const d = Math.hypot(e.x - x0, e.y - y0);
        if (d < 0.02) continue;  // a stone the world flies itself (it is drawn where the world has it)
        if (e.what === 'fall') {  // a shadow first, then the stone, then the impact
          const z = t < 0.7 ? (PLATEAU + 2.6) * (1 - (t / 0.7) ** 2) : 0;
          ghosts.push({ type: 'shadow', x: e.x, y: e.y, r: 0.25 + 0.3 * Math.min(1, t / 0.7), t });
          if (t < 0.7) ghosts.push({ type: 'item', kind, hue: -1, x: x0 + (e.x - x0) * (t / 0.7), y: y0 + (e.y - y0) * (t / 0.7), z, spin: t * TAU, t });
          else { icon(ICON.impact, e.x, e.y, 0.5, 0.6 * bump((t - 0.7) / 0.3) + 0.2); ghosts.push({ type: 'spark', x: e.x, y: e.y, t: (t - 0.7) / 0.3, colour: '#c9a26b', ring: true }); }
          hides.push([e.x, e.y, kind]);
          continue;
        }
        const fly = e.what === 'kick' ? Math.min(0.8, 0.25 + 0.25 * d) : 0;  // a kicked stone's arc and spin; a pushed one slides
        ghosts.push({ type: 'item', kind, hue: -1, x: x0 + (e.x - x0) * t, y: y0 + (e.y - y0) * t, z: 4 * fly * t * (1 - t), spin: e.what === 'push' ? 0 : t * TAU * 2, t });
        if (e.what === 'kick') for (let i = 1; i <= 6; i++) { const f = Math.max(0, t - i * 0.04); bit(x0 + (e.x - x0) * f, y0 + (e.y - y0) * f, 0.1 + 4 * fly * f * (1 - f), 0.05 * (1 - i / 7), '#e8e2d4'); }  // its trail
        hides.push([e.x, e.y, kind]);
      } else if (e.what === 'attack' || e.what === 'hit') {  // a lunge with chomping jaws, an impact star; the bitten flinches back
        const v = at.get(e.victim);
        if (s && e.what === 'attack') {  // a wind-up (a crouch back), a lunge with open jaws, a snap back
          const p = pose(e.uid); const r = 0.3 * s.a.size;
          const k = t < 0.25 ? -0.35 * r * bump(t / 0.5) : t < 0.6 ? 0.9 * r * bump((t - 0.25) / 0.7) : 0.9 * r * bump((t - 0.25) / 0.7) * (1 - (t - 0.6) / 0.4);
          p.dx += Math.cos(s.h) * k; p.dy += Math.sin(s.h) * k; p.sy *= t < 0.25 ? 1 - 0.2 * bump(t / 0.25) : 1; p.sx *= t >= 0.25 && t < 0.6 ? 1.15 : 1;
          p.mouth = Math.max(p.mouth, t >= 0.2 && t < 0.65 ? 1 : 0); p.pitch += t >= 0.25 && t < 0.6 ? 0.15 : -0.1 * bump(t / 0.25); look(p, 'narrow');
          if (close(s)) icon(GAG.vein, s.x - Math.sin(s.h) * r * 0.5, s.y + Math.cos(s.h) * r * 0.5, 1.9 * r + 0.1, 0.16 + 0.05 * bump(t), 0.95, 0);
          if (v && t > 0.18 && t < 0.85) {  // a red swoosh from the attacker to its target
            const u = (t - 0.18) / 0.67; const ang = Math.atan2(v.y - s.y, v.x - s.x); const nx = -Math.sin(ang), ny = Math.cos(ang);
            for (let i = 0; i <= 9; i++) { const f = i / 9; if (f > u + 0.15) break; const arc = Math.sin(f * Math.PI) * 0.35; bit(s.x + (v.x - s.x) * f + nx * arc, s.y + (v.y - s.y) * f + ny * arc, 0.35 + 0.25 * Math.sin(f * Math.PI), 0.045 * (1 - 0.6 * Math.abs(f - u)), '#ff3b30'); }
          }
        }
        const guarded = v && v.a.action === 'guard';
        if (v && guarded && t > 0.35) {  // a bite on a guard: BOING, the guard squashes and springs back, the biter bounces off
          const u = (t - 0.35) / 0.65; const q = pose(e.victim); q.shieldFlash = Math.max(q.shieldFlash, 1 - u); burst(v.x, v.y, 0.4, u, [ICON.sparkle, ICON.star], 6, e.at, 0.5, 0.2);
          const spring = Math.cos(u * TAU * 1.25) * (1 - u); q.sy *= 1 - 0.38 * spring; q.sx *= 1 + 0.25 * spring;
          comic('BOING!', v.x, v.y, 0.6 * v.a.size + 0.45 + 0.4 * u, 0.4 * (1 + 0.25 * bump(Math.min(1, u * 3))), 1 - u * u, '#8fd0ff');
          if (s) { const p = pose(e.uid); const ang = Math.atan2(s.y - v.y, s.x - v.x); const k = 0.35 * bump(u); p.dx += Math.cos(ang) * k; p.dy += Math.sin(ang) * k; p.hop += 0.12 * bump(u); look(p, 'wide'); }
        }
        if (v && e.what === 'attack' && t < 0.4) continue;  // the target reacts as the jaws arrive
        const tv = e.what === 'attack' ? (t - 0.4) / 0.6 : t;
        if (v) {
          const from = s || v; let ux = v.x - from.x, uy = v.y - from.y; const n = Math.hypot(ux, uy) || 1; ux /= n; uy /= n;
          if (n < 1e-6 && s) { ux = Math.cos(s.h); uy = Math.sin(s.h); }
          const g = guarded ? 0.4 : 1; const k = g * (0.35 + 0.15 * Math.min(2, e.harm || 1)) * (1 - tv) * Math.min(1, tv * 6);
          const p = pose(e.victim); p.dx += ux * k; p.dy += uy * k; p.flash = Math.max(p.flash, 1 - tv); p.flashKind = 'hit';
          p.sy *= 1 - 0.25 * g * bump(tv * 2); p.sx *= 1 + 0.15 * g * bump(tv * 2); p.roll += 0.3 * g * bump(tv) * hashSide(e.victim);
          const r = 0.3 * v.a.size; icon(ICON.impact, v.x - ux * r, v.y - uy * r, 1.1 * r + 0.1, 0.3 + 0.45 * bump(Math.min(1, tv * 2)), 1 - tv * tv, tv * 2);
        }
      } else if (e.what === 'hunted') {  // a hunter's pounce: the nearest hunter leaps onto its prey
        const preds = ((state.snapshot && state.snapshot.extra) || {}).predators || []; let best = -1, bd = 3;
        preds.forEach(([px, py], i) => { const d = Math.hypot(px - e.x, py - e.y); if (d < bd) { bd = d; best = i; } });
        if (best >= 0) ghosts.push({ type: 'pounce', index: best, hop: 0.9 * bump(t), t });
        icon(ICON.impact, e.x, e.y, 0.5, 0.35 + 0.45 * bump(t), 1 - t * t, t * 3);
      } else if (e.what === 'refused') {  // incompatible: both recoil with a ?! and a shrug; else the asked one turns its nose up (the suitor sulks, above)
        const o = at.get(e.partner); const hard = e.reason === 'incompatible';
        if (hard) {
          for (const [v, w] of [[s, o], [o, s]]) {
            if (!v) continue; const q = pose(v.a.uid); const ang = w ? Math.atan2(v.y - w.y, v.x - w.x) : v.h + Math.PI; const k = 0.32 * bump(Math.min(1, t * 1.6)); const r = 0.3 * v.a.size;
            q.dx += Math.cos(ang) * k; q.dy += Math.sin(ang) * k; q.hop += 0.18 * bump(Math.min(1, t * 2.5)); q.pitch -= 0.25 * bump(t); q.roll += 0.2 * Math.sin(t * 18) * (1 - t); look(q, 'wide');
            if (t < 0.65) icon(GAG.qbang, v.x, v.y, 2 * r + 0.3 + 0.15 * t, 0.3 * (1 + 0.4 * bump(Math.min(1, t * 4))), Math.min(1, (0.65 - t) * 5), 0.2 * Math.sin(t * 20));
          }
          const mx = o && s ? (s.x + o.x) / 2 : e.x, my = o && s ? (s.y + o.y) / 2 : e.y;
          if (t > 0.45) icon(ICON.shrug, mx, my, 0.9 + 0.2 * t, 0.42, Math.min(1, (t - 0.45) * 6, (1 - t) * 4), 0);
        } else if (o) { const q = pose(e.partner); q.face = s ? Math.atan2(o.y - s.y, o.x - s.x) : o.h + Math.PI; q.pitch -= 0.25 * bump(t); look(q, 'half'); }
      } else if (e.what === 'fed') {  // the giver sets food before the young one, which munches happily
        const y0 = at.get(e.young);
        if (s) { const p = pose(e.uid); p.pitch += 0.3 * bump(Math.min(1, t * 2.5)); p.mouth = Math.max(p.mouth, bump(Math.min(1, t * 2.5))); if (y0) p.face = Math.atan2(y0.y - s.y, y0.x - s.x); if (t > 0.5) { look(p, 'half'); p.pitch -= 0.15; } }  // and looks smug
        if (t < 0.35 && s) { const r = 0.3 * s.a.size; const sx = s.x + Math.cos(s.h) * 1.3 * r, sy = s.y + Math.sin(s.h) * 1.3 * r; const u = t / 0.35; ghosts.push({ type: 'item', kind: 0, hue: hueNear(e.x, e.y), x: sx + (e.x - sx) * u, y: sy + (e.y - sy) * u, z: 0.5 * r * (1 - u * u), spin: u * 3, t }); }
        else if (t < 0.75) ghosts.push({ type: 'food', kind: 'berry', hue: hueNear(e.x, e.y), x: e.x, y: e.y, z: 0.08, size: Math.max(0, 1 - (t - 0.35) / 0.4), t });
        if (y0 && t > 0.3) { const q = pose(e.young); const u = (t - 0.3) / 0.7; q.mouth = Math.max(q.mouth, Math.abs(Math.sin(u * 5 * Math.PI))); q.cheeks = Math.max(q.cheeks, bump(u)); q.hop += 0.12 * Math.abs(Math.sin(u * 4 * Math.PI)); }
        if (y0 && t > 0.4) {  // hearts for its own, a small heart for kin, a star for another's
          const u = (t - 0.4) / 0.6; const r = 0.3 * y0.a.size;
          if (e.relation === 'own') burst(y0.x, y0.y, 2 * r + 0.2, u, [ICON.heart], 6, e.at, 0.5, 0.26);
          else icon(e.relation === 'kin' ? ICON.heart : ICON.star, y0.x, y0.y, 2 * r + 0.3 + 0.4 * u, e.relation === 'kin' ? 0.17 : 0.22, 1 - u * u, 0);
        }
      } else if (e.what === 'nursed') {  // the young bounces for joy, the parent looks smug
        const parent = e.parent; const ps = at.get(parent), ys = at.get(e.young);
        if (ys) { const q = pose(e.young); q.awake = true; bounce(q, t * 3, 0.06 * ys.a.size + 0.05); look(q, 'closed'); q.mouth = Math.max(q.mouth, 0.5 * Math.abs(Math.sin(t * 20))); if (t > 0.2) burst(ys.x, ys.y, 0.6 * ys.a.size + 0.2, (t - 0.2) / 0.8, [ICON.heart], 3, e.at, 0.4, 0.18); }
        if (ps) { const p = pose(parent); p.awake = true; look(p, 'half'); p.pitch -= 0.2 * Math.min(1, t * 3); if (ys) p.face = Math.atan2(ys.y - ps.y, ys.x - ps.x); if (t > 0.35) icon(ICON.sparkle, ps.x, ps.y, 0.6 * ps.a.size + 0.25, 0.2 * bump((t - 0.35) / 0.65), 1, t * 3); }
      } else if (e.what === 'felled') {  // a beast brought down: it topples, a big impact, every biter's arc
        let beast = null, bd = 2.5; for (const b of herdSeen) { const d = Math.hypot(b[0] - e.x, b[1] - e.y); if (d < bd) { bd = d; beast = b; } }
        ghosts.push({ type: 'beast', x: e.x, y: e.y, h: beast ? beast[2] : 0, tip: Math.min(1, t / 0.35), sink: Math.max(0, (t - 0.75) / 0.25) * 0.6, t });
        if (t < 0.5) icon(ICON.impact, e.x, e.y, 0.9, 0.6 + 0.9 * bump(t / 0.5), 1 - t / 0.5, t * 4);
        if (t < 0.6) for (const b of e.by || []) { const v = at.get(b); if (!v) continue; const u = t / 0.6;
          for (let i = 0; i <= 8; i++) { const f = i / 8; const arc = Math.sin(f * Math.PI) * 0.4; const ang = Math.atan2(e.y - v.y, e.x - v.x);
            bit(v.x + (e.x - v.x) * f - Math.sin(ang) * arc, v.y + (e.y - v.y) * f + Math.cos(ang) * arc, 0.4 + 0.3 * Math.sin(f * Math.PI), 0.05 * (1 - 0.7 * u), '#ff3b30'); } }
        for (let k = 0; k < 10; k++) { const a = hash(e.at, k) * TAU, w = Math.min(1, t * 1.5); bit(e.x + Math.cos(a) * (0.8 + 1.4 * w), e.y + Math.sin(a) * (0.8 + 1.4 * w), 0.1 + 0.3 * w * (1 - w), 0.08 * (1 - w) + 0.02, '#c9b087'); }
      } else if (e.what === 'herd' && e.arrived) {  // the herd comes: dust where it enters
        for (let k = 0; k < 14; k++) { const a = hash(e.at, k) * TAU; bit(e.x + Math.cos(a) * (0.5 + 2.5 * t), e.y + Math.sin(a) * (0.5 + 2.5 * t), 0.2 + 0.6 * t * (1 - t), 0.12 * (1 - t) + 0.03, '#c9b087'); }
      } else if (e.what === 'mark') {  // the writer licks its pencil, then scribbles at a post that pops up
        const lick = t < 0.3; const u = lick ? 0 : (t - 0.3) / 0.7;
        if (s) {
          const p = pose(e.uid); const r = 0.3 * s.a.size;
          if (lick) {
            const w = t / 0.3; p.mouth = Math.max(p.mouth, 0.6); p.pitch -= 0.1; look(p, 'closed');
            const hx = s.x + Math.cos(s.h) * r * 1.35, hy = s.y + Math.sin(s.h) * r * 1.35;
            icon(ICON.pencil, hx + 0.04 * Math.sin(w * 30), hy, 0.9 * r + 0.08 * Math.sin(w * 25), 0.26, 1, -0.9);
            bit(hx - Math.cos(s.h) * 0.06, hy - Math.sin(s.h) * 0.06, 0.75 * r + 0.03 * Math.sin(w * 30), 0.04, '#ff7a93');  // its tongue
          } else { p.pitch += 0.25 + 0.12 * Math.sin(u * 40); p.mouth = Math.max(p.mouth, 0.4 * Math.abs(Math.sin(u * 25))); look(p, 'narrow'); }
        }
        if (lick) signs.push({ x: e.x, y: e.y, scale: 0.01, glow: 0 });  // the post waits for the pencil
        else {
          signs.push({ x: e.x, y: e.y, scale: u < 0.5 ? (u / 0.5) * 1.2 : 1.2 - 0.2 * ((u - 0.5) / 0.5), glow: 0 });
          icon(ICON.pencil, e.x + 0.18 + 0.06 * Math.sin(u * 30), e.y, 0.7 + 0.05 * Math.cos(u * 30), 0.28, 1 - u * u * u, -0.6 + 0.3 * Math.sin(u * 30));
          burst(e.x, e.y, 0.6, u, [ICON.sparkle], 3, e.at, 0.3, 0.16);
        }
      } else if (e.what === 'read') {  // the reader leans in, the word lights up on the post, a reading bubble over the reader
        if (s) { const p = pose(e.uid); const a = Math.atan2(e.y - s.y, e.x - s.x); const k = 0.12 * bump(Math.min(1, t * 2)); p.dx += Math.cos(a) * k; p.dy += Math.sin(a) * k; p.pitch += 0.2 * bump(Math.min(1, t * 2)); p.face = a; look(p, 'narrow'); }  // it squints
        signs.push({ x: e.x, y: e.y, scale: 1 + 0.15 * bump(Math.min(1, t * 2)), glow: bump(t) });
        const g = seenSigns.get(`${e.x.toFixed(2)},${e.y.toFixed(2)}`);
        if (s) readings.push({ uid: e.uid, x: s.x, y: s.y, r: 0.3 * s.a.size, spelled: (g && g.spelled) || e.spelled || '…', t });
      } else if (e.what === 'unsign') {  // a sign goes: weathered it crumbles, kicked or hit or pushed it topples, the wind takes it
        const g = seenSigns.get(`${e.x.toFixed(2)},${e.y.toFixed(2)}`) || { spelled: '', by: e.by };
        const why = e.why || 'weathered';
        if (why === 'wind') signs.push({ x: e.x + 2.5 * t, y: e.y + 1.2 * t, z: 1.5 * t, spin: t * 9, scale: 1, fade: t, gone: true, spelled: g.spelled });
        else if (why === 'kicked' || why === 'hit' || why === 'pushed') signs.push({ x: e.x, y: e.y, topple: Math.min(1, t * 2) * (Math.PI / 2), scale: 1, fade: Math.max(0, (t - 0.6) / 0.4), gone: true, spelled: g.spelled });
        else { signs.push({ x: e.x, y: e.y, sink: t, scale: 1 - 0.3 * t, fade: t, gone: true, spelled: g.spelled }); for (let k = 0; k < 5; k++) bit(e.x + 0.1 * Math.sin(k * 7), e.y + 0.1 * Math.cos(k * 3), 0.5 * (1 - t) * hash(k, e.at) + 0.05, 0.03, '#cdb489'); }
      } else if (e.what === 'shove') {  // a shove: the shover leans in head down, the shoved slides and wobbles on a bump
        const o = at.get(e.other); const big = s && o ? s.a.size / Math.max(0.2, o.a.size) : 1;
        if (s) { const p = pose(e.uid); const k = 0.12 * bump(Math.min(1, t * 2)); const ang = o ? Math.atan2(o.y - s.y, o.x - s.x) : s.h;
          p.dx += Math.cos(ang) * k; p.dy += Math.sin(ang) * k; p.pitch += 0.35 * bump(Math.min(1, t * 1.6)); p.sx *= 1 + 0.12 * bump(Math.min(1, t * 4)); p.sy *= 1 - 0.1 * bump(Math.min(1, t * 4)); }
        if (o) {
          const q = pose(e.other); const u = Math.min(1, t / 0.6); const slide = 1 - u * u * (3 - 2 * u);
          const dx = e.dx || 0, dy = e.dy || 0;
          q.fly = [e.x - dx * slide, e.y - dy * slide];  // from where it stood to where the world put it
          q.sy *= 1 - 0.28 * bump(Math.min(1, t * 4)); q.sx *= 1 + 0.18 * bump(Math.min(1, t * 4));  // the bump
          q.roll += 0.35 * Math.sin(t * 22) * (1 - t) * (big > 1.4 ? 1.6 : 1); q.flash = Math.max(q.flash, 0.3 * (1 - t)); q.flashKind = q.flashKind || 'hit';
          if (big > 1.4) { q.hop += 0.3 * bump(Math.min(1, t * 1.5)); q.face = s ? Math.atan2(s.y - o.y, s.x - o.x) + t * 6 : null; }  // a little one bounced off, spinning
          for (let k = 0; k < 5; k++) { const w = (t + k / 5) % 1; bit(q.fly[0] - dx * w * 0.6 + 0.08 * Math.sin(k * 3), q.fly[1] - dy * w * 0.6, 0.04 + 0.12 * w, 0.04 + 0.06 * w * (1 - w) * 2, '#d8c39a'); }  // dust at its feet
          if (t < 0.35) icon(ICON.impact, (q.fly[0] + (s ? s.x : q.fly[0])) / 2, (q.fly[1] + (s ? s.y : q.fly[1])) / 2, 0.45, 0.18 + 0.25 * bump(t / 0.35), 1 - t / 0.35, t * 4);
        }
      } else if (e.what === 'hurt') {
        if (s) { const p = pose(e.uid); p.flash = Math.max(p.flash, 1 - t); p.flashKind = 'hurt'; p.dx += 0.05 * Math.sin(t * 40); p.sy *= 1 - 0.18 * bump(t); }
      } else if (e.what === 'flung') {  // thrown by the wind: an arc from where it stood, tumbling
        const d = Math.hypot(e.x - e.x0, e.y - e.y0); const p = pose(e.uid);
        p.fly = [e.x0 + (e.x - e.x0) * t, e.y0 + (e.y - e.y0) * t]; p.hop += 4 * (0.5 + 0.3 * d) * t * (1 - t);
        p.roll += t * TAU * (1 + Math.min(2, d / 2)) * hashSide(e.uid); p.pitch += t * TAU * 0.5; p.flash = Math.max(p.flash, 0.6 * (1 - t)); p.flashKind = 'hurt';
        p.windmill = 1; look(p, 'wide');  // its legs windmill in the air
      } else if (e.what === 'uprooted') {  // a plant torn up and thrown down elsewhere, its fruit lost
        const d = Math.hypot(e.x - e.x0, e.y - e.y0);
        ghosts.push({ type: 'plant', x: e.x0 + (e.x - e.x0) * t, y: e.y0 + (e.y - e.y0) * t, z: 4 * (0.6 + 0.2 * d) * t * (1 - t), spin: t * TAU * 2, t });
        plants.push(e.plant);
      } else if (e.what === 'trapped' || e.what === 'pit') {  // a body caught in a pit; a stone that sinks into one
        ghosts.push({ type: 'spark', x: e.x, y: e.y, t, colour: '#c9a26b', ring: true });
      } else if (e.what === 'gift') {  // one offers the food, the other hops for joy
        const o = at.get(e.to);
        if (s && o) { const p = pose(e.uid); const k = 0.25 * bump(t * 1.5); const a = Math.atan2(o.y - s.y, o.x - s.x); p.dx += Math.cos(a) * k; p.dy += Math.sin(a) * k; p.pitch -= 0.25 * bump(t * 1.5); p.face = a; }
        if (o) { const q = pose(e.to); bounce(q, t * 2, 0.3); look(q, 'wide'); burst(o.x, o.y, 0.6, t, [ICON.sparkle, ICON.heart], 4, e.at, 0.5, 0.26); }
      } else if (e.what === 'nut') {  // a nut that takes two shakes and splits
        if (t < 0.4) bit(e.x + 0.05 * Math.sin(t * 90), e.y, 0.1, 0.1, '#8a5a2b');
        else for (const side of [-1, 1]) { const u = (t - 0.4) / 0.6; bit(e.x + side * 0.4 * u, e.y + side * 0.1 * u, 0.1 + 0.4 * u - 0.6 * u * u, 0.08, '#8a5a2b'); }
        if (t > 0.35) burst(e.x, e.y, 0.3, (t - 0.35) / 0.65, [ICON.sparkle], 3, e.at, 0.4, 0.22);
      } else if (e.what === 'sprout') {
        ghosts.push({ type: 'spark', x: e.x, y: e.y, t, colour: '#7fd36b', ring: true });
      } else if (e.what === 'mate') {  // a courtship begins: a puff of hearts
        burst(e.x, e.y, 0.5, t, [ICON.heart], 5, e.at, 0.6, 0.3);
      } else if (e.what === 'death') {  // X eyes, a roll onto its back, a little ghost floating up
        const was = last.get(e.uid); if (!was) continue;
        ghosts.push({ type: 'body', a: was.a, x: e.x, y: e.y, h: e.heading ?? was.a.heading, t, tip: Math.min(1, t / 0.3), sink: Math.max(0, (t - 0.55) / 0.45) });
        if (t > 0.15) { const u = (t - 0.15) / 0.85; icon(ICON.ghost, e.x + 0.15 * Math.sin(u * 9), e.y, 0.5 + 1.8 * u, 0.45, 1 - u * u, 0.15 * Math.sin(u * 7)); }
      } else if (e.what === 'birth') {  // an egg wobbles, cracks, the young pops out with confetti
        const p = pose(e.uid); const r = s ? 0.3 * s.a.size : 0.2;
        if (t < 0.6) { p.hidden = true; eggs.push({ x: e.x, y: e.y, r: Math.max(0.16, r * 1.1), wobble: 0.35 * Math.sin(t * 40) * Math.min(1, t * 4), crack: 0, t }); }
        else if (t < 0.85) { p.hidden = t < 0.68; eggs.push({ x: e.x, y: e.y, r: Math.max(0.16, r * 1.1), wobble: 0, crack: (t - 0.6) / 0.25, t }); }
        if (t >= 0.66) { const u = (t - 0.66) / 0.34; p.scale *= u < 0.6 ? (u / 0.6) * 1.25 : 1.25 - 0.25 * ((u - 0.6) / 0.4); p.hop += 0.3 * bump(u); burst(e.x, e.y, 0.4, u, [ICON.confetti, ICON.confetti, ICON.sparkle], 12, e.at, 0.9, 0.18); }
      }
    }
    // the brawls: a cloud of dust that rolls about, limbs poking out, stars and curses flying, a BONK
    // with every bite; the winner pops out and hops, the loser staggers off seeing stars
    for (const b of brawls) {
      const T = now - lag - b.start, after = now - lag - b.end;
      if (T < 0 || after > 1900) continue;
      if (after < 0) {
        let sx = 0, sy = 0, n = 0, size = 0;
        for (const u of b.members) { const v = at.get(u); if (v) { sx += v.x; sy += v.y; size += v.a.size; n++; pose(u).hidden = true; } }
        const cx = n ? sx / n : b.last.x, cy = n ? sy / n : b.last.y; const k0 = n ? size / n : 1; const R = (0.32 + 0.16 * Math.sqrt(b.members.size)) * k0;
        const wx = cx + 0.08 * Math.sin(T / 70), wy = cy + 0.08 * Math.cos(T / 90); const grow = Math.min(1, T / 160);  // it shakes about
        for (let k = 0; k < 7; k++) {  // the dust ball: puffs rolling round
          const a = k * TAU / 7 + T / 260; const el = (k % 3 - 1) * 0.5;
          icon(k % 2 ? GAG.dust : GAG.puff, wx + Math.cos(a) * R * 0.55, wy + Math.sin(a) * R * 0.55, R * (1 + el * 0.6) + 0.05, R * grow * (1.15 + 0.15 * Math.sin(T / 90 + k)), 1, a);
        }
        for (let k = 0; k < 5; k++) {  // limbs poking out and back in
          const out = Math.max(0, Math.sin(T / 110 + k * 1.9)); if (out < 0.15) continue;
          const a = hash(b.seed, k) * TAU + (T / (180 + 40 * k)) * (k % 2 ? 1 : -1); const z0 = R * (0.6 + 0.5 * hash(k, b.seed));
          for (let j = 1; j <= 3; j++) { const f = R * (0.7 + 0.25 * j * out); bit(wx + Math.cos(a) * f, wy + Math.sin(a) * f, z0 + 0.06 * j * Math.sin(T / 60 + k), 0.05 * k0, '#5b4a36'); }
          const f = R * (0.7 + 0.95 * out); bit(wx + Math.cos(a) * f, wy + Math.sin(a) * f, z0 + 0.2 * Math.sin(T / 60 + k), 0.085 * k0, '#3a3326');
        }
        for (let k = 0; k < 3; k++) { const a = T / 150 + k * TAU / 3; icon(ICON.star, wx + Math.cos(a) * R * 0.8, wy + Math.sin(a) * R * 0.8, 2 * R + 0.2, 0.2, 0.95, a); }
        const every = 260; const j0 = Math.floor(T / every);
        for (let j = Math.max(0, j0 - 2); j <= j0; j++) {  // curses flying out
          const u = (T - j * every) / 700; if (u < 0 || u > 1) continue;
          const a = hash(j, b.seed) * TAU; icon(CURSES[(j * 7 + b.seed) % CURSES.length], wx + Math.cos(a) * (R * 0.7 + u * 0.9), wy + Math.sin(a) * (R * 0.7 + u * 0.9), R * 1.4 + 0.2 + u * 0.7, 0.26 * (1 + 0.4 * bump(u)), 1 - u * u, 0.4 * Math.sin(j));
        }
        for (const e of b.hits) { const u = (now - lag - e.at) / 650; if (u >= 0 && u < 1) comic(BONKS[Math.floor(e.at) % BONKS.length], wx + 0.3 * Math.sin(e.at), wy, 2 * R + 0.35 + 0.4 * u, 0.42 * (1 + 0.3 * bump(Math.min(1, u * 3))), 1 - u * u); }
        for (let k = 0; k < 6; k++) { const u = ((T / 500) + k / 6) % 1; const a = hash(k, b.seed) * TAU; bit(cx + Math.cos(a) * (R + u * 0.6), cy + Math.sin(a) * (R + u * 0.6), 0.05 + 0.2 * u * (1 - u), 0.07 * (1 - u) + 0.02, '#cbb48c'); }  // dust kicked out at its foot
        continue;
      }
      if (after < 400) { const u = after / 400; for (let k = 0; k < 6; k++) { const a = k * TAU / 6; icon(GAG.puff, b.last.x + Math.cos(a) * (0.3 + u * 0.6), b.last.y + Math.sin(a) * (0.3 + u * 0.6), 0.4 + 0.3 * u, 0.35 * (1 - 0.5 * u), 1 - u, a); } }  // the cloud clears
      const w = at.get(b.last.uid), l = at.get(b.last.victim);
      if (w) { const p = pose(b.last.uid); p.awake = true; const r = 0.3 * w.a.size; if (after < 1200) bounce(p, after / 600, 0.45 * r + 0.08); look(p, 'half'); if (after < 900) burst(w.x, w.y, 2 * r + 0.1, after / 900, [ICON.star, ICON.sparkle], 5, b.start, 0.5, 0.22); }  // a victory hop
      if (l) {  // the loser staggers off, seeing stars
        const q = pose(b.last.victim); q.awake = true; const r = 0.3 * l.a.size; const u = after / 1900;
        q.roll += 0.4 * Math.sin(after / 95) * (1 - u); q.dx += 0.12 * Math.sin(after / 160) * (1 - u); q.pitch += 0.12 * Math.sin(after / 130); look(q, 'dizzy');
        for (let k = 0; k < 3; k++) { const a = now / 220 + k * TAU / 3; icon(ICON.star, l.x + Math.cos(a) * r * 1.3, l.y + Math.sin(a) * r * 1.3, 2.1 * r + 0.12, 0.19, Math.min(1, (1 - u) * 3), a); }
      }
    }
    // each animal by what it does this moment, every frame
    for (const s of shown) {
      const a = s.a; const p = pose(a.uid); const r = 0.3 * a.size; const seed = a.uid * 0.37;
      const act = a.action || 'rest';
      if (act === 'rest' && !a.mating) { if (!restSince.has(a.uid)) restSince.set(a.uid, now); } else restSince.delete(a.uid);
      const asleep = restSince.has(a.uid) && now - restSince.get(a.uid) > 1400 && !p.awake;  // a gag keeps it awake (a sulk, a blush, nursing)
      if (act === 'walk' || ((act === 'left' || act === 'right') && !asleep)) {  // feet patter, a waddle, a bob
        const slow = a.holding >= 0 ? 1.45 : 1; p.step = ((now / (260 * slow)) + seed) % 1; p.stepAmp = 1;
        p.roll += (a.holding >= 0 ? 0.2 : 0.13) * Math.sin(p.step * TAU); p.hop += 0.035 * Math.abs(Math.sin(p.step * TAU));
      } else if (act === 'run') {  // stretched, fast feet, dust behind
        p.step = ((now / 130) + seed) % 1; p.stepAmp = 1.3; p.sx *= 1.2; p.sy *= 0.86; p.hop += 0.05 * Math.abs(Math.sin(p.step * TAU)); p.pitch += 0.1;
        for (let k = 0; k < 4; k++) { const u = ((now / 520) + k / 4 + seed) % 1; bit(s.x - Math.cos(s.h) * (r + 0.15 + 0.5 * u) + 0.1 * Math.sin(k * 7), s.y - Math.sin(s.h) * (r + 0.15 + 0.5 * u), 0.05 + 0.15 * u, 0.05 + 0.1 * u * (1 - u) * 2, '#d8c39a'); }
        look(p, 'wide');
        if (close(s)) for (let k = 0; k < 2; k++) {  // sweat flying off as it runs
          const u = ((now / 450) + k / 2 + seed) % 1; const side = k ? 1 : -1;
          icon(ICON.sweat, s.x - Math.cos(s.h) * r * (0.2 + 0.7 * u) - Math.sin(s.h) * r * 0.4 * side, s.y - Math.sin(s.h) * r * (0.2 + 0.7 * u) + Math.cos(s.h) * r * 0.4 * side, 1.9 * r + 0.1 + 0.25 * u - 0.6 * u * u, 0.13, 1 - u, 0.5 * side);
        }
      }
      const mv = act === 'walk' || act === 'run'; const m0 = moving.get(a.uid);  // a body that stops leans on, then settles
      if (!m0) moving.set(a.uid, { mv, stopAt: -1e9 }); else { if (m0.mv && !mv) m0.stopAt = now; m0.mv = mv; }
      if (m0 && now - m0.stopAt < 650 && close(s)) { const u = (now - m0.stopAt) / 650; const w = Math.sin(u * TAU * 1.5) * (1 - u); p.pitch += 0.3 * w; p.sx *= 1 + 0.07 * w; p.sy *= 1 - 0.05 * w; }
      if (act === 'left' || act === 'right') p.roll += (act === 'left' ? -0.22 : 0.22);  // leaning into the turn
      if (asleep) {  // eyes shut, slow breath, z's floating up
        look(p, 'closed'); const b = Math.sin(now / 420 + seed * 10); p.sy *= 1 + 0.05 * b; p.sx *= 1 - 0.02 * b; p.pitch += 0.08;
        for (let k = 0; k < 3; k++) { const u = ((now / 2400) + k / 3 + seed) % 1; icon(ICON.z, s.x + 0.25 * u + 0.08 * Math.sin(u * 8), s.y, 1.6 * r + 0.15 + 0.7 * u, 0.16 + 0.14 * u, Math.min(1, 4 * u) * (1 - u), -0.3); }
      }
      if (act === 'bite') {  // narrowed eyes, an anger vein (a young nursing from its parent only chomps)
        p.mouth = Math.max(p.mouth, Math.abs(Math.sin(now / 70))); p.pitch += 0.06; if (!p.nursing) look(p, 'narrow');
        if (close(s) && !p.nursing) icon(GAG.vein, s.x - Math.sin(s.h) * r * 0.5, s.y + Math.cos(s.h) * r * 0.5, 1.9 * r + 0.1, 0.15 + 0.05 * Math.abs(Math.sin(now / 110 + seed)), 0.95, 0);
      }
      const heard = alarmed.get(a.uid);
      if (heard !== undefined && close(s)) { const u = heard / 900; p.ears = Math.max(p.ears, 1); icon(GAG.bang, s.x + Math.cos(s.h) * r * 0.3, s.y + Math.sin(s.h) * r * 0.3, 2 * r + 0.3 + 0.12 * bump(Math.min(1, u * 3)), 0.2 * (1 + 0.5 * bump(Math.min(1, u * 4))), Math.min(1, (1 - u) * 3), 0); }  // it heard a call
      if (act === 'guard') { p.sy *= 0.78; p.sx *= 1.1; p.spikes = 1; p.pitch -= 0.06; p.shield = 1; }
      if (act === 'display') {  // puffed up, a colour flash, a crest raised, a spin
        const b = 0.5 + 0.5 * Math.sin(now / 140 + seed * 9); p.scale *= 1.18 + 0.12 * b; p.crest = 1;
        p.flash = Math.max(p.flash, 0.45 * b); p.flashKind = 'display'; p.face = s.h + ((now / 1500 + seed) % 1) * TAU; p.hop += 0.08 * b;
      }
      if (a.calling >= 0 || act === 'call') {  // the mouth in the word's syllable rhythm, sound rings from the head
        const syll = (now / 200 + seed) % 1; p.mouth = Math.max(p.mouth, Math.sin(syll * Math.PI)); p.pitch -= 0.06;
        for (let k = 0; k < 2; k++) { const u = ((now / 600) + k / 2 + seed) % 1; icon(ICON.ring, s.x + Math.cos(s.h) * r, s.y + Math.sin(s.h) * r, 1.15 * r + 0.1, 0.12 + 0.55 * u, 0.85 * (1 - u)); }
      }
      if (a.energy < 0.25 && !asleep) {  // hungry: droopy and slower, a rumble now and then
        p.pitch += 0.14; p.sy *= 0.93; if (p.step >= 0) p.step = ((now / 420) + seed) % 1;
        const u = ((now / 3600) + seed) % 1; if (u < 0.3) icon(ICON.rumble, s.x, s.y, 1.9 * r + 0.25 + 0.2 * u, 0.24, Math.sin((u / 0.3) * Math.PI), 0.12 * Math.sin(now / 60));
      }
      if (a.sick) {  // poisoned or envenomed: a green drip and tint
        p.flash = Math.max(p.flash, 0.3); if (!p.flashKind) p.flashKind = 'sick';
        const u = ((now / 900) + seed) % 1; icon(ICON.venom, s.x + 0.1 * Math.sin(seed * 20), s.y, 1.4 * r - 1.2 * r * u, 0.17, 1 - u);
        for (let k = 0; k < 3; k++) { const w = ((now / 1300) + k / 3 + seed) % 1; bit(s.x + 0.2 * Math.sin(k * 5 + seed), s.y + 0.15 * Math.cos(k * 3), 1.0 * r + 0.8 * w, 0.035 * (1 - w) + 0.01, '#7fe05a'); }
      }
      if (a.trapped) { const p2 = pose(a.uid); p2.sink = 0.55; p2.roll += 0.3 * Math.sin(now / 55); p2.step = (now / 90) % 1; p2.stepAmp = 1.2; p2.mouth = Math.max(p2.mouth, 0.5 * Math.abs(Math.sin(now / 120))); }
      const young = isYoung(a);
      if (young) { p.scale *= 0.72; bounce(p, now / 620 + seed, 0.05); }  // a little baby bounce
      const what = recent.get(a.uid) || (young ? 'young' : a.mating ? 'mate' : a.calling >= 0 ? 'call' : act === 'left' || act === 'right' ? 'walk' : act);
      p.badge = BADGE[what === 'walk' && a.holding >= 0 ? 'carry' : what === 'bite' && recent.get(a.uid) === 'eat' ? 'eat' : what] ?? -1;
      if (a.watching !== undefined && a.watching >= 0) {  // a young one watching its parent: a dotted line, and the action it copies
        const o = at.get(a.watching);
        if (o) {
          const d = Math.hypot(o.x - s.x, o.y - s.y); const n2 = Math.max(2, Math.floor(d / 0.22)); const off = (now / 400) % 1;
          for (let k = 0; k < n2; k++) { const f = (k + off) / n2; bit(s.x + (o.x - s.x) * f, s.y + (o.y - s.y) * f, 0.9 * r + 0.25 * Math.sin(f * Math.PI), 0.025, '#f4f6fa'); }
          if (a.copied && BADGE[a.copied] !== undefined) { icon(BADGE[a.copied], s.x, s.y, 2.0 * r + 0.25, 0.24, 0.95, 0); if (close(s)) icon(GAG.question, s.x + 0.22, s.y, 2.0 * r + 0.42, 0.18, 0.95, 0.15 * Math.sin(now / 200)); }  // a "?" as it copies
        }
      }
      const parent = born.get(a.uid);
      if (parent !== undefined) {  // the young keeps to its parent for a few seconds: it faces it, hopping
        const o = at.get(parent); if (o) { p.face = Math.atan2(o.y - s.y, o.x - s.x); p.hop += 0.08 * Math.abs(Math.sin(now / 160)); }
      }
      p.jiggle = Math.min(1, Math.abs(p.hop) * 2.5 + Math.abs(p.roll) * 0.7 + p.flash * 0.6 + (p.fly ? 0.8 : 0));  // googly pupils wobble with the body
    }
    if (moving.size > 3 * shown.length + 100) moving.clear();
    // courting: they hop toward each other, wag their tails, dance a little circle; hearts rise between them
    for (const s of shown) {
      if (!s.a.mating) continue;
      let o = at.get(partner.get(s.a.uid));
      if (!o || !o.a.mating) {  // a courtship begun before this page saw it: the nearest courting body
        let best = null, bd = 1.6;
        for (const q of shown) if (q !== s && q.a.mating) { const d = Math.hypot(q.x - s.x, q.y - s.y); if (d < bd) { bd = d; best = q; } }
        o = best;
      }
      if (!o) continue;
      const lead = s.a.uid < o.a.uid; const mx = (s.x + o.x) / 2, my = (s.y + o.y) / 2; const r = 0.3 * s.a.size;
      const spin = now / 1500; const side = lead ? 0 : Math.PI; const d0 = Math.max(0.25, Math.hypot(o.x - s.x, o.y - s.y) / 2);
      const T = (((now / 3200) + hash(Math.min(s.a.uid, o.a.uid), Math.max(s.a.uid, o.a.uid))) % 1) * 3.2;  // the dance, in seconds: hop, hop, a twirl, the heart jump
      const p = pose(s.a.uid); let reach = d0 * 0.9;
      if (T < 1.6) bounce(p, T / 0.8 + (lead ? 0 : 0.5), 0.18 * r + 0.05);  // alternating hops
      else if (T < 2.2) p.hop += 0.05 * bump((T - 1.6) / 0.6);  // a twirl
      else { const u = T - 2.2; bounce(p, u, 0.5 * r + 0.12); reach *= 1 - 0.75 * bump(u); }  // a leap toward each other, a heart at the top
      p.fly = [mx + Math.cos(spin + side) * reach, my + Math.sin(spin + side) * reach];  // circling the middle between them
      p.face = Math.atan2(my - p.fly[1], mx - p.fly[0]) + (T >= 1.6 && T < 2.2 ? (lead ? 1 : -1) * TAU * ease((T - 1.6) / 0.6) : 0);
      p.wag = Math.sin(now / 70); look(p, 'half');
      if (lead && T >= 2.5 && T < 3.15) { const v = (T - 2.5) / 0.65; icon(ICON.heart, mx, my, 0.5 * r + 0.6 + 0.3 * v, 0.3 + 0.35 * bump(Math.min(1, v * 2)), 1 - v * v, 0); }
      if (lead) {
        for (let k = 0; k < 4; k++) { const ph = (now / 1000 + k / 4 + (s.a.uid % 7) / 7) % 1; icon(ICON.heart, mx + 0.15 * Math.sin(ph * 9 + k), my, 0.4 + ph * 1.1, 0.2 + 0.12 * ph, Math.min(1, 5 * ph) * (1 - ph)); }
        ghosts.push({ type: 'pulse', x: mx, y: my, t: (now / 1100) % 1 });
      }
    }
    // the herd: big beasts walking their route, a cloud of dust about each
    const herd = ((snap && snap.extra) || {}).herd || []; if (herd.length) herdSeen = herd;
    const hr = ((snap && snap.extra) || {}).herd_radius || 0.8;
    const W = state.ground ? state.ground.width : 1e9, H = state.ground ? state.ground.height : 1e9;
    herd.forEach(([x, y], i) => {
      const edge = herdEdge(x, y, W, H);
      for (let k = 0; k < 6 && edge.fade > 0; k++) {  // a dust cloud about a beast on the ground
        const u = ((now / 1600) + k / 6 + i * 0.13) % 1; const a = (k / 6) * TAU + i + now / 2000;
        bit(x + Math.cos(a) * hr * (1.2 + 0.8 * u), y + Math.sin(a) * hr * (1.2 + 0.8 * u), 0.08 + 0.35 * u, ((0.07 + 0.08 * u) * (1 - u) + 0.02) * edge.fade, '#cbb48c');
      }
      if (edge.rim) for (let k = 0; k < 7; k++) {  // a plume of dust on the rim where the hoofbeats come from
        const u = ((now / 1300) + k / 7 + i * 0.21) % 1; const side = (k / 7 - 0.5) * 1.8;
        bit(edge.rim.x - Math.sin(edge.rim.angle) * side + Math.cos(edge.rim.angle) * 0.3 * u, edge.rim.y + Math.cos(edge.rim.angle) * side + Math.sin(edge.rim.angle) * 0.3 * u,
          0.1 + 0.9 * u, ((0.1 + 0.12 * u) * (1 - u) + 0.02) * edge.rim.strength, '#cbb48c');
      }
    });
    stopAtSkin(at);
    return { pose: (uid) => poses.get(uid) || null, ghosts, hides, plants, icons, bits, eggs, texts, bars, shake, signs, readings };
  }

  // a gag's push stops at another body's skin: a lunge, a nuzzle, the act or a flinch meets the other
  // and goes no further, so no body is drawn through another (each a disc of its world radius,
  // 0.3 size, where the world pushes bodies apart)
  function stopAtSkin(at) {
    const placed = new Map();  // uid -> where it is drawn, its push already held
    for (const [uid, s] of at) { const p = poses.get(uid); placed.set(uid, [s.x + (p && !p.fly ? p.dx : 0), s.y + (p && !p.fly ? p.dy : 0), 0.3 * s.a.size]); }
    for (const [uid, p] of poses) {
      const s = at.get(uid); if (!s || p.fly || (!p.dx && !p.dy)) continue;
      const r = 0.3 * s.a.size; let k = 1;
      for (const [o, [ox, oy, ro]] of placed) {
        if (o === uid) continue;
        const reach = 0.95 * (r + ro); if (Math.abs(ox - s.x) > reach + 1.5 || Math.abs(oy - s.y) > reach + 1.5) continue;
        const floor = Math.min(reach, Math.hypot(s.x - ox, s.y - oy));  // touching where it stands already: no nearer
        while (k > 0 && Math.hypot(s.x + k * p.dx - ox, s.y + k * p.dy - oy) < floor - 1e-9) k = Math.max(0, k - 0.125);
      }
      if (k < 1) { p.dx *= k; p.dy *= k; placed.set(uid, [s.x + p.dx, s.y + p.dy, r]); }
    }
  }

  // the act: a bouncy bump, a burst of hearts and sparkles, and both glow after
  function act(a, b, t, e) {
    const sa = poses.get(a) || pose(a), sb = poses.get(b) || pose(b);
    const sx = (last.get(a) || {}).a, sy = (last.get(b) || {}).a; if (!sx || !sy) return;
    const ang = Math.atan2(sy.y - sx.y, sy.x - sx.x); const k = 0.22 * bump(Math.min(1, t * 3));
    sa.dx += Math.cos(ang) * k; sa.dy += Math.sin(ang) * k; sb.dx -= Math.cos(ang) * k; sb.dy -= Math.sin(ang) * k;
    sa.hop += 0.25 * bump(Math.min(1, t * 3)); sb.hop += 0.25 * bump(Math.min(1, t * 3));
    sa.sy *= 1 - 0.2 * bump(Math.min(1, t * 4)); sb.sy *= 1 - 0.2 * bump(Math.min(1, t * 4));
    sa.glow = sb.glow = Math.max(0, 1 - Math.max(0, t - 0.3) / 0.7);
    const mx = (sx.x + sy.x) / 2, my = (sx.y + sy.y) / 2;
    if (t > 0.06 && t < 0.62) {  // a puff cloud of love about them; they vanish in it a moment
      const u = (t - 0.06) / 0.56;
      for (let k = 0; k < 6; k++) { const a2 = k * TAU / 6 + t * 4; icon(k % 2 ? GAG.puffPink : GAG.puff, mx + Math.cos(a2) * 0.27, my + Math.sin(a2) * 0.27, 0.35 + 0.12 * (k % 3), 0.45 * (0.9 + 0.3 * bump(u)), Math.min(1, (1 - u) * 4), a2); }
      if (t > 0.12 && t < 0.56) sa.hidden = sb.hidden = true;
    }
    if (t > 0.22 && t < 0.75) { const u = (t - 0.22) / 0.53; comic('smooch', mx, my, 0.95 + 0.4 * u, 0.34 * (1 + 0.3 * bump(Math.min(1, u * 3))), 1 - u * u, '#ff8fb1'); }
    if (t > 0.25) burst(mx, my, 0.5, (t - 0.25) / 0.75, [ICON.heart, ICON.sparkle, ICON.heart], 14, e.at, 1.1, 0.34);
  }
  function afterglow(a, b, u, now) {  // after: both blush, wobble and shut their eyes, content
    for (const uid of [a, b]) { const p = pose(uid); p.awake = true; p.blush = Math.max(p.blush, 1 - u); p.roll += 0.16 * Math.sin(now / 120 + uid) * (1 - u); p.sx *= 1 + 0.04 * Math.sin(now / 90 + uid) * (1 - u); look(p, 'closed'); }
  }

  function hueNear(x, y) {  // the hue of the berry lying nearest a place
    let best = 0.62, bd = 0.5;
    for (const [kind, ix, iy, hue] of (state.snapshot && state.snapshot.items) || []) if (kind === 0) { const d = Math.hypot(ix - x, iy - y); if (d < bd) { bd = d; best = hue; } }
    return best;
  }
  function isYoung(a) {  // young that need care: born of a parent, younger than rules.care seconds
    if (a.young !== undefined) return !!a.young;  // the engine says so (v2)
    const care = (state.rules && state.rules.care) || 0; return care > 0 && a.generation > 0 && a.age < care / ((state.rules && state.rules.pace) || 1);
  }
  function hashSide(uid) { return (uid * 2654435761 >>> 0) % 2 ? 1 : -1; }

  // the heading a pose draws with: toward a partner while courting, its spin while it displays
  function heading(p, h) { return p && p.face !== null ? h + wrap(p.face - h) * 0.9 : h; }

  return { frame, heading, lean, last, partner, PLATEAU, isYoung };
}

export const durations = LASTS;
